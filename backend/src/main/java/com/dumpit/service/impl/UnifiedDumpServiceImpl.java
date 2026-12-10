package com.dumpit.service.impl;

import com.dumpit.dto.DumpSegmentJson;
import com.dumpit.dto.DumpV2View;
import com.dumpit.entity.BrainDump;
import com.dumpit.entity.User;
import com.dumpit.exception.ApiException;
import com.dumpit.exception.BadRequestException;
import com.dumpit.exception.NotFoundException;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AiUsageService;
import com.dumpit.service.OpenAiService;
import com.dumpit.service.UnifiedDumpService;
import com.dumpit.service.UserSettingsService;
import com.dumpit.service.dump.DumpSegment;
import com.dumpit.service.dump.DumpSplitter;
import com.dumpit.service.dump.SegmentLabel;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** 모델 호출 동안 DB 연결을 잡지 않도록 클래스·메서드에 트랜잭션을 두지 않는다. 저장은 저장소 호출 한 번씩이다. */
@Service
@RequiredArgsConstructor
public class UnifiedDumpServiceImpl implements UnifiedDumpService {

    // 웹·앱 입력 칸 한도와 같아야 한다. 저장 원문(trimLikeJs 후)의 UTF-16 길이로 센다.
    static final int MAX_TEXT_LENGTH = 1500;

    private final BrainDumpRepository brainDumpRepository;
    private final UserRepository userRepository;
    private final OpenAiService openAiService;
    private final AiUsageService aiUsageService;
    private final UserSettingsService userSettingsService;
    private final ObjectMapper objectMapper;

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
                .orElseThrow(() -> new NotFoundException("사용자를 찾을 수 없습니다."));
        String userMemory = userSettingsService.aiMemory(email);

        aiUsageService.consume(email, AiUsageService.UsageType.BRAIN_DUMP);

        List<SegmentLabel> labels;
        try {
            labels = openAiService.classifySegments(
                    segments.stream().map(segment -> segment.textOf(text)).toList(), userMemory);
        } catch (RuntimeException e) {
            labels = null;
        }
        if (labels == null || labels.size() != segments.size()) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_CLASSIFY_FAILED", "문장을 나누다가 멈췄어요.");
        }

        List<DumpSegmentJson> segmentJson = new ArrayList<>(segments.size());
        for (int i = 0; i < segments.size(); i++) {
            DumpSegment segment = segments.get(i);
            segmentJson.add(new DumpSegmentJson(segment.n(), segment.start(), segment.end(),
                    labels.get(i).name(), segment.heading()));
        }

        BrainDump dump = brainDumpRepository.saveAndFlush(BrainDump.classified(
                user, text, objectMapper.writeValueAsString(segmentJson), requestId));
        return new Created(view(dump, segmentJson), false);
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

    private static DumpV2View view(BrainDump dump, List<DumpSegmentJson> segments) {
        return new DumpV2View(dump.getDumpId(), dump.getStage().name(), dump.getRawText(), segments,
                dump.getExtractAttempts(), dump.getCreatedAt());
    }
}
