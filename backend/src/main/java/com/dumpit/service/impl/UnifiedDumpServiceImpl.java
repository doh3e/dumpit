package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import com.dumpit.common.SnapshotText;
import com.dumpit.dto.DumpConfirmV2Request;
import com.dumpit.dto.DumpConfirmV2Request.IdeaInput;
import com.dumpit.dto.DumpConfirmV2Request.Item;
import com.dumpit.dto.DumpConfirmV2Request.TaskInput;
import com.dumpit.dto.DumpConfirmV2Response;
import com.dumpit.dto.DumpItemsResponse;
import com.dumpit.dto.DumpSegmentJson;
import com.dumpit.dto.DumpV2View;
import com.dumpit.dto.IdeaResponse;
import com.dumpit.dto.TaskResponse;
import com.dumpit.entity.BrainDump;
import com.dumpit.entity.Idea;
import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import com.dumpit.exception.ApiException;
import com.dumpit.exception.BadRequestException;
import com.dumpit.exception.DetailedApiException;
import com.dumpit.exception.ForbiddenException;
import com.dumpit.exception.NotFoundException;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.repository.IdeaRepository;
import com.dumpit.repository.TaskRepository;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AchievementService;
import com.dumpit.service.ActivityLogService;
import com.dumpit.service.AiUsageService;
import com.dumpit.service.DeadlineNudgeService;
import com.dumpit.service.OpenAiService;
import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.UnifiedDumpService;
import com.dumpit.service.UserSettingsService;
import com.dumpit.service.dump.DumpItem;
import com.dumpit.service.dump.DumpItemKind;
import com.dumpit.service.dump.DumpPairing;
import com.dumpit.service.dump.DumpTaskCap;
import com.dumpit.service.dump.DumpParentPlan;
import com.dumpit.service.dump.DumpSegment;
import com.dumpit.service.dump.DumpSplitter;
import com.dumpit.service.dump.SegmentLabel;
import io.sentry.Sentry;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;

