package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import com.dumpit.service.OpenAiService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** 실제 OpenAI를 부르는 수동 스모크. OPENAI_SMOKE_KEY가 있을 때만 돈다. */
@EnabledIfEnvironmentVariable(named = "OPENAI_SMOKE_KEY", matches = ".+")
class OpenAiRealSmokeTest {

    private final OpenAiServiceImpl service = new OpenAiServiceImpl(
            System.getenv("OPENAI_SMOKE_KEY"),
            System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra"),
            "none",
            new ObjectMapper());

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
}
