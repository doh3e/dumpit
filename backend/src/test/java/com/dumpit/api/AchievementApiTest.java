package com.dumpit.api;

import com.dumpit.entity.BrainDump;
import com.dumpit.entity.Idea;
import com.dumpit.entity.Routine;
import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.repository.IdeaRepository;
import com.dumpit.repository.RoutineRepository;
import com.dumpit.repository.TaskRepository;
import com.dumpit.repository.UserAchievementRepository;
import com.dumpit.service.AccountPurgeScheduler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AchievementApiTest extends ApiIntegrationTestBase {

    @Autowired private TaskRepository taskRepository;
    @Autowired private IdeaRepository ideaRepository;
    @Autowired private RoutineRepository routineRepository;
    @Autowired private BrainDumpRepository brainDumpRepository;
    @Autowired private UserAchievementRepository userAchievementRepository;
    @Autowired private AccountPurgeScheduler accountPurgeScheduler;

    private JsonNode getAchievements(String email) throws Exception {
        String body = mockMvc.perform(get("/me/achievements").with(asUser(email)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body);
    }

    private JsonNode findAchievement(JsonNode response, String code) {
        for (JsonNode item : response.get("items")) {
            if (code.equals(item.get("code").asString())) return item;
        }
        throw new AssertionError("업적 코드를 찾을 수 없음: " + code);
    }

    private Task seedDoneTask(User user, LocalDateTime completedAt, Routine routine, LocalDate scheduledDate) {
        Task task = Task.of(user, "완료 태스크", null, null, 30);
        task.setStatus(Task.Status.DONE);
        task.setCompletedAt(completedAt);
        if (routine != null) {
            task.setRoutine(routine);
            task.setRoutineScheduledDate(scheduledDate);
        }
        return taskRepository.save(task);
    }

    @Test
    void 미인증이면_401_한글() throws Exception {
        MvcResult result = mockMvc.perform(get("/me/achievements"))
                .andExpect(status().isUnauthorized())
                .andReturn();
        assertKoreanError(result);
    }

    @Test
    void 신규_유저는_0개_달성_12종_목록을_반환한다() throws Exception {
        JsonNode res = getAchievements(USER_A);

        assertThat(res.get("achievedCount").asInt()).isZero();
        assertThat(res.get("totalCount").asInt()).isEqualTo(12);
        assertThat(res.get("items")).hasSize(12);
        assertThat(res.get("newlyAchieved")).isEmpty();
        assertThat(findAchievement(res, "task.first").get("achieved").asBoolean()).isFalse();
        assertThat(findAchievement(res, "task.first").get("achievedAt").isNull()).isTrue();
    }

    @Test
    void 기존_기록_소급_판정_및_멱등성을_보장한다() throws Exception {
        LocalDateTime baseDay = LocalDateTime.now().minusDays(10).withHour(14).withMinute(0).withSecond(0).withNano(0);
        // 7일 연속 완료 (소급)
        for (int i = 0; i < 7; i++) {
            seedDoneTask(userA, baseDay.plusDays(i), null, null);
        }
        // 아이디어 50개
        for (int i = 0; i < 50; i++) {
            ideaRepository.save(Idea.of(userA, "아이디어 " + i, null));
        }
        // 뽀모도로 누적 10시간 (600분)
        jdbcTemplate.update("UPDATE users SET pomodoro_total_minutes = 600 WHERE user_id = ?", userA.getUserId());
        // 확정된 브레인덤프 30건 (v2 CONFIRMED 20건 + 구경로 ANALYZED 10건), 미확정 CLASSIFIED 5건은 미포함
        for (int i = 0; i < 20; i++) {
            jdbcTemplate.update(
                    "INSERT INTO brain_dumps (dump_id, user_id, raw_text, status, stage, extract_attempts, created_at) "
                            + "VALUES (?, ?, '덤프', 'ANALYZED', 'CONFIRMED', 0, ?)",
                    UUID.randomUUID(), userA.getUserId(), LocalDateTime.now().minusHours(i));
        }
        for (int i = 0; i < 10; i++) {
            BrainDump legacy = BrainDump.of(userA, "구 덤프 " + i);
            legacy.markAnalyzed();
            brainDumpRepository.save(legacy);
        }
        for (int i = 0; i < 5; i++) {
            jdbcTemplate.update(
                    "INSERT INTO brain_dumps (dump_id, user_id, raw_text, status, stage, extract_attempts, created_at) "
                            + "VALUES (?, ?, '미확정', 'ANALYZED', 'CLASSIFIED', 0, ?)",
                    UUID.randomUUID(), userA.getUserId(), LocalDateTime.now());
        }

        // 1차 조회: 5종 소급 달성 (task.first, streak.7, dump.30, idea.50, pomo.10h)
        JsonNode first = getAchievements(USER_A);
        assertThat(first.get("achievedCount").asInt()).isEqualTo(5);
        assertThat(first.get("newlyAchieved")).hasSize(5);
        assertThat(findAchievement(first, "task.first").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(first, "streak.7").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(first, "dump.30").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(first, "dump.30").get("current").asInt()).isEqualTo(30);
        assertThat(findAchievement(first, "idea.50").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(first, "pomo.10h").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(first, "pomo.50h").get("achieved").asBoolean()).isFalse();
        assertThat(findAchievement(first, "pomo.50h").get("current").asInt()).isEqualTo(10);

        String firstAchievedAt = findAchievement(first, "task.first").get("achievedAt").asString();

        // 2차 조회: 멱등 — newlyAchieved는 비어 있고 achievedAt·행 수 동일
        JsonNode second = getAchievements(USER_A);
        assertThat(second.get("achievedCount").asInt()).isEqualTo(5);
        assertThat(second.get("newlyAchieved")).isEmpty();
        assertThat(findAchievement(second, "task.first").get("achievedAt").asString()).isEqualTo(firstAchievedAt);
        assertThat(userAchievementRepository.findByUserUserIdOrderByAchievedAtDesc(userA.getUserId())).hasSize(5);
    }

    @Test
    void 루틴_업적_30회_및_한달_성공률_80퍼센트는_최소_5회차_요건을_지킨다() throws Exception {
        Routine routine = Routine.of(userA, "매일 운동");
        routine.setRepeatType(Routine.RepeatType.DAILY);
        routine.setCategory(Task.Category.HEALTH);
        routine.setEnabled(true);
        routine = routineRepository.save(routine);

        // 30일 이내 4회 완료 (4/4 = 100%이지만 5회 미만이라 routine.rate_80 미달성)
        for (int i = 1; i <= 4; i++) {
            seedDoneTask(userA, LocalDateTime.now().minusDays(i), routine, LocalDate.now().minusDays(i));
        }
        JsonNode underMin = getAchievements(USER_A);
        assertThat(findAchievement(underMin, "routine.rate_80").get("achieved").asBoolean()).isFalse();
        assertThat(findAchievement(underMin, "routine.rate_80").get("current").asInt()).isZero();

        // 실패 1건 추가 -> 4/5 = 80% (5회 이상 충족 -> routine.rate_80 달성!)
        Task missed = Task.of(userA, "매일 운동", null, LocalDateTime.now().minusDays(5), null);
        missed.setRoutine(routine);
        missed.setRoutineScheduledDate(LocalDate.now().minusDays(5));
        missed.setStatus(Task.Status.TODO);
        taskRepository.save(missed);

        JsonNode reachedRate = getAchievements(USER_A);
        assertThat(findAchievement(reachedRate, "routine.rate_80").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(reachedRate, "routine.rate_80").get("current").asInt()).isEqualTo(80);
        assertThat(findAchievement(reachedRate, "routine.one_30").get("achieved").asBoolean()).isFalse();
        assertThat(findAchievement(reachedRate, "routine.one_30").get("current").asInt()).isEqualTo(4);

        // 과거 회차 26건 더 완료 -> 단일 루틴 30회 달성
        for (int i = 31; i <= 56; i++) {
            seedDoneTask(userA, LocalDateTime.now().minusDays(i), routine, LocalDate.now().minusDays(i));
        }
        JsonNode reached30 = getAchievements(USER_A);
        assertThat(findAchievement(reached30, "routine.one_30").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(reached30, "routine.one_30").get("current").asInt()).isEqualTo(30);
    }

    @Test
    void 달성한_업적은_태스크_완료_해제나_아이디어_삭제_후에도_회수되지_않는다() throws Exception {
        Task task = taskRepository.save(Task.of(userA, "첫 할 일", null, null, 30));
        // 이벤트 시점 판정: PATCH /tasks/{id}로 DONE 전환 -> 즉시 task.first 달성
        mockMvc.perform(patch("/tasks/{id}", task.getTaskId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DONE\"}"))
                .andExpect(status().isOk());

        assertThat(userAchievementRepository.existsByUserUserIdAndAchievementCode(userA.getUserId(), "task.first"))
                .isTrue();

        // 아이디어 50개 생성 (마지막은 API로 생성하여 이벤트 판정 확인)
        for (int i = 0; i < 49; i++) {
            ideaRepository.save(Idea.of(userA, "아이디어 " + i, null));
        }
        String createdIdeaJson = mockMvc.perform(post("/ideas").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"50번째 아이디어\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String ideaId = objectMapper.readTree(createdIdeaJson).get("ideaId").asString();

        assertThat(userAchievementRepository.existsByUserUserIdAndAchievementCode(userA.getUserId(), "idea.50"))
                .isTrue();

        // 이제 태스크 완료 해제 + 아이디어 1개 삭제 -> 수치 감소
        mockMvc.perform(patch("/tasks/{id}", task.getTaskId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"TODO\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(delete("/ideas/{id}", ideaId).with(asUser(USER_A)))
                .andExpect(status().isNoContent());

        // 업적은 절대 회수되지 않는다
        JsonNode after = getAchievements(USER_A);
        assertThat(findAchievement(after, "task.first").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(after, "task.first").get("current").asInt()).isEqualTo(1);
        assertThat(findAchievement(after, "idea.50").get("achieved").asBoolean()).isTrue();
        assertThat(findAchievement(after, "idea.50").get("current").asInt()).isEqualTo(50);
    }

    @Test
    void 전용_보상은_구매_불가하고_획득한_행성_장착_및_스티커_부착을_허용한다() throws Exception {
        jdbcTemplate.update("UPDATE users SET coin_balance = 5000 WHERE user_id = ?", userA.getUserId());
        Task task = taskRepository.save(Task.of(userA, "스티커 붙일 할 일", null, null, 30));
        Idea idea = ideaRepository.save(Idea.of(userA, "스티커 붙일 아이디어", null));

        // 1) 업적 전용 보상은 상점에서 구매 불가 (400 한글)
        MvcResult buySticker = mockMvc.perform(post("/shop/purchase").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"sticker.ach.sprout\"}"))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertKoreanError(buySticker);

        MvcResult buyPlanet = mockMvc.perform(post("/shop/purchase").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"planet.ach.chrono\"}"))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertKoreanError(buyPlanet);

        // 2) 미획득 상태에서는 장착·스티커 부착 모두 400
        mockMvc.perform(put("/shop/equip").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"planet.ach.chrono\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/tasks/{id}/sticker", task.getTaskId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"sticker.ach.sprout\"}"))
                .andExpect(status().isBadRequest());

        // 3) task.first(스티커) + pomo.50h(행성) 달성
        mockMvc.perform(patch("/tasks/{id}", task.getTaskId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DONE\"}"))
                .andExpect(status().isOk());
        jdbcTemplate.update("UPDATE users SET pomodoro_total_minutes = 3000 WHERE user_id = ?", userA.getUserId());
        getAchievements(USER_A);

        // 4) GET /shop/catalog는 여전히 52개 items 유지 + ownedStickers에 전용 스티커 포함
        String catalogJson = mockMvc.perform(get("/shop/catalog").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(52))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode catalogNode = objectMapper.readTree(catalogJson);
        assertThat(catalogNode.get("ownedStickers").toString()).contains("sticker.ach.sprout");
        String rewards = catalogNode.get("earnedRewards").toString();
        assertThat(rewards).contains("sticker.ach.sprout", "첫 할 일 완료", "planet.ach.chrono", "뽀모도로 누적 50시간")
                .doesNotContain("planet.ach.crown", "price");
        mockMvc.perform(get("/shop/catalog").with(asUser(USER_B)))
                .andExpect(jsonPath("$.earnedRewards").isEmpty());
        for (JsonNode item : catalogNode.get("items")) {
            assertThat(item.get("code").asString()).doesNotContain(".ach.");
        }

        // 5) 획득한 전용 행성 장착 성공 및 /auth/me equipments 반영
        mockMvc.perform(put("/shop/equip").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"planet.ach.chrono\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/shop/catalog").with(asUser(USER_A)))
                .andExpect(jsonPath("$.earnedRewards[?(@.equipped == true)].code")
                        .value(org.hamcrest.Matchers.contains("planet.ach.chrono")));
        mockMvc.perform(get("/auth/me").with(asUser(USER_A)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.equipments.PLANET").value("planet.ach.chrono"));

        // 6) 획득한 전용 스티커는 equip 불가(400), 태스크·아이디어 부착은 성공(200)
        mockMvc.perform(put("/shop/equip").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"sticker.ach.sprout\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/tasks/{id}/sticker", task.getTaskId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"sticker.ach.sprout\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stickerCode").value("sticker.ach.sprout"));
        mockMvc.perform(put("/ideas/{id}/sticker", idea.getIdeaId()).with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"sticker.ach.sprout\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stickerCode").value("sticker.ach.sprout"));
    }

    @Test
    void 뽀모도로_완료_시점에도_업적이_자동_판정된다() throws Exception {
        // 575분 누적 상태에서 25분 집중 세션 완료 -> 600분(10시간) 도달
        jdbcTemplate.update(
                "UPDATE users SET pomodoro_total_minutes = 575, pomodoro_started_at = ? WHERE user_id = ?",
                LocalDateTime.now().minusMinutes(26), userA.getUserId());

        mockMvc.perform(post("/pomodoro/complete").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(Map.of("focusMinutes", 25))))
                .andExpect(status().isOk());

        assertThat(userAchievementRepository.existsByUserUserIdAndAchievementCode(userA.getUserId(), "pomo.10h"))
                .isTrue();
    }

    @Test
    void 탈퇴_유예_만료_영구삭제시_user_achievements도_FK_위반없이_함께_삭제된다() throws Exception {
        seedDoneTask(userA, LocalDateTime.now(), null, null);
        getAchievements(USER_A);
        assertThat(userAchievementRepository.findByUserUserIdOrderByAchievedAtDesc(userA.getUserId())).hasSize(1);

        mockMvc.perform(delete("/me/account").with(asUser(USER_A)))
                .andExpect(status().isNoContent());
        jdbcTemplate.update("UPDATE users SET purge_after = ? WHERE user_id = ?",
                LocalDateTime.now().minusDays(1), userA.getUserId());

        accountPurgeScheduler.purgeExpiredAccounts();

        assertThat(userRepository.findById(userA.getUserId())).isEmpty();
        assertThat(userAchievementRepository.findByUserUserIdOrderByAchievedAtDesc(userA.getUserId())).isEmpty();
    }
}
