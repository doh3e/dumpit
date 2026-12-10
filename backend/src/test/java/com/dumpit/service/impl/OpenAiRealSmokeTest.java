package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import com.dumpit.service.OpenAiService;
import com.dumpit.service.dump.DumpSegment;
import com.dumpit.service.dump.DumpSplitter;
import com.dumpit.service.dump.SegmentLabel;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;

/** 실제 OpenAI를 부르는 수동 스모크. OPENAI_SMOKE_KEY가 있을 때만 돈다. */
@EnabledIfEnvironmentVariable(named = "OPENAI_SMOKE_KEY", matches = ".+")
class OpenAiRealSmokeTest {

    private final OpenAiServiceImpl service = new OpenAiServiceImpl(
            System.getenv("OPENAI_SMOKE_KEY"),
            System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra"),
            "none",
            Duration.ofSeconds(20),
            Duration.ofSeconds(50),
            new ObjectMapper());

    private static final String V2_TEXT = "내일까지 보고서 내야 함. 아 졸려\n<앱 아이디어>\n- 다크모드";

    @Test
    void scorePriority() {
        OpenAiService.PriorityResult r = service.scorePriority("보고서 작성", "분기 보고서", null, 60, null);
        assertThat(r).isNotNull();
        assertThat(r.score()).isBetween(0.0, 1.0);
        assertThat(r.reason()).doesNotContain("Fallback used");
    }

    @Test
    void inferSchedule() {
        OpenAiService.ScheduleInferenceResult r = service.inferSchedule(
                "내일까지 보고서 제출", null, null, null, null, ActiveHours.DEFAULT, null);
        assertThat(r).isNotNull();
        assertThat(r.reason()).doesNotContain("Fallback used");
        assertThat(r.deadline()).isNotNull();
    }

    @Test
    void proposeSubtasks() {
        OpenAiService.SubtaskResult r = service.proposeSubtasks("이사 준비", "다음 달 이사", 240, null);
        assertThat(r).isNotNull();
        assertThat(r.subtasks()).isNotEmpty();
    }

    @Test
    void analyzeBrainDump() {
        OpenAiService.BrainDumpResult r = service.analyzeBrainDump(
                "내일까지 보고서 쓰고 금요일에 치과 예약", ActiveHours.DEFAULT, null);
        assertThat(r).isNotNull();
        assertThat(r.tasks()).isNotEmpty();
    }

    @Test
    void extractIdeas() {
        OpenAiService.IdeaExtractResult r = service.extractIdeas(
                "가계부 앱 만들까. 프론트는 리액트. 백엔드는 스프링.", null);
        assertThat(r).isNotNull();
        assertThat(r.ideas()).isNotEmpty();
    }

    private static List<String> v2Segments() {
        return DumpSplitter.split(V2_TEXT).stream().map(segment -> segment.textOf(V2_TEXT)).toList();
    }

    @Test
    void classifySegments_v2() {
        List<DumpSegment> split = DumpSplitter.split(V2_TEXT);
        assertThat(split).hasSize(4);

        List<SegmentLabel> labels = service.classifySegments(v2Segments(), null);

        assertThat(labels).hasSize(4).doesNotContainNull();
        assertThat(labels).contains(SegmentLabel.NOISE);
    }

    @Test
    void extractDumpTasks_v2() {
        List<OpenAiService.DumpTaskV2> tasks = service.extractDumpTasks(
                v2Segments(), Set.of(1), LocalDateTime.now(), ActiveHours.DEFAULT, null);

        assertThat(tasks).isNotEmpty();
        assertThat(tasks).allSatisfy(task -> {
            assertThat(task.title()).isNotBlank();
            assertThat(task.sourceSegments()).isNotEmpty().isSubsetOf(1);
        });
    }

    @Test
    void extractDumpIdeas_v2() {
        List<OpenAiService.DumpIdeaNodeV2> ideas = service.extractDumpIdeas(v2Segments(), Set.of(3, 4), null);

        assertThat(ideas).isNotEmpty();
        assertThat(ideas).anySatisfy(root -> assertThat(root.children()).isNotEmpty());
        List<OpenAiService.DumpIdeaNodeV2> all = new java.util.ArrayList<>();
        flatten(ideas, all);
        assertThat(all).allSatisfy(node -> {
            assertThat(node.title()).isNotBlank();
            assertThat(node.sourceSegments()).isSubsetOf(3, 4);
        });
    }

    @Test
    void classify에서_뽑기까지_한_흐름() {
        List<String> segments = v2Segments();
        List<SegmentLabel> labels = service.classifySegments(segments, null);
        Set<Integer> taskTargets = new TreeSet<>();
        Set<Integer> ideaTargets = new TreeSet<>();
        for (int n = 1; n <= labels.size(); n++) {
            SegmentLabel label = labels.get(n - 1);
            if (label == SegmentLabel.TASK || label == SegmentLabel.BOTH) taskTargets.add(n);
            if (label == SegmentLabel.IDEA || label == SegmentLabel.BOTH) ideaTargets.add(n);
        }
        assertThat(taskTargets).as("labels=%s", labels).isNotEmpty();
        assertThat(ideaTargets).as("labels=%s", labels).isNotEmpty();

        List<OpenAiService.DumpTaskV2> tasks = service.extractDumpTasks(
                segments, taskTargets, LocalDateTime.now(), ActiveHours.DEFAULT, null);
        List<OpenAiService.DumpIdeaNodeV2> ideas = service.extractDumpIdeas(segments, ideaTargets, null);

        assertThat(tasks).isNotEmpty();
        assertThat(tasks).allSatisfy(task -> assertThat(task.sourceSegments()).isSubsetOf(taskTargets));
        assertThat(ideas).isNotEmpty();
        List<OpenAiService.DumpIdeaNodeV2> all = new java.util.ArrayList<>();
        flatten(ideas, all);
        assertThat(all).allSatisfy(node -> assertThat(node.sourceSegments()).isSubsetOf(ideaTargets));
    }

    private static void flatten(List<OpenAiService.DumpIdeaNodeV2> nodes, List<OpenAiService.DumpIdeaNodeV2> out) {
        if (nodes == null) return;
        for (OpenAiService.DumpIdeaNodeV2 node : nodes) {
            out.add(node);
            flatten(node.children(), out);
        }
    }
}
