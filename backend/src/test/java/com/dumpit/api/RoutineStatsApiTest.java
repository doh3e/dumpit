package com.dumpit.api;

import com.dumpit.entity.Routine;
import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import com.dumpit.repository.RoutineRepository;
import com.dumpit.repository.TaskRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.closeTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RoutineStatsApiTest extends ApiIntegrationTestBase {

    @Autowired private RoutineRepository routineRepository;
    @Autowired private TaskRepository taskRepository;

    private Routine seedRoutine(User user, String name, Task.Category category, boolean enabled) {
        Routine routine = Routine.of(user, name);
        routine.setRepeatType(Routine.RepeatType.DAILY);
        routine.setCategory(category);
        routine.setEnabled(enabled);
        return routineRepository.save(routine);
    }

    private Task seedOccurrence(Routine routine, Task.Status status, int daysAgo,
                                LocalDateTime deadline, boolean deleted) {
        Task task = Task.of(routine.getUser(), routine.getName(), null, deadline, null);
        task.setCategory(routine.getCategory() != null ? routine.getCategory() : Task.Category.ROUTINE);
        task.setStatus(status);
        if (status == Task.Status.DONE) task.setCompletedAt(LocalDateTime.now().minusDays(daysAgo));
        task.setRoutine(routine);
        task.setRoutineScheduledDate(LocalDate.now().minusDays(daysAgo));
        if (deleted) task.setDeletedAt(LocalDateTime.now());
        return taskRepository.save(task);
    }

    private Task seedOccurrence(Routine routine, Task.Status status, int daysAgo) {
        return seedOccurrence(routine, status, daysAgo, null, false);
    }

    private record Seeded(Routine stretching, Routine words, Routine unclassified) {}

    /**
     * userA 시드 — 기대값:
     * - 스트레칭(HEALTH, 켜짐): 30d 2/4(완료·완료후삭제 / 미완료 경과·미완료 삭제, 오늘 마감전 제외), all 3/5
     * - 영단어(STUDY, 꺼짐): 30d 1/1, all 1/2
     * - 미분류(null): 회차 없음 → counted 0, successRate null
     * - 삭제된 루틴: 목록 제외, DONE 2건(1건은 태스크도 삭제)은 totalCompleted에만 포함
     * totalCompleted = 3 + 1 + 2 = 6 (루틴 아닌 DONE 태스크·userB 데이터 제외)
     */
    private Seeded seedUserA() {
        Routine stretching = seedRoutine(userA, "아침 스트레칭", Task.Category.HEALTH, true);
        seedOccurrence(stretching, Task.Status.DONE, 1);
        seedOccurrence(stretching, Task.Status.DONE, 2, null, true);
        seedOccurrence(stretching, Task.Status.TODO, 3);
        seedOccurrence(stretching, Task.Status.TODO, 4, LocalDateTime.now().plusDays(1), true);
        seedOccurrence(stretching, Task.Status.TODO, 0, LocalDateTime.now().plusHours(1), false);
        seedOccurrence(stretching, Task.Status.DONE, 40);

        Routine words = seedRoutine(userA, "영단어 30개", Task.Category.STUDY, false);
        seedOccurrence(words, Task.Status.DONE, 5);
        seedOccurrence(words, Task.Status.TODO, 60);

        Routine unclassified = seedRoutine(userA, "물 마시기", null, true);

        Routine removed = seedRoutine(userA, "지운 루틴", Task.Category.CHORE, true);
        seedOccurrence(removed, Task.Status.DONE, 1);
        seedOccurrence(removed, Task.Status.DONE, 2, null, true);
        seedOccurrence(removed, Task.Status.TODO, 3);
        removed.markDeleted();
        routineRepository.save(removed);

        Task plain = Task.of(userA, "일반 할 일", null, null, null);
        plain.setStatus(Task.Status.DONE);
        plain.setCompletedAt(LocalDateTime.now());
        taskRepository.save(plain);

        return new Seeded(stretching, words, unclassified);
    }

    private void seedUserB() {
        Routine other = seedRoutine(userB, "B 루틴", Task.Category.WORK, true);
        seedOccurrence(other, Task.Status.DONE, 1);
        seedOccurrence(other, Task.Status.DONE, 2);
        seedOccurrence(other, Task.Status.TODO, 3);
    }

    @Test
    void 기본_30일_통계() throws Exception {
        Seeded s = seedUserA();
        seedUserB();

        MvcResult result = mockMvc.perform(get("/me/routine-stats").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCompleted").value(6))
                .andExpect(jsonPath("$.periodSuccessRate", closeTo(3.0 / 5.0, 1e-9)))
                .andExpect(jsonPath("$.routines.length()").value(3))
                // 정렬: 회차 있는 루틴 → 성공률 내림차순, 회차 없는 루틴은 뒤
                .andExpect(jsonPath("$.routines[0].routineId").value(s.words().getRoutineId().toString()))
                .andExpect(jsonPath("$.routines[0].name").value("영단어 30개"))
                .andExpect(jsonPath("$.routines[0].category").value("STUDY"))
                .andExpect(jsonPath("$.routines[0].enabled").value(false))
                .andExpect(jsonPath("$.routines[0].succeeded").value(1))
                .andExpect(jsonPath("$.routines[0].counted").value(1))
                .andExpect(jsonPath("$.routines[0].successRate", closeTo(1.0, 1e-9)))
                .andExpect(jsonPath("$.routines[1].routineId").value(s.stretching().getRoutineId().toString()))
                .andExpect(jsonPath("$.routines[1].category").value("HEALTH"))
                .andExpect(jsonPath("$.routines[1].enabled").value(true))
                .andExpect(jsonPath("$.routines[1].succeeded").value(2))
                .andExpect(jsonPath("$.routines[1].counted").value(4))
                .andExpect(jsonPath("$.routines[1].successRate", closeTo(0.5, 1e-9)))
                .andExpect(jsonPath("$.routines[2].routineId").value(s.unclassified().getRoutineId().toString()))
                .andExpect(jsonPath("$.routines[2].succeeded").value(0))
                .andExpect(jsonPath("$.routines[2].counted").value(0))
                .andReturn();

        // 클라이언트 계약: 미분류 category와 회차 없는 successRate는 필드가 있고 값이 null
        JsonNode unclassified = objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("routines").get(2);
        assertThat(unclassified.has("category")).isTrue();
        assertThat(unclassified.get("category").isNull()).isTrue();
        assertThat(unclassified.has("successRate")).isTrue();
        assertThat(unclassified.get("successRate").isNull()).isTrue();
    }

    @Test
    void 기간_30d를_명시해도_기본값과_같다() throws Exception {
        seedUserA();

        mockMvc.perform(get("/me/routine-stats").param("period", "30d").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.periodSuccessRate", closeTo(3.0 / 5.0, 1e-9)))
                .andExpect(jsonPath("$.routines[1].counted").value(4));
    }

    @Test
    void 기간_all은_30일_이전_회차까지_집계하고_총완수는_기간과_무관하다() throws Exception {
        Seeded s = seedUserA();
        seedUserB();

        mockMvc.perform(get("/me/routine-stats").param("period", "all").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCompleted").value(6))
                .andExpect(jsonPath("$.periodSuccessRate", closeTo(4.0 / 7.0, 1e-9)))
                .andExpect(jsonPath("$.routines.length()").value(3))
                .andExpect(jsonPath("$.routines[0].routineId").value(s.stretching().getRoutineId().toString()))
                .andExpect(jsonPath("$.routines[0].succeeded").value(3))
                .andExpect(jsonPath("$.routines[0].counted").value(5))
                .andExpect(jsonPath("$.routines[0].successRate", closeTo(0.6, 1e-9)))
                .andExpect(jsonPath("$.routines[1].routineId").value(s.words().getRoutineId().toString()))
                .andExpect(jsonPath("$.routines[1].succeeded").value(1))
                .andExpect(jsonPath("$.routines[1].counted").value(2))
                .andExpect(jsonPath("$.routines[1].successRate", closeTo(0.5, 1e-9)))
                .andExpect(jsonPath("$.routines[2].routineId").value(s.unclassified().getRoutineId().toString()));
    }

    @Test
    void 다른_유저의_루틴과_회차는_섞이지_않는다() throws Exception {
        seedUserA();
        seedUserB();

        mockMvc.perform(get("/me/routine-stats").param("period", "all").with(asUser(USER_B)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCompleted").value(2))
                .andExpect(jsonPath("$.routines.length()").value(1))
                .andExpect(jsonPath("$.routines[0].name").value("B 루틴"))
                .andExpect(jsonPath("$.routines[0].succeeded").value(2))
                .andExpect(jsonPath("$.routines[0].counted").value(3));
    }

    @Test
    void 루틴이_없으면_빈_목록과_null_성공률() throws Exception {
        MvcResult result = mockMvc.perform(get("/me/routine-stats").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCompleted").value(0))
                .andExpect(jsonPath("$.routines.length()").value(0))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.has("periodSuccessRate")).isTrue();
        assertThat(body.get("periodSuccessRate").isNull()).isTrue();
    }

    @Test
    void 지원하지_않는_기간이면_400_한글() throws Exception {
        MvcResult result = mockMvc.perform(get("/me/routine-stats").param("period", "7d").with(asUser(USER_A)))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertKoreanError(result);
    }

    @Test
    void 미인증이면_401_한글() throws Exception {
        MvcResult result = mockMvc.perform(get("/me/routine-stats"))
                .andExpect(status().isUnauthorized())
                .andReturn();
        assertKoreanError(result);
    }

    @Test
    void 쿼리수는_루틴과_회차_수와_무관하다() throws Exception {
        for (int i = 0; i < 10; i++) {
            Routine routine = seedRoutine(userA, "루틴" + i, Task.Category.HEALTH, true);
            for (int d = 1; d <= 5; d++) {
                seedOccurrence(routine, d % 2 == 0 ? Task.Status.DONE : Task.Status.TODO, d);
            }
        }

        long count = queryCount(() -> mockMvc.perform(get("/me/routine-stats").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.routines.length()").value(10)));

        // 실측값 5 (2026-12-08 측정: 가드 필터 유저 조회 1 + 컨트롤러 유저 조회 1 + 루틴 목록 1 + 회차 프로젝션 1
        // + 완수 카운트 1) + 여유 2 = 7로 고정. 루틴 10개라 N+1이면 이 상한을 크게 넘는다.
        assertThat(count).isLessThanOrEqualTo(7);
    }
}
