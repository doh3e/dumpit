package com.dumpit.service;

import com.dumpit.common.ActiveHours;
import com.dumpit.service.dump.SegmentLabel;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

public interface OpenAiService {

    // userMemory: 유저가 저장한 AI 메모리(<user_context> 주입용) — 없으면 null 허용
    PriorityResult scorePriority(String title, String description,
                                 LocalDateTime deadline, Integer estimatedMinutes,
                                 String userMemory);

    ScheduleInferenceResult inferSchedule(String title, String description,
                                          LocalDateTime startTime,
                                          LocalDateTime deadline,
                                          Integer estimatedMinutes,
                                          ActiveHours activeHours,
                                          String userMemory);

    SubtaskResult proposeSubtasks(String title, String description, Integer estimatedMinutes,
                                  String userMemory);

    BrainDumpResult analyzeBrainDump(String rawText, ActiveHours activeHours, String userMemory);

    IdeaExtractResult extractIdeas(String rawText, String userMemory);

    /** 결과 크기는 segments 크기와 같다. 호출·파싱이 실패하면 RuntimeException. */
    List<SegmentLabel> classifySegments(List<String> segments, String userMemory);

    /**
     * targets(1부터 센 문장 번호)만 뽑고 segments 전체는 맥락으로 보낸다. sourceSegments는 targets 안의 번호만 남는다.
     * now는 덤프 생성 시각이라 다시 시도해도 프롬프트의 "지금"이 같다. 지난 마감 판정은 실제 시각으로 한다.
     * 호출·파싱이 실패하면 RuntimeException.
     */
    List<DumpTaskV2> extractDumpTasks(List<String> segments, Set<Integer> targets, LocalDateTime now,
                                      ActiveHours activeHours, String userMemory);

    /** targets·맥락·sourceSegments 규칙은 extractDumpTasks와 같다. 호출·파싱이 실패하면 RuntimeException. */
    List<DumpIdeaNodeV2> extractDumpIdeas(List<String> segments, Set<Integer> targets, String userMemory);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PriorityResult(double score, String category, String reason) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record ScheduleInferenceResult(
            String startTime,
            String deadline,
            Integer estimatedMinutes,
            String reason
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record BrainDumpResult(List<BrainDumpTask> tasks) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record IdeaExtractResult(List<IdeaNode> ideas) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record IdeaNode(String title, String content, String category, List<IdeaNode> children) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record SubtaskResult(List<SubtaskProposal> subtasks) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record SubtaskProposal(
            String title,
            String description,
            Integer estimatedMinutes
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record BrainDumpTask(
            String title,
            String description,
            String deadline,
            Integer estimatedMinutes,
            Double priorityScore,
            String category
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record DumpTaskV2(
            String title,
            String description,
            String deadline,
            Integer estimatedMinutes,
            Double priorityScore,
            String category,
            @JsonFormat(with = JsonFormat.Feature.ACCEPT_SINGLE_VALUE_AS_ARRAY) List<Integer> sourceSegments
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record DumpIdeaNodeV2(String title, String content, String category,
                          @JsonFormat(with = JsonFormat.Feature.ACCEPT_SINGLE_VALUE_AS_ARRAY) List<Integer> sourceSegments,
                          List<DumpIdeaNodeV2> children) {}
}