/**
 * 모델 호출 동안 DB 연결을 잡지 않도록 클래스·메서드에 트랜잭션을 두지 않는다. 저장은 저장소 호출 한 번씩이다.
 * 예외는 모델을 부르지 않는 confirm 하나다(BrainDumpV2TransactionBoundaryTest가 고정한다).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class UnifiedDumpServiceImpl implements UnifiedDumpService {

    // 웹·앱 입력 칸 한도와 같아야 한다. 저장 원문(trimLikeJs 후)의 UTF-16 길이로 센다.
    static final int MAX_TEXT_LENGTH = 1500;

    static final int MAX_EXTRACT_ATTEMPTS = 2;
    // 2단계 읽기 제한(호출마다 50초)보다 길어야 살아 있는 시도를 멈춘 것으로 보지 않는다
    static final Duration EXTRACT_STALE_AFTER = Duration.ofSeconds(90);
    static final Duration EXTRACT_WINDOW = Duration.ofHours(24);

    static final Duration REQUEST_DEDUP_WINDOW = Duration.ofMinutes(10);
    // V16 마이그레이션·BrainDump 엔티티의 고유 제약 이름과 같아야 한다
    static final String REQUEST_ID_CONSTRAINT = "uk_brain_dumps_user_request";
    // OpenAiServiceImpl의 분류 호출 제한(연결 5초 + 읽기 openai.timeout.dump-classify-read 20초)보다 길어야 첫 요청의 결말을 기다려 받는다
    static final Duration IN_FLIGHT_WAIT = Duration.ofSeconds(45);

    private static final String DUMP_NOT_FOUND = "브레인덤프를 찾을 수 없어요.";

    // 확정 항목 칸 한도. 웹·앱 편집 칸과 구 TaskRequest·IdeaRequest 한도와 같다.
    static final int MAX_ITEM_KEY_LENGTH = 20;
    static final int MAX_TITLE_LENGTH = 200;
    static final int MAX_TASK_DESCRIPTION_LENGTH = 1000;
    static final int MAX_IDEA_CONTENT_LENGTH = 5000;
    static final int MAX_CATEGORY_LENGTH = 50;
    static final int MAX_ESTIMATED_MINUTES = 1440;

    private final BrainDumpRepository brainDumpRepository;
    private final UserRepository userRepository;
    private final TaskRepository taskRepository;
    private final IdeaRepository ideaRepository;
    private final OpenAiService openAiService;
    private final AiUsageService aiUsageService;
    private final UserSettingsService userSettingsService;
    private final DeadlineNudgeService deadlineNudgeService;
    private final ActivityLogService activityLogService;
    private final AchievementService achievementService;
    private final ObjectMapper objectMapper;

    // ExecutorService를 빈으로 올리면 Boot의 applicationTaskExecutor 자동 구성이 물러나 @Async 실행기가 바뀐다
    private final ExecutorService extractExecutor = Executors.newVirtualThreadPerTaskExecutor();

    /*
     * 같은 (사용자, requestId)가 동시에 여러 번 오면 첫 요청만 차감·분류하고 나머지는 그 결말을 기다린다.
     * 운영 백엔드가 한 대라는 가정 위의 게이트다. 여러 대가 되면 인스턴스 사이 중복은 DB 고유 제약과
     * 진 쪽 환불(REFUND_DUPLICATE_REQUEST)만 막으므로 분류 호출이 인스턴스 수만큼 늘 수 있다.
     * 게이트는 DB 중복 확인보다 앞에 둔다 — 첫 요청은 저장한 뒤에야 항목을 지우므로 뒤에 온 요청은 저장된 행을 본다.
     */
    private final ConcurrentHashMap<InFlightKey, CompletableFuture<Created>> inFlightCreates = new ConcurrentHashMap<>();

    @PreDestroy
    void closeExtractExecutor() {
        extractExecutor.close();
    }

    @Override
    public Created create(String email, String rawText, UUID requestId) {
        String text = trimLikeJs(rawText);
        if (text.length() > MAX_TEXT_LENGTH) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "DUMP_TOO_LONG",
                    "1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.");
        }
        List<DumpSegment> segments = DumpSplitter.split(text);
        if (segments.isEmpty()) {
            throw new BadRequestException("쏟아낼 내용을 입력해주세요.");
        }
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new NotFoundException("사용자를 찾을 수 없어요."));

        InFlightKey key = new InFlightKey(user.getUserId(), requestId);
        CompletableFuture<Created> mine = new CompletableFuture<>();
        CompletableFuture<Created> running = inFlightCreates.putIfAbsent(key, mine);
        if (running != null) {
            Optional<Created> shared = awaitInFlight(running);
            // 기다림이 끝나지 않으면 막지 않고 진행한다. 그때는 DB 고유 제약과 진 쪽 환불이 중복을 막는다.
            return shared.orElseGet(() -> createOnce(user, email, text, segments, requestId));
        }
        try {
            Created created = createOnce(user, email, text, segments, requestId);
            mine.complete(created);
            return created;
        } catch (RuntimeException | Error e) {
            mine.completeExceptionally(e);
            throw e;
        } finally {
            inFlightCreates.remove(key, mine);
        }
    }

    private record InFlightKey(UUID userId, UUID requestId) {}

    /** 같은 요청이 먼저 돌고 있으면 그 결말을 함께 받는다. 결과는 재사용(200)이고, 실패는 같은 실패다. */
    private Optional<Created> awaitInFlight(CompletableFuture<Created> running) {
        try {
            Created first = running.get(IN_FLIGHT_WAIT.toMillis(), TimeUnit.MILLISECONDS);
            return Optional.of(new Created(first.view(), true));
        } catch (TimeoutException e) {
            log.warn("Duplicate dump request waited {}s for the first one; falling back to the DB check",
                    IN_FLIGHT_WAIT.toSeconds());
            return Optional.empty();
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException failure) {
                throw failure;
            }
            if (e.getCause() instanceof Error error) {
                throw error;
            }
            throw new IllegalStateException(e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for a duplicate dump request", e);
        }
    }

    private Created createOnce(User user, String email, String text, List<DumpSegment> segments, UUID requestId) {
        Optional<BrainDump> earlier = brainDumpRepository.findByUserAndClientRequestId(user, requestId);
        if (earlier.isPresent()) {
            return reuse(earlier.get());
        }
        String userMemory = userSettingsService.aiMemory(email);

        Charge charge = charge(email);
        try {
            return createCharged(user, text, segments, userMemory, requestId, charge);
        } catch (ClassifyFailed e) {
            log.warn("Dump classify failed: cause={}", e.causeType());
            boolean refunded = refundQuietly(charge, "REFUND_CLASSIFY_FAILED");
            throw refunded
                    ? new DetailedApiException(HttpStatus.BAD_GATEWAY, "AI_CLASSIFY_FAILED",
                            "문장을 나누다가 멈췄어요. 점수는 돌려드렸어요.", Map.of("refunded", true))
                    : new DetailedApiException(HttpStatus.BAD_GATEWAY, "AI_CLASSIFY_FAILED",
                            "문장을 나누다가 멈췄어요.", Map.of("refunded", false));
        } catch (Throwable e) {
            // 차감 뒤의 어떤 실패든(직렬화·저장·Error 포함) 5점은 한 번만 돌려준다. 중복 요청 진 쪽은 이미 돌려줘서 아무것도 하지 않는다.
            refundQuietly(charge, "REFUND_CREATE_FAILED");
            throw e;
        }
    }

    private Created createCharged(User user, String text, List<DumpSegment> segments, String userMemory,
                                  UUID requestId, Charge charge) {
        List<SegmentLabel> labels;
        try {
            labels = openAiService.classifySegments(
                    segments.stream().map(segment -> segment.textOf(text)).toList(), userMemory);
        } catch (RuntimeException e) {
            throw new ClassifyFailed(e.getClass().getSimpleName());
        }
        if (labels == null || labels.size() != segments.size()) {
            throw new ClassifyFailed(labels == null ? "NullLabels" : "LabelCountMismatch");
        }

        List<DumpSegmentJson> segmentJson = new ArrayList<>(segments.size());
        for (int i = 0; i < segments.size(); i++) {
            DumpSegment segment = segments.get(i);
            segmentJson.add(new DumpSegmentJson(segment.n(), segment.start(), segment.end(),
                    labels.get(i).name(), segment.heading()));
        }

        String segmentsJson = objectMapper.writeValueAsString(segmentJson);
        BrainDump dump;
        try {
            dump = brainDumpRepository.saveAndFlush(BrainDump.classified(user, text, segmentsJson, requestId));
        } catch (DataIntegrityViolationException e) {
            if (!isDuplicateRequest(e)) {
                throw e;
            }
            // 같은 requestId 요청이 함께 중복 확인을 지나 먼저 저장했다. 진 쪽은 자기 차감을 되돌리고 이긴 덤프를 돌려준다.
            charge.refundOnce("REFUND_DUPLICATE_REQUEST");
            return reuse(brainDumpRepository.findByUserAndClientRequestId(user, requestId).orElseThrow(() -> e));
        }
        return new Created(view(dump, segmentJson), false);
    }

    /** 원인은 종류 이름만 싣는다. 예외 메시지에는 글 조각이나 응답 조각이 들어 있을 수 있다. */
    private static final class ClassifyFailed extends RuntimeException {
        private final String causeType;

        ClassifyFailed(String causeType) {
            super(null, null, false, false);
            this.causeType = causeType;
        }

        String causeType() {
            return causeType;
        }
    }

    /** 되돌림이 실패해도 원래 실패를 가리지 않도록 로그만 남기고 성공 여부를 돌려준다. */
    private boolean refundQuietly(Charge charge, String note) {
        try {
            charge.refundOnce(note);
            return true;
        } catch (RuntimeException refundFailure) {
            log.error("Dump charge refund failed: note={}, cause={}", note, refundFailure.getClass().getSimpleName());
            return false;
        }
    }

    private Created reuse(BrainDump earlier) {
        if (earlier.getCreatedAt().isBefore(LocalDateTime.now().minus(REQUEST_DEDUP_WINDOW))) {
            throw new ApiException(HttpStatus.CONFLICT, "REQUEST_ID_REUSED", "이미 쓴 요청이에요. 새로 쏟아내 주세요.");
        }
        return new Created(view(earlier, segmentsOf(earlier)), true);
    }

    /**
     * Hibernate의 getConstraintName()은 영어 메시지의 `constraint "…"`에서만 이름을 뽑아서 lc_messages가 ko-KR인
     * DB(로컬 테스트 DB)에서는 null이다. 번역된 메시지에도 제약 이름은 그대로 들어가므로 23505 메시지에서 찾는다.
     */
    static boolean isDuplicateRequest(DataIntegrityViolationException e) {
        for (Throwable cause = e; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql && "23505".equals(sql.getSQLState())
                    && sql.getMessage() != null && sql.getMessage().contains(REQUEST_ID_CONSTRAINT)) {
                return true;
            }
        }
        return false;
    }

    private Charge charge(String email) {
        return new Charge(email, aiUsageService.consume(email, AiUsageService.UsageType.BRAIN_DUMP));
    }

    /** /v2의 5점 차감. 되돌릴 갈래가 여럿이어도 −5 보정 행은 하나여야 하므로 되돌림은 refundOnce로만 한다. */
    private final class Charge {
        private final String email;
        private final LocalDate chargedOn;
        private boolean refunded;

        private Charge(String email, LocalDate chargedOn) {
            this.email = email;
            this.chargedOn = chargedOn;
        }

        void refundOnce(String note) {
            if (refunded) {
                return;
            }
            // 부르기 전에 표시한다 — refund가 Redis를 줄인 뒤 기록에서 던졌을 때 다시 부르면 두 번 줄인다
            refunded = true;
            aiUsageService.refund(email, AiUsageService.UsageType.BRAIN_DUMP, chargedOn, note);
        }
    }

    /** 구 경로 행(stage NULL)은 없는 덤프로 본다. */
    private BrainDump findOwnedV2Dump(String email, UUID dumpId) {
        BrainDump dump = brainDumpRepository.findWithUserByDumpId(dumpId)
                .filter(found -> found.getStage() != null)
                .orElseThrow(() -> new NotFoundException(DUMP_NOT_FOUND));
        if (!dump.getUser().getEmail().equals(email)) {
            throw new ForbiddenException("이 브레인덤프에 접근할 권한이 없어요.");
        }
        return dump;
    }

    @Override
    public DumpV2View get(String email, UUID dumpId) {
        BrainDump dump = findOwnedV2Dump(email, dumpId);
        LocalDateTime staleBefore = LocalDateTime.now().truncatedTo(ChronoUnit.MICROS).minus(EXTRACT_STALE_AFTER);
        if (isStaleExhausted(dump, staleBefore)) {
            failStaleExhaustedAndRefund(email, dump, staleBefore);
            // 조건부 UPDATE에 진 쪽도 이긴 쪽이 닫은 상태를 읽는다
            dump = reload(dumpId);
        }
        return view(dump, segmentsOf(dump));
    }

    @Override
    public DumpItemsResponse extract(String email, UUID dumpId) {
        BrainDump dump = findOwnedV2Dump(email, dumpId);
        if (isDone(dump)) {
            return storedItems(dump);
        }

        // 선점 토큰(extract_started_at). Postgres timestamp가 마이크로초까지라 자바 값을 저장값과 같게 잘라 두어
        // 토큰 비교가 드라이버의 나노초 반올림에 기대지 않게 한다.
        LocalDateTime token = LocalDateTime.now().truncatedTo(ChronoUnit.MICROS);
        LocalDateTime staleBefore = token.minus(EXTRACT_STALE_AFTER);
        if (dump.getCreatedAt().isBefore(token.minus(EXTRACT_WINDOW))) {
            // 유효 기간이 지나도 멈춘 시도 2는 환불하고, 이미 환불한 덤프는 "점수는 돌려드렸어요"로 답한다
            return settleWithoutClaim(email, dump, staleBefore, UnifiedDumpServiceImpl::dumpExpired);
        }

        List<DumpSegmentJson> segments = segmentsOf(dump);
        List<String> texts = segments.stream()
                .map(segment -> dump.getRawText().substring(segment.start(), segment.end())).toList();
        List<SegmentLabel> labels = segments.stream().map(segment -> SegmentLabel.valueOf(segment.label())).toList();
        ActiveHours activeHours = userSettingsService.activeHours(email);
        String userMemory = userSettingsService.aiMemory(email);

        if (brainDumpRepository.claimExtract(dumpId, token, staleBefore) == 0) {
            return settleWithoutClaim(email, reload(dumpId), staleBefore, UnifiedDumpServiceImpl::extractInProgress);
        }
        // 선점 직후에 읽어야 한다. 실패로 되돌린 뒤에 읽으면 그사이 다음 시도가 선점해 시도 수가 바뀔 수 있다.
        int attempt = brainDumpRepository.findExtractAttempts(dumpId);

        DumpTaskCap.Capped capped;
        String itemsJson;
        try {
            capped = DumpTaskCap.cap(extractItems(dump, texts, labels, activeHours, userMemory), DumpTaskCap.MAX_TASKS);
            itemsJson = objectMapper.writeValueAsString(new StoredItems(capped.items(), capped.truncated()));
        } catch (RuntimeException e) {
            boolean modelCallFailed = e instanceof CompletionException;
            Throwable cause = modelCallFailed && e.getCause() != null ? e.getCause() : e;
            log.warn("Dump extract failed: dumpId={}, attempt={}, cause={}",
                    dumpId, attempt, cause.getClass().getSimpleName());
            if (!modelCallFailed) {
                // 모델 호출 실패는 OpenAiServiceImpl이 남긴다. 짝짓기·직렬화 실패는 코드 결함이라 따로 올린다.
                Sentry.captureException(e, scope -> scope.setTag("dump_extract", "post_processing_failed"));
            }
            if (brainDumpRepository.markExtractFailed(dumpId, token) == 0) {
                return settleWithoutClaim(email, reload(dumpId), staleBefore, UnifiedDumpServiceImpl::extractInProgress);
            }
            throw extractFailed(email, dump, attempt);
        }
        if (brainDumpRepository.saveExtracted(dumpId, token, itemsJson) == 0) {
            return settleWithoutClaim(email, reload(dumpId), staleBefore, UnifiedDumpServiceImpl::extractInProgress);
        }
        return new DumpItemsResponse(dumpId, BrainDump.Stage.EXTRACTED.name(), capped.items(), capped.truncated());
    }

    /** brain_dumps.items의 모양 */
    record StoredItems(List<DumpItem> items, boolean truncated) {}

    private List<DumpItem> extractItems(BrainDump dump, List<String> texts, List<SegmentLabel> labels,
                                        ActiveHours activeHours, String userMemory) {
        Set<Integer> taskTargets = targets(labels, SegmentLabel.TASK);
        Set<Integer> ideaTargets = targets(labels, SegmentLabel.IDEA);
        // 프롬프트의 "지금"은 덤프 생성 시각이다(설계 §3.3) — 다시 시도해도 "오늘"이 같은 날을 가리켜야 한다
        LocalDateTime promptNow = dump.getCreatedAt();
        CompletableFuture<List<DumpTaskV2>> tasks = taskTargets.isEmpty()
                ? CompletableFuture.completedFuture(List.of())
                : CompletableFuture.supplyAsync(() -> openAiService.extractDumpTasks(
                        texts, taskTargets, promptNow, activeHours, userMemory), extractExecutor);
        CompletableFuture<List<DumpIdeaNodeV2>> ideas = ideaTargets.isEmpty()
                ? CompletableFuture.completedFuture(List.of())
                : CompletableFuture.supplyAsync(() -> openAiService.extractDumpIdeas(
                        texts, ideaTargets, userMemory), extractExecutor);
        return DumpPairing.pair(labels, tasks.join(), ideas.join());
    }

    /** kind 또는 BOTH로 분류된 문장 번호(1부터) */
    private static Set<Integer> targets(List<SegmentLabel> labels, SegmentLabel kind) {
        Set<Integer> out = new TreeSet<>();
        for (int i = 0; i < labels.size(); i++) {
            if (labels.get(i) == kind || labels.get(i) == SegmentLabel.BOTH) {
                out.add(i + 1);
            }
        }
        return out;
    }

    /**
     * 선점 없이(선점 실패·선점을 잃음·유효 기간 지남) 지금 상태로 답한다. 멈춘 시도 2는 실패로 닫고 환불한 뒤 410,
     * 끝났으면 저장된 결과, 시도를 다 쓴 실패면 410, 그 밖에는 otherwise.
     */
    private DumpItemsResponse settleWithoutClaim(String email, BrainDump current, LocalDateTime staleBefore,
                                                 Supplier<ApiException> otherwise) {
        if (isStaleExhausted(current, staleBefore)) {
            StaleClose closed = failStaleExhaustedAndRefund(email, current, staleBefore);
            if (closed != StaleClose.LOST) {
                throw exhausted(closed == StaleClose.REFUNDED);
            }
            current = reload(current.getDumpId());
        }
        if (isDone(current)) {
            return storedItems(current);
        }
        if (current.getStage() != BrainDump.Stage.EXTRACTING && current.getExtractAttempts() >= MAX_EXTRACT_ATTEMPTS) {
            throw exhausted(true);
        }
        throw otherwise.get();
    }

    private static boolean isStaleExhausted(BrainDump dump, LocalDateTime staleBefore) {
        return dump.getStage() == BrainDump.Stage.EXTRACTING
                && dump.getExtractAttempts() >= MAX_EXTRACT_ATTEMPTS
                && dump.getExtractStartedAt() != null
                && dump.getExtractStartedAt().isBefore(staleBefore);
    }

    private enum StaleClose { LOST, REFUNDED, REFUND_FAILED }

    /** FAILED 전환 뒤 환불이 던져도 500으로 새지 않게 한다. 환불은 전환에 이긴 쪽만 하므로 재조회로는 복구되지 않는다. */
    private StaleClose failStaleExhaustedAndRefund(String email, BrainDump dump, LocalDateTime staleBefore) {
        if (brainDumpRepository.failStaleExhausted(dump.getDumpId(), staleBefore) == 0) {
            return StaleClose.LOST;
        }
        return refundExtractQuietly(email, dump) ? StaleClose.REFUNDED : StaleClose.REFUND_FAILED;
    }

    private DetailedApiException extractFailed(String email, BrainDump dump, int attempt) {
        boolean refunded = attempt >= MAX_EXTRACT_ATTEMPTS && refundExtractQuietly(email, dump);
        return new DetailedApiException(HttpStatus.BAD_GATEWAY, "AI_EXTRACT_FAILED", "항목을 뽑다가 멈췄어요.",
                Map.of("attemptsLeft", MAX_EXTRACT_ATTEMPTS - attempt, "refunded", refunded));
    }

    /** 되돌림이 실패해도 502 AI_EXTRACT_FAILED를 500으로 바꾸지 않도록 로그만 남긴다(refundQuietly와 같은 규칙). */
    private boolean refundExtractQuietly(String email, BrainDump dump) {
        try {
            refundExtract(email, dump);
            return true;
        } catch (RuntimeException refundFailure) {
            log.error("Dump extract refund failed: dumpId={}, cause={}",
                    dump.getDumpId(), refundFailure.getClass().getSimpleName());
            return false;
        }
    }

    private void refundExtract(String email, BrainDump dump) {
        // DumpitApplication이 JVM 기본 시간대를 Asia/Seoul로 두므로 createdAt의 날짜가 /v2에서 차감한 KST 날짜다
        aiUsageService.refund(email, AiUsageService.UsageType.BRAIN_DUMP,
                dump.getCreatedAt().toLocalDate(), "REFUND_EXTRACT_FAILED");
    }

    private static DetailedApiException exhausted(boolean refunded) {
        return new DetailedApiException(HttpStatus.GONE, "EXTRACT_EXHAUSTED",
                refunded ? "정리하지 못했어요. 점수는 돌려드렸어요." : "정리하지 못했어요.",
                Map.of("refunded", refunded));
    }

    private static ApiException dumpExpired() {
        return new ApiException(HttpStatus.GONE, "DUMP_EXPIRED", "정리할 수 있는 시간이 지났어요.");
    }

    private static ApiException extractInProgress() {
        return new ApiException(HttpStatus.CONFLICT, "EXTRACT_IN_PROGRESS", "정리하는 중이에요. 잠시 뒤에 다시 확인해 주세요.");
    }

    private BrainDump reload(UUID dumpId) {
        return brainDumpRepository.findById(dumpId).orElseThrow(() -> new NotFoundException(DUMP_NOT_FOUND));
    }

    private static boolean isDone(BrainDump dump) {
        return dump.getStage() == BrainDump.Stage.EXTRACTED || dump.getStage() == BrainDump.Stage.CONFIRMED;
    }

    private StoredItems readStored(BrainDump dump) {
        return objectMapper.readValue(dump.getItems(), StoredItems.class);
    }

    private DumpItemsResponse storedItems(BrainDump dump) {
        StoredItems stored = readStored(dump);
        return new DumpItemsResponse(dump.getDumpId(), dump.getStage().name(), stored.items(), stored.truncated());
    }

    @Override
    @Transactional
    public DumpConfirmV2Response confirm(String email, UUID dumpId, DumpConfirmV2Request req) {
        BrainDump dump = findOwnedV2Dump(email, dumpId);
        if (brainDumpRepository.markConfirmed(dumpId) == 0) {
            // 엔티티에서 읽지 않는다 — 동시 확정에 진 요청의 dump는 상대가 커밋하기 전 값이다
            throw brainDumpRepository.findStage(dumpId) == BrainDump.Stage.CONFIRMED
                    ? new ApiException(HttpStatus.CONFLICT, "DUMP_ALREADY_CONFIRMED", "이미 만든 정리예요.")
                    : new ApiException(HttpStatus.CONFLICT, "DUMP_NOT_READY", "아직 정리가 끝나지 않았어요.");
        }
        List<Item> items = req.items();
        validateConfirmItems(items, LocalDateTime.now());

        User user = dump.getUser();
        DumpParentPlan.Plan plan = DumpParentPlan.resolve(items);
        Map<String, Item> byKey = new HashMap<>();
        items.forEach(item -> byKey.put(item.key(), item));
        Map<String, Idea> ideas = new HashMap<>();
        for (String key : plan.ideaSaveOrder()) {
            String parentKey = plan.parentOf().get(key);
            ideas.put(key, createIdea(user, byKey.get(key).idea(), parentKey == null ? null : ideas.get(parentKey)));
        }

        List<TaskResponse> tasks = new ArrayList<>();
        for (Item item : items) {
            if (item.kind() == DumpItemKind.IDEA) continue;
            Task task = createTask(user, dump, item.task());
            if (item.kind() == DumpItemKind.BOTH) {
                convert(user, ideas.get(item.key()), task);
            }
            tasks.add(TaskResponse.from(task));
        }
        List<IdeaResponse> createdIdeas = items.stream()
                .filter(DumpParentPlan::hasIdea)
                .map(item -> IdeaResponse.from(ideas.get(item.key())))
                .toList();
        achievementService.evaluateQuietly(user.getUserId());
        return new DumpConfirmV2Response(tasks, createdIdeas);
    }

    /** 저장 전에 모든 항목을 본다. 첫 오류에서 멈추고, 호출한 트랜잭션이 단계 변경까지 되돌린다. */
    private static void validateConfirmItems(List<Item> items, LocalDateTime now) {
        Set<String> keys = new HashSet<>();
        for (Item item : items) {
            String key = item.key() == null ? "" : item.key();
            if (key.isBlank() || key.length() > MAX_ITEM_KEY_LENGTH) {
                throw itemInvalid(key, "key", "항목 키가 올바르지 않아요.");
            }
            if (!keys.add(key)) {
                throw itemInvalid(key, "key", "항목 키가 중복되었어요.");
            }
            if (item.kind() == null) {
                throw itemInvalid(key, "kind", "항목 종류를 선택해주세요.");
            }
            if (item.kind() != DumpItemKind.IDEA) {
                validateTaskInput(key, item.task(), now);
            }
            if (item.kind() != DumpItemKind.TASK) {
                validateIdeaInput(key, item.idea());
            }
        }
    }

    private static void validateTaskInput(String key, TaskInput task, LocalDateTime now) {
        if (task == null || task.title() == null || task.title().isBlank()) {
            throw itemInvalid(key, "task.title", "할 일 제목을 입력해주세요.");
        }
        if (task.title().trim().length() > MAX_TITLE_LENGTH) {
            throw itemInvalid(key, "task.title", "할 일 제목은 200자 이하로 입력해주세요.");
        }
        if (task.description() != null && task.description().trim().length() > MAX_TASK_DESCRIPTION_LENGTH) {
            throw itemInvalid(key, "task.description", "할 일 설명은 1,000자 이하로 입력해주세요.");
        }
        if (task.estimatedMinutes() != null
                && (task.estimatedMinutes() < 1 || task.estimatedMinutes() > MAX_ESTIMATED_MINUTES)) {
            throw itemInvalid(key, "task.estimatedMinutes", "예상 시간은 1분부터 1,440분까지 입력할 수 있어요.");
        }
        if (task.category() != null && task.category().length() > MAX_CATEGORY_LENGTH) {
            throw itemInvalid(key, "task.category", "카테고리 값이 올바르지 않아요.");
        }
        if (task.deadline() != null && !task.deadline().isAfter(now)) {
            throw itemInvalid(key, "task.deadline", "마감일시는 현재 시간 이후로 설정해야 해요.");
        }
    }

    private static void validateIdeaInput(String key, IdeaInput idea) {
        if (idea == null || idea.title() == null || idea.title().isBlank()) {
            throw itemInvalid(key, "idea.title", "아이디어 제목을 입력해주세요.");
        }
        if (idea.title().trim().length() > MAX_TITLE_LENGTH) {
            throw itemInvalid(key, "idea.title", "아이디어 제목은 200자 이하로 입력해주세요.");
        }
        if (idea.content() != null && idea.content().trim().length() > MAX_IDEA_CONTENT_LENGTH) {
            throw itemInvalid(key, "idea.content", "아이디어 내용은 5,000자 이하로 입력해주세요.");
        }
        if (idea.category() != null && idea.category().length() > MAX_CATEGORY_LENGTH) {
            throw itemInvalid(key, "idea.category", "카테고리 값이 올바르지 않아요.");
        }
        if (idea.parentKey() != null && idea.parentKey().length() > MAX_ITEM_KEY_LENGTH) {
            throw itemInvalid(key, "idea.parentKey", "머리글 값이 올바르지 않아요.");
        }
    }

    private static DetailedApiException itemInvalid(String itemKey, String field, String message) {
        return new DetailedApiException(HttpStatus.BAD_REQUEST, "DUMP_ITEM_INVALID", message,
                Map.of("itemKey", itemKey, "field", field));
    }

    private Idea createIdea(User user, IdeaInput input, Idea parent) {
        Idea idea = Idea.of(user, input.title().trim(), trimToNull(input.content()));
        idea.update(null, null, false, parseCategory(input.category()), parent);
        Idea saved = ideaRepository.save(idea);
        activityLogService.record(user, "IDEA_CREATED", "IDEA", saved.getIdeaId(), null, ideaSnapshot(saved));
        return saved;
    }

    private Task createTask(User user, BrainDump dump, TaskInput input) {
        Task task = Task.of(user, input.title().trim(), trimToNull(input.description()),
                input.deadline(), input.estimatedMinutes());
        task.setBrainDump(dump);
        Double score = input.priorityScore();
        // NaN은 Math.clamp를 그대로 통과해 DB까지 간다
        task.setAiPriorityScore(score == null || !Double.isFinite(score) ? 0.5 : Math.clamp(score, 0.0, 1.0));
        task.setCategory(parseCategory(input.category()));
        Task saved = taskRepository.save(task);
        deadlineNudgeService.index(saved);
        activityLogService.record(user, "TASK_CREATED", "TASK", saved.getTaskId(), null, taskSnapshot(saved));
        return saved;
    }

    /** 둘 다의 아이디어를 그 할 일로 전환된 것으로 잇는다. 기존 "태스크로 전환"(IDEA_CONVERT 비용)은 다시 일어나지 않는다. */
    private void convert(User user, Idea idea, Task task) {
        Map<String, Object> before = ideaSnapshot(idea);
        idea.markConverted(task);
        ideaRepository.save(idea);
        activityLogService.record(user, "IDEA_CONVERTED", "IDEA", idea.getIdeaId(), before, ideaSnapshot(idea));
    }

    /** 루틴은 카테고리로 고를 수 없다(루틴 분리). 모르는 값도 OTHER다. */
    private static Task.Category parseCategory(String raw) {
        if (raw == null || raw.isBlank()) return Task.Category.OTHER;
        try {
            Task.Category category = Task.Category.valueOf(raw.trim().toUpperCase());
            return category == Task.Category.ROUTINE ? Task.Category.OTHER : category;
        } catch (IllegalArgumentException e) {
            return Task.Category.OTHER;
        }
    }

    private static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** IdeaServiceImpl.snapshot과 같은 칸 */
    private static Map<String, Object> ideaSnapshot(Idea idea) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("ideaId", idea.getIdeaId());
        SnapshotText.putMasked(values, "title", idea.getTitle());
        SnapshotText.putMasked(values, "content", idea.getContent());
        values.put("category", idea.getCategory());
        values.put("pinned", idea.getPinned());
        values.put("parentIdeaId", idea.getParentIdea() != null ? idea.getParentIdea().getIdeaId() : null);
        values.put("convertedTaskId", idea.getConvertedTask() != null ? idea.getConvertedTask().getTaskId() : null);
        values.put("convertedAt", idea.getConvertedAt());
        values.put("stickerCode", idea.getStickerCode());
        values.put("deletedAt", idea.getDeletedAt());
        return values;
    }

    /** 구 브레인덤프 확정(BrainDumpServiceImpl.taskSnapshot)과 같은 칸 */
    private static Map<String, Object> taskSnapshot(Task task) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("taskId", task.getTaskId());
        SnapshotText.putMasked(values, "title", task.getTitle());
        SnapshotText.putMasked(values, "description", task.getDescription());
        values.put("status", task.getStatus());
        values.put("category", task.getCategory());
        values.put("deadline", task.getDeadline());
        values.put("estimatedMinutes", task.getEstimatedMinutes());
        values.put("aiPriorityScore", task.getAiPriorityScore());
        values.put("brainDumpId", task.getBrainDump() != null ? task.getBrainDump().getDumpId() : null);
        values.put("deletedAt", task.getDeletedAt());
        return values;
    }

    /**
     * JS String.prototype.trim과 같은 앞뒤 정리. 웹·앱은 text.trim().length로 한도를 세므로 strip()을 쓰면
     * BOM·줄바꿈 없는 공백이 붙은 글에서 서버와 클라이언트의 판정이 어긋난다.
     */
    static String trimLikeJs(String text) {
        int start = 0;
        int end = text.length();
        while (start < end && isJsTrimSpace(text.charAt(start))) {
            start++;
        }
        while (end > start && isJsTrimSpace(text.charAt(end - 1))) {
            end--;
        }
        return text.substring(start, end);
    }

    private static boolean isJsTrimSpace(char c) {
        return Character.isWhitespace(c) || c == 0x00A0 || c == 0x2007 || c == 0x202F || c == 0xFEFF;
    }

    private List<DumpSegmentJson> segmentsOf(BrainDump dump) {
        return List.of(objectMapper.readValue(dump.getSegments(), DumpSegmentJson[].class));
    }

    /** 201·재사용 200·GET이 모두 이 뷰를 쓴다. */
    private DumpV2View view(BrainDump dump, List<DumpSegmentJson> segments) {
        StoredItems stored = isDone(dump) ? readStored(dump) : null;
        Boolean refunded = dump.getStage() == BrainDump.Stage.EXTRACT_FAILED
                && dump.getExtractAttempts() >= MAX_EXTRACT_ATTEMPTS ? true : null;
        return new DumpV2View(dump.getDumpId(), dump.getStage().name(), dump.getRawText(), segments,
                dump.getExtractAttempts(), dump.getCreatedAt(),
                stored == null ? null : stored.items(), stored == null ? null : stored.truncated(), refunded);
    }
}
