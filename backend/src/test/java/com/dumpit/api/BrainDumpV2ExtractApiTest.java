package com.dumpit.api;

import com.dumpit.common.ActiveHours;
import com.dumpit.entity.BrainDump;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.service.AiUsageService;
import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.dump.SegmentLabel;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static com.dumpit.service.dump.SegmentLabel.BOTH;
import static com.dumpit.service.dump.SegmentLabel.IDEA;
import static com.dumpit.service.dump.SegmentLabel.NOISE;
import static com.dumpit.service.dump.SegmentLabel.TASK;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willReturn;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BrainDumpV2ExtractApiTest extends ApiIntegrationTestBase {

    @Autowired private BrainDumpRepository brainDumpRepository;
    @MockitoSpyBean private AiUsageService aiUsageService;

    private static final String TEXT = "보고서 내일까지 내기\n보드게임 모임 열면 좋겠다\n공지 초안 쓰고 모임도 열자\n아 졸려";
    private static final List<String> SEGMENT_TEXTS =
            List.of("보고서 내일까지 내기", "보드게임 모임 열면 좋겠다", "공지 초안 쓰고 모임도 열자", "아 졸려");
    private static final SegmentLabel[] LABELS = {TASK, IDEA, BOTH, NOISE};

    private static final List<DumpTaskV2> TASKS = List.of(
            new DumpTaskV2("보고서 내기", null, "2026-12-12T18:00:00", 60, 0.7, "WORK", List.of(1)),
            new DumpTaskV2("공지 초안 쓰기", "모임 공지", null, 30, 0.4, "SOCIAL", List.of(3)));
    private static final List<DumpIdeaNodeV2> IDEAS = List.of(
            new DumpIdeaNodeV2("보드게임 모임", "한 달에 한 번", "HOBBY", List.of(2), List.of()),
            new DumpIdeaNodeV2("모임 열기", null, "SOCIAL", List.of(3), List.of()));

    private static final String IN_PROGRESS_MESSAGE = "정리하는 중이에요. 잠시 뒤에 다시 확인해 주세요.";
    private static final String EXTRACT_FAILED_MESSAGE = "항목을 뽑다가 멈췄어요.";
    private static final String EXHAUSTED_MESSAGE = "정리하지 못했어요. 점수는 돌려드렸어요.";
    private static final String EXPIRED_MESSAGE = "정리할 수 있는 시간이 지났어요.";

    // ---------- 도우미 ----------

    private UUID createDump(String email, SegmentLabel... labels) throws Exception {
        return createDump(email, TEXT, labels);
    }

    private UUID createDump(String email, String text, SegmentLabel... labels) throws Exception {
        given(openAiService.classifySegments(anyList(), any())).willReturn(List.of(labels));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("rawText", text);
        body.put("requestId", UUID.randomUUID());
        MvcResult result = mockMvc.perform(post("/brain-dump/v2").with(asUser(email))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.segments.length()").value(labels.length))
                .andReturn();
        return UUID.fromString(json(result).get("dumpId").asString());
    }

    private UUID createDump() throws Exception {
        return createDump(USER_A, LABELS);
    }

    private ResultActions extract(String email, UUID dumpId) throws Exception {
        return mockMvc.perform(post("/brain-dump/{dumpId}/extract", dumpId).with(asUser(email)));
    }

    private void stubExtraction() {
        // 던지도록 스텁한 뒤 다시 스텁해도 되도록 willReturn(...).given(...) 꼴을 쓴다
        willReturn(TASKS).given(openAiService).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        willReturn(IDEAS).given(openAiService).extractDumpIdeas(anyList(), anySet(), any());
    }

    private void failTaskExtraction() {
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any()))
                .willThrow(new RuntimeException("AI dump task extraction failed."));
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private Map<String, Object> row(UUID dumpId) {
        return jdbcTemplate.queryForMap("""
                SELECT stage, extract_attempts, extract_started_at, items::text AS items_json, created_at
                FROM brain_dumps WHERE dump_id = ?""", dumpId);
    }

    private int attempts(UUID dumpId) {
        return ((Number) row(dumpId).get("extract_attempts")).intValue();
    }

    private int refundRows() {
        return jdbcTemplate.queryForObject(
                "SELECT count(*) FROM ai_usage_logs WHERE cost = -5 AND note = 'REFUND_EXTRACT_FAILED'", Integer.class);
    }

    private int costSum() {
        return jdbcTemplate.queryForObject("SELECT COALESCE(SUM(cost), 0) FROM ai_usage_logs", Integer.class);
    }

    private void setExtracting(UUID dumpId, int attempts, LocalDateTime startedAt) {
        jdbcTemplate.update("""
                UPDATE brain_dumps SET stage = 'EXTRACTING', extract_attempts = ?, extract_started_at = ?
                WHERE dump_id = ?""", attempts, startedAt, dumpId);
    }

    private void verifyNoExtractionCalls() {
        verify(openAiService, never()).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        verify(openAiService, never()).extractDumpIdeas(anyList(), anySet(), any());
    }

    // ---------- 성공 ----------

    @Test
    void 추출은_짝지은_항목을_저장하고_EXTRACTED() throws Exception {
        mockMvc.perform(patch("/me/settings").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"routineStartHour\":7,\"routineEndHour\":23,\"aiMemory\":\"주말에는 쉰다\"}"))
                .andExpect(status().isOk());
        UUID dumpId = createDump();
        stubExtraction();

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dumpId").value(dumpId.toString()))
                .andExpect(jsonPath("$.stage").value("EXTRACTED"))
                .andExpect(jsonPath("$.truncated").value(false))
                .andExpect(jsonPath("$.items.length()").value(3))
                .andExpect(jsonPath("$.items[0].key").value("i1"))
                .andExpect(jsonPath("$.items[0].kind").value("TASK"))
                .andExpect(jsonPath("$.items[0].sourceSegments[0]").value(1))
                .andExpect(jsonPath("$.items[0].task.title").value("보고서 내기"))
                .andExpect(jsonPath("$.items[0].task.deadline").value("2026-12-12T18:00:00"))
                .andExpect(jsonPath("$.items[0].idea").doesNotExist())
                .andExpect(jsonPath("$.items[1].key").value("i2"))
                .andExpect(jsonPath("$.items[1].kind").value("IDEA"))
                .andExpect(jsonPath("$.items[1].idea.title").value("보드게임 모임"))
                .andExpect(jsonPath("$.items[2].key").value("i3"))
                .andExpect(jsonPath("$.items[2].kind").value("BOTH"))
                .andExpect(jsonPath("$.items[2].task.title").value("공지 초안 쓰기"))
                .andExpect(jsonPath("$.items[2].idea.title").value("모임 열기"))
                .andReturn();

        Map<String, Object> row = row(dumpId);
        assertThat(row.get("stage")).isEqualTo("EXTRACTED");
        assertThat(((Number) row.get("extract_attempts")).intValue()).isEqualTo(1);
        JsonNode stored = objectMapper.readTree((String) row.get("items_json"));
        assertThat(stored.get("truncated").asBoolean()).isFalse();
        assertThat(stored.get("items")).isEqualTo(json(result).get("items"));

        LocalDateTime createdAt = ((java.sql.Timestamp) row.get("created_at")).toLocalDateTime();
        verify(openAiService).extractDumpTasks(SEGMENT_TEXTS, Set.of(1, 3), createdAt,
                new ActiveHours(7, 23), "주말에는 쉰다");
        verify(openAiService).extractDumpIdeas(SEGMENT_TEXTS, Set.of(2, 3), "주말에는 쉰다");
        assertThat(refundRows()).isZero();
    }

    @Test
    void 추출의_지금은_요청_시각이_아니라_덤프_생성_시각이다() throws Exception {
        UUID dumpId = createDump();
        LocalDateTime createdAt = LocalDateTime.now().minusHours(3).truncatedTo(ChronoUnit.MICROS);
        jdbcTemplate.update("UPDATE brain_dumps SET created_at = ? WHERE dump_id = ?", createdAt, dumpId);
        stubExtraction();

        extract(USER_A, dumpId).andExpect(status().isOk());

        ArgumentCaptor<LocalDateTime> now = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(openAiService).extractDumpTasks(anyList(), anySet(), now.capture(), any(), any());
        assertThat(now.getValue()).isEqualTo(createdAt);
    }

    @Test
    void 할일_25개면_items의_할일이_20개이고_truncated_true() throws Exception {
        int count = 25;
        String text = java.util.stream.IntStream.rangeClosed(1, count)
                .mapToObj(n -> "할 일 " + n + "번 하기").collect(java.util.stream.Collectors.joining("\n"));
        SegmentLabel[] labels = new SegmentLabel[count];
        Arrays.fill(labels, TASK);
        UUID dumpId = createDump(USER_A, text, labels);
        List<DumpTaskV2> many = java.util.stream.IntStream.rangeClosed(1, count)
                .mapToObj(n -> new DumpTaskV2("할 일 " + n, null, null, 10, 0.5, "WORK", List.of(n))).toList();
        willReturn(many).given(openAiService).extractDumpTasks(anyList(), anySet(), any(), any(), any());

        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACTED"))
                .andExpect(jsonPath("$.truncated").value(true))
                .andExpect(jsonPath("$.items.length()").value(20))
                .andExpect(jsonPath("$.items[19].key").value("i20"))
                .andExpect(jsonPath("$.items[19].task.title").value("할 일 20"));

        JsonNode stored = objectMapper.readTree((String) row(dumpId).get("items_json"));
        assertThat(stored.get("truncated").asBoolean()).isTrue();
        assertThat(stored.get("items")).hasSize(20);

        mockMvc.perform(get("/brain-dump/{dumpId}", dumpId).with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.truncated").value(true))
                .andExpect(jsonPath("$.items.length()").value(20));
        assertThat(refundRows()).isZero();
    }

    @Test
    void 이미_끝났으면_저장된_결과를_돌려주고_모델을_다시_부르지_않는다() throws Exception {
        UUID dumpId = createDump();
        stubExtraction();
        MvcResult first = extract(USER_A, dumpId).andExpect(status().isOk()).andReturn();

        MvcResult second = extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACTED"))
                .andReturn();

        assertThat(json(second)).isEqualTo(json(first));
        verify(openAiService, times(1)).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        verify(openAiService, times(1)).extractDumpIdeas(anyList(), anySet(), any());
        assertThat(attempts(dumpId)).isEqualTo(1);
    }

    @Test
    void 확정한_덤프도_저장된_결과를_돌려준다() throws Exception {
        UUID dumpId = createDump();
        stubExtraction();
        extract(USER_A, dumpId).andExpect(status().isOk());
        jdbcTemplate.update("UPDATE brain_dumps SET stage = 'CONFIRMED' WHERE dump_id = ?", dumpId);

        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("CONFIRMED"))
                .andExpect(jsonPath("$.items.length()").value(3));
        verify(openAiService, times(1)).extractDumpTasks(anyList(), anySet(), any(), any(), any());
    }

    @Test
    void 할일_문장이_없으면_할일_호출을_건너뛴다() throws Exception {
        UUID dumpId = createDump(USER_A, IDEA, IDEA, NOISE, NOISE);
        stubExtraction();

        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].kind").value("IDEA"))
                .andExpect(jsonPath("$.items[1].kind").value("IDEA"));

        verify(openAiService, never()).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        verify(openAiService).extractDumpIdeas(SEGMENT_TEXTS, Set.of(1, 2), null);
    }

    @Test
    void 아이디어_문장이_없으면_아이디어_호출을_건너뛴다() throws Exception {
        UUID dumpId = createDump(USER_A, TASK, NOISE, TASK, NOISE);
        stubExtraction();

        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].kind").value("TASK"))
                .andExpect(jsonPath("$.items[1].kind").value("TASK"));

        verify(openAiService, never()).extractDumpIdeas(anyList(), anySet(), any());
    }

    @Test
    void 두_호출은_동시에_돈다() throws Exception {
        UUID dumpId = createDump();
        CountDownLatch bothStarted = new CountDownLatch(2);
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            bothStarted.countDown();
            assertThat(bothStarted.await(5, TimeUnit.SECONDS)).as("아이디어 호출이 함께 돌아야 한다").isTrue();
            return TASKS;
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willAnswer(inv -> {
            bothStarted.countDown();
            assertThat(bothStarted.await(5, TimeUnit.SECONDS)).as("할 일 호출이 함께 돌아야 한다").isTrue();
            return IDEAS;
        });

        extract(USER_A, dumpId).andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(3));
    }

    // ---------- 동시 요청·선점 ----------

    @Test
    void 동시_두_요청은_하나만_선점하고_다른_하나는_409() throws Exception {
        UUID dumpId = createDump();
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            entered.countDown();
            release.await(10, TimeUnit.SECONDS);
            return TASKS;
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);

        ExecutorService pool = Executors.newSingleThreadExecutor();
        try {
            Future<MvcResult> first = pool.submit(() -> extract(USER_A, dumpId).andReturn());
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();

            MvcResult second = extract(USER_A, dumpId)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("EXTRACT_IN_PROGRESS"))
                    .andExpect(jsonPath("$.error").value(IN_PROGRESS_MESSAGE))
                    .andReturn();
            assertKoreanError(second);

            release.countDown();
            assertThat(first.get(10, TimeUnit.SECONDS).getResponse().getStatus()).isEqualTo(200);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        verify(openAiService, times(1)).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        assertThat(attempts(dumpId)).isEqualTo(1);
        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACTED");
    }

    @Test
    void 선점을_잃은_늦은_저장은_덮어쓰지_않는다() throws Exception {
        UUID dumpId = createDump();
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            // 멈춤으로 보고 다른 요청이 다시 선점한 상황
            jdbcTemplate.update("""
                    UPDATE brain_dumps SET extract_started_at = extract_started_at + interval '1 second',
                           extract_attempts = 2 WHERE dump_id = ?""", dumpId);
            return TASKS;
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXTRACT_IN_PROGRESS"))
                .andReturn();
        assertKoreanError(result);

        Map<String, Object> row = row(dumpId);
        assertThat(row.get("stage")).isEqualTo("EXTRACTING");
        assertThat(row.get("items_json")).isNull();
    }

    @Test
    void 선점을_잃은_늦은_실패는_상태를_바꾸지_않고_환불하지_않는다() throws Exception {
        UUID dumpId = createDump();
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            jdbcTemplate.update("""
                    UPDATE brain_dumps SET extract_started_at = extract_started_at + interval '1 second',
                           extract_attempts = 2 WHERE dump_id = ?""", dumpId);
            throw new RuntimeException("AI dump task extraction failed.");
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);

        extract(USER_A, dumpId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXTRACT_IN_PROGRESS"));

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACTING");
        assertThat(refundRows()).isZero();
    }

    /** 시도 2를 돌리는 동안 다른 요청이 멈춤으로 보고 EXTRACT_FAILED로 닫았다(그쪽이 환불했다). */
    private void closeAttemptTwoFromOutside(UUID dumpId) {
        jdbcTemplate.update("UPDATE brain_dumps SET stage = 'EXTRACT_FAILED' WHERE dump_id = ?", dumpId);
    }

    private UUID dumpAfterFirstFailure() throws Exception {
        UUID dumpId = createDump();
        jdbcTemplate.update("""
                UPDATE brain_dumps SET stage = 'EXTRACT_FAILED', extract_attempts = 1, extract_started_at = ?
                WHERE dump_id = ?""", LocalDateTime.now().minusMinutes(5), dumpId);
        return dumpId;
    }

    @Test
    void 선점을_잃은_늦은_저장이_끝난_실패를_만나면_410() throws Exception {
        UUID dumpId = dumpAfterFirstFailure();
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            closeAttemptTwoFromOutside(dumpId);
            return TASKS;
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.refunded").value(true))
                .andReturn();
        assertKoreanError(result);

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(row(dumpId).get("items_json")).isNull();
        assertThat(refundRows()).as("환불은 닫은 쪽이 했다").isZero();
    }

    @Test
    void 선점을_잃은_늦은_실패가_끝난_실패를_만나면_410() throws Exception {
        UUID dumpId = dumpAfterFirstFailure();
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            closeAttemptTwoFromOutside(dumpId);
            throw new RuntimeException("AI dump task extraction failed.");
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(IDEAS);

        extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.refunded").value(true));

        assertThat(refundRows()).as("환불은 닫은 쪽이 했다").isZero();
    }

    @Test
    void 짝짓기_실패도_시도를_실패로_닫는다() throws Exception {
        UUID dumpId = createDump();
        willReturn(Collections.singletonList(null))
                .given(openAiService).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        willReturn(IDEAS).given(openAiService).extractDumpIdeas(anyList(), anySet(), any());

        extract(USER_A, dumpId)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("AI_EXTRACT_FAILED"))
                .andExpect(jsonPath("$.attemptsLeft").value(1))
                .andExpect(jsonPath("$.refunded").value(false));

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(attempts(dumpId)).isEqualTo(1);
    }

    // ---------- 실패·시도 상한·환불 ----------

    @Test
    void 첫_실패는_502_attemptsLeft_1_환불없음() throws Exception {
        UUID dumpId = createDump();
        failTaskExtraction();

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("AI_EXTRACT_FAILED"))
                .andExpect(jsonPath("$.error").value(EXTRACT_FAILED_MESSAGE))
                .andExpect(jsonPath("$.attemptsLeft").value(1))
                .andExpect(jsonPath("$.refunded").value(false))
                .andExpect(jsonPath("$.status").value(502))
                .andExpect(jsonPath("$.timestamp").exists())
                .andReturn();
        assertKoreanError(result);

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(attempts(dumpId)).isEqualTo(1);
        assertThat(refundRows()).isZero();
        assertThat(costSum()).isEqualTo(5);
    }

    @Test
    void 첫_실패_뒤_다시_시도해_성공하면_환불하지_않는다() throws Exception {
        UUID dumpId = createDump();
        failTaskExtraction();
        extract(USER_A, dumpId).andExpect(status().isBadGateway());

        stubExtraction();
        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACTED"));

        assertThat(attempts(dumpId)).isEqualTo(2);
        assertThat(refundRows()).isZero();
    }

    @Test
    void 두번째_실패는_502_attemptsLeft_0_refunded_true() throws Exception {
        UUID dumpId = createDump();
        failTaskExtraction();
        extract(USER_A, dumpId).andExpect(status().isBadGateway());

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("AI_EXTRACT_FAILED"))
                .andExpect(jsonPath("$.attemptsLeft").value(0))
                .andExpect(jsonPath("$.refunded").value(true))
                .andReturn();
        assertKoreanError(result);

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(attempts(dumpId)).isEqualTo(2);
        assertThat(refundRows()).isEqualTo(1);
        assertThat(costSum()).isZero();
    }

    @Test
    void 세번째_요청은_410_EXTRACT_EXHAUSTED() throws Exception {
        UUID dumpId = createDump();
        failTaskExtraction();
        extract(USER_A, dumpId).andExpect(status().isBadGateway());
        extract(USER_A, dumpId).andExpect(status().isBadGateway());

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.error").value(EXHAUSTED_MESSAGE))
                .andExpect(jsonPath("$.refunded").value(true))
                .andReturn();
        assertKoreanError(result);

        verify(openAiService, times(2)).extractDumpTasks(anyList(), anySet(), any(), any(), any());
        assertThat(attempts(dumpId)).isEqualTo(2);
        assertThat(refundRows()).isEqualTo(1);
    }

    // ---------- 멈춤 90초 ----------

    @Test
    void 구십초_넘게_멈춘_EXTRACTING은_다시_선점된다() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 1, LocalDateTime.now().minusSeconds(91));
        stubExtraction();

        extract(USER_A, dumpId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACTED"));

        assertThat(attempts(dumpId)).isEqualTo(2);
        assertThat(refundRows()).isZero();
    }

    @Test
    void 시도2에서_멈추면_EXTRACT_FAILED와_환불_한_번() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 2, LocalDateTime.now().minusSeconds(91));

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.refunded").value(true))
                .andReturn();
        assertKoreanError(result);
        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(refundRows()).isEqualTo(1);

        extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"));
        assertThat(refundRows()).isEqualTo(1);
        assertThat(attempts(dumpId)).isEqualTo(2);
        verifyNoExtractionCalls();
    }

    @Test
    void 환불이_던져도_조회는_정상_응답한다() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 2, LocalDateTime.now().minusSeconds(91));
        willThrow(new RuntimeException("refund down")).given(aiUsageService).refund(any(), any(), any(), any());

        mockMvc.perform(get("/brain-dump/{dumpId}", dumpId).with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACT_FAILED"));

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(refundRows()).isZero();
    }

    @Test
    void 환불이_던지면_정리_요청은_410에_refunded_false() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 2, LocalDateTime.now().minusSeconds(91));
        willThrow(new RuntimeException("refund down")).given(aiUsageService).refund(any(), any(), any(), any());

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.refunded").value(false))
                .andReturn();
        assertKoreanError(result);
        assertThat(json(result).get("error").asString()).doesNotContain("돌려드렸어요");
        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(refundRows()).isZero();
    }

    @Test
    void 팔십오초_멈춤은_아직_409() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 1, LocalDateTime.now().minusSeconds(85));

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXTRACT_IN_PROGRESS"))
                .andReturn();
        assertKoreanError(result);
        assertThat(attempts(dumpId)).isEqualTo(1);
        verifyNoExtractionCalls();
    }

    @Test
    void 시도2가_돌고_있으면_410이_아니라_409이고_환불하지_않는다() throws Exception {
        UUID dumpId = createDump();
        setExtracting(dumpId, 2, LocalDateTime.now().minusSeconds(10));

        extract(USER_A, dumpId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXTRACT_IN_PROGRESS"));

        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACTING");
        assertThat(refundRows()).isZero();
        verifyNoExtractionCalls();
    }

    // ---------- 24시간 ----------

    @Test
    void 이십사시간_지나면_410_DUMP_EXPIRED() throws Exception {
        UUID dumpId = createDump();
        jdbcTemplate.update("UPDATE brain_dumps SET created_at = ? WHERE dump_id = ?",
                LocalDateTime.now().minusHours(25), dumpId);
        stubExtraction();

        MvcResult result = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("DUMP_EXPIRED"))
                .andExpect(jsonPath("$.error").value(EXPIRED_MESSAGE))
                .andReturn();
        assertKoreanError(result);

        assertThat(row(dumpId).get("stage")).isEqualTo("CLASSIFIED");
        assertThat(attempts(dumpId)).isZero();
        verifyNoExtractionCalls();
    }

    @Test
    void 이십사시간이_지나도_시도2에서_멈춘_덤프는_한_번_환불한다() throws Exception {
        UUID dumpId = createDump();
        jdbcTemplate.update("UPDATE brain_dumps SET created_at = ? WHERE dump_id = ?",
                LocalDateTime.now().minusHours(25), dumpId);
        setExtracting(dumpId, 2, LocalDateTime.now().minusHours(24));

        extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.refunded").value(true));
        assertThat(row(dumpId).get("stage")).isEqualTo("EXTRACT_FAILED");
        assertThat(refundRows()).isEqualTo(1);

        // 이미 환불한 덤프라 DUMP_EXPIRED가 아니라 "점수는 돌려드렸어요"를 그대로 말한다
        MvcResult again = extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("EXTRACT_EXHAUSTED"))
                .andExpect(jsonPath("$.error").value(EXHAUSTED_MESSAGE))
                .andExpect(jsonPath("$.refunded").value(true))
                .andReturn();
        assertKoreanError(again);
        assertThat(refundRows()).isEqualTo(1);
        verifyNoExtractionCalls();
    }

    @Test
    void 이십사시간이_지난_첫_실패_덤프는_DUMP_EXPIRED() throws Exception {
        UUID dumpId = createDump();
        failTaskExtraction();
        extract(USER_A, dumpId).andExpect(status().isBadGateway());
        jdbcTemplate.update("UPDATE brain_dumps SET created_at = ? WHERE dump_id = ?",
                LocalDateTime.now().minusHours(25), dumpId);

        extract(USER_A, dumpId)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("DUMP_EXPIRED"))
                .andExpect(jsonPath("$.refunded").doesNotExist());
        assertThat(attempts(dumpId)).isEqualTo(1);
        assertThat(refundRows()).isZero();
    }

    // ---------- 권한·없음 ----------

    @Test
    void 남의_덤프는_403() throws Exception {
        UUID dumpId = createDump();
        stubExtraction();

        MvcResult result = extract(USER_B, dumpId)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.error").value("이 브레인덤프에 접근할 권한이 없습니다."))
                .andReturn();
        assertKoreanError(result);
        assertThat(attempts(dumpId)).isZero();
        verifyNoExtractionCalls();
    }

    @Test
    void 구경로_덤프는_404() throws Exception {
        BrainDump legacy = brainDumpRepository.save(BrainDump.of(userA, "구 경로 원문"));

        MvcResult result = extract(USER_A, legacy.getDumpId())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error").value("브레인덤프를 찾을 수 없습니다."))
                .andReturn();
        assertKoreanError(result);
    }

    @Test
    void 없는_덤프는_404() throws Exception {
        MvcResult result = extract(USER_A, UUID.randomUUID())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andReturn();
        assertKoreanError(result);
    }

    @Test
    void 미인증은_401_한글() throws Exception {
        MvcResult result = mockMvc.perform(post("/brain-dump/{dumpId}/extract", UUID.randomUUID()))
                .andExpect(status().isUnauthorized())
                .andReturn();
        assertKoreanError(result);
    }
}
