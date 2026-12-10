package com.dumpit.api;

import com.dumpit.entity.BrainDump;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.dump.SegmentLabel;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static com.dumpit.service.dump.SegmentLabel.BOTH;
import static com.dumpit.service.dump.SegmentLabel.IDEA;
import static com.dumpit.service.dump.SegmentLabel.TASK;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BrainDumpV2ConfirmApiTest extends ApiIntegrationTestBase {

    @Autowired private BrainDumpRepository brainDumpRepository;
    @Autowired private DataSource dataSource;

    private static final String TEXT = "보고서 내일까지 내기\n보드게임 모임 열면 좋겠다\n공지 초안 쓰고 모임도 열자";

    private static final String PAST_DEADLINE_MESSAGE = "마감일시는 현재 시간 이후로 설정해야 합니다.";

    private final LocalDateTime future = LocalDateTime.now().plusDays(2).truncatedTo(ChronoUnit.SECONDS);

    // ---------- 도우미 ----------

    private UUID createDump(String email) throws Exception {
        given(openAiService.classifySegments(anyList(), any())).willReturn(List.of(TASK, IDEA, BOTH));
        MvcResult result = mockMvc.perform(post("/brain-dump/v2").with(asUser(email))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(Map.of(
                                "rawText", TEXT, "requestId", UUID.randomUUID()))))
                .andExpect(status().isCreated())
                .andReturn();
        return UUID.fromString(json(result).get("dumpId").asString());
    }

    private UUID createExtractedDump(String email) throws Exception {
        UUID dumpId = createDump(email);
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willReturn(List.of(
                new DumpTaskV2("보고서 내기", null, null, 60, 0.7, "WORK", List.of(1)),
                new DumpTaskV2("공지 초안 쓰기", "모임 공지", null, 30, 0.4, "HOBBY", List.of(3))));
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willReturn(List.of(
                new DumpIdeaNodeV2("보드게임 모임", "한 달에 한 번", "HOBBY", List.of(2), List.of()),
                new DumpIdeaNodeV2("모임 열기", null, "HOBBY", List.of(3), List.of())));
        mockMvc.perform(post("/brain-dump/{dumpId}/extract", dumpId).with(asUser(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("EXTRACTED"));
        return dumpId;
    }

    private ResultActions confirm(String email, UUID dumpId, List<Map<String, Object>> items) throws Exception {
        return mockMvc.perform(post("/brain-dump/{dumpId}/confirm-v2", dumpId).with(asUser(email))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsBytes(Map.of("items", items))));
    }

    private static Map<String, Object> item(String key, String kind, Map<String, Object> task, Map<String, Object> idea) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", key);
        item.put("kind", kind);
        item.put("task", task);
        item.put("idea", idea);
        return item;
    }

    private static Map<String, Object> task(String title, String description, LocalDateTime deadline,
                                            Integer minutes, Double score, String category) {
        Map<String, Object> task = new LinkedHashMap<>();
        task.put("title", title);
        task.put("description", description);
        task.put("deadline", deadline);
        task.put("estimatedMinutes", minutes);
        task.put("priorityScore", score);
        task.put("category", category);
        return task;
    }

    private Map<String, Object> task(String title) {
        return task(title, null, future, 30, 0.6, "WORK");
    }

    private static Map<String, Object> idea(String title, String content, String category, String parentKey) {
        Map<String, Object> idea = new LinkedHashMap<>();
        idea.put("title", title);
        idea.put("content", content);
        idea.put("category", category);
        idea.put("parentKey", parentKey);
        return idea;
    }

    private static Map<String, Object> idea(String title) {
        return idea(title, null, "HOBBY", null);
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private String stage(UUID dumpId) {
        return jdbcTemplate.queryForObject("SELECT stage FROM brain_dumps WHERE dump_id = ?", String.class, dumpId);
    }

    private int count(String table) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM " + table, Integer.class);
    }

    private int activities(String action) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM activity_logs WHERE action = ?", Integer.class, action);
    }

    private static JsonNode byTitle(JsonNode array, String title) {
        for (JsonNode n : array) {
            if (n.get("title").asString().equals(title)) return n;
        }
        throw new AssertionError("제목이 없다: " + title);
    }

    private void assertNothingCreated(UUID dumpId) {
        assertThat(count("tasks")).isZero();
        assertThat(count("ideas")).isZero();
        assertThat(count("activity_logs")).isZero();
        assertThat(stage(dumpId)).isEqualTo("EXTRACTED");
    }

    private void assertItemInvalid(UUID dumpId, List<Map<String, Object>> items, String itemKey, String field)
            throws Exception {
        MvcResult result = confirm(USER_A, dumpId, items)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DUMP_ITEM_INVALID"))
                .andExpect(jsonPath("$.itemKey").value(itemKey))
                .andExpect(jsonPath("$.field").value(field))
                .andReturn();
        assertKoreanError(result);
        assertNothingCreated(dumpId);
    }

    // ---------- 만들기 ----------

    @Test
    void 할일_아이디어_둘다를_만들고_201() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);
        int usageRowsBefore = count("ai_usage_logs");

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "TASK", task("보고서 내기", "  분기 보고서  ", future, 60, 0.7, "WORK"), null),
                        item("i2", "IDEA", null, idea("보드게임 모임", "한 달에 한 번", "HOBBY", null)),
                        item("i3", "BOTH", task("공지 초안 쓰기", null, future, 30, 0.4, "APPOINTMENT"),
                                idea("모임 열기", null, "HOBBY", null))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tasks.length()").value(2))
                .andExpect(jsonPath("$.ideas.length()").value(2))
                .andReturn();

        JsonNode body = json(result);
        JsonNode report = byTitle(body.get("tasks"), "보고서 내기");
        assertThat(report.get("description").asString()).isEqualTo("분기 보고서");
        assertThat(report.get("category").asString()).isEqualTo("WORK");
        assertThat(report.get("estimatedMinutes").asInt()).isEqualTo(60);
        JsonNode notice = byTitle(body.get("tasks"), "공지 초안 쓰기");
        assertThat(notice.get("category").asString()).isEqualTo("APPOINTMENT");
        JsonNode both = byTitle(body.get("ideas"), "모임 열기");
        assertThat(both.get("category").asString()).isEqualTo("HOBBY");
        assertThat(both.get("convertedTaskId").asString()).isEqualTo(notice.get("taskId").asString());
        assertThat(both.get("convertedAt").isNull()).isFalse();
        assertThat(byTitle(body.get("ideas"), "보드게임 모임").get("convertedTaskId").isNull()).isTrue();

        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM tasks WHERE dump_id = ?", Integer.class, dumpId))
                .isEqualTo(2);
        UUID bothId = UUID.fromString(both.get("ideaId").asString());
        assertThat(jdbcTemplate.queryForObject("SELECT converted_task_id::text FROM ideas WHERE idea_id = ?",
                String.class, bothId)).isEqualTo(notice.get("taskId").asString());
        assertThat(stage(dumpId)).isEqualTo("CONFIRMED");
        assertThat(count("ai_usage_logs")).isEqualTo(usageRowsBefore);

        assertThat(activities("TASK_CREATED")).isEqualTo(2);
        assertThat(activities("IDEA_CREATED")).isEqualTo(2);
        assertThat(activities("IDEA_CONVERTED")).isEqualTo(1);
        Map<String, Object> converted = jdbcTemplate.queryForMap(
                "SELECT target_id::text AS target_id, before_json, after_json FROM activity_logs"
                        + " WHERE action = 'IDEA_CONVERTED'");
        assertThat(converted.get("target_id")).isEqualTo(bothId.toString());
        assertThat(objectMapper.readTree((String) converted.get("before_json")).get("convertedTaskId").isNull())
                .isTrue();
        assertThat(objectMapper.readTree((String) converted.get("after_json")).get("convertedTaskId").asString())
                .isEqualTo(notice.get("taskId").asString());
    }

    @Test
    void 머리글_자식은_parent_idea_id로_이어진다() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i2", "IDEA", null, idea("동선 지도", null, "WORK", "i1")),
                        item("i1", "IDEA", null, idea("여행 앱", null, "WORK", null)),
                        item("i3", "BOTH", task("경비 표 만들기"), idea("경비 나누기", null, "WORK", "i1")),
                        item("i4", "TASK", task("항공권 알아보기"), null)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ideas.length()").value(3))
                .andReturn();

        JsonNode ideas = json(result).get("ideas");
        String headId = byTitle(ideas, "여행 앱").get("ideaId").asString();
        assertThat(byTitle(ideas, "여행 앱").get("parentIdeaId").isNull()).isTrue();
        assertThat(byTitle(ideas, "동선 지도").get("parentIdeaId").asString()).isEqualTo(headId);
        assertThat(byTitle(ideas, "경비 나누기").get("parentIdeaId").asString()).isEqualTo(headId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM ideas WHERE parent_idea_id = ?", Integer.class, UUID.fromString(headId)))
                .isEqualTo(2);
    }

    @Test
    void 클라이언트_키_c1_항목도_만든다() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "IDEA", null, idea("보드게임 모임")),
                        item("c1", "IDEA", null, idea("아 졸려", null, "OTHER", "i1")),
                        item("c2", "TASK", task("일찍 자기"), null)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tasks.length()").value(1))
                .andExpect(jsonPath("$.ideas.length()").value(2))
                .andReturn();

        JsonNode ideas = json(result).get("ideas");
        assertThat(byTitle(ideas, "아 졸려").get("parentIdeaId").asString())
                .isEqualTo(byTitle(ideas, "보드게임 모임").get("ideaId").asString());
        assertThat(json(result).get("tasks").get(0).get("title").asString()).isEqualTo("일찍 자기");
    }

    @Test
    void ROUTINE_카테고리는_OTHER() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "BOTH", task("물 마시기", null, future, 5, 0.5, "ROUTINE"),
                                idea("물 마시는 습관", null, "routine", null)),
                        item("i2", "TASK", task("모르는 칸", null, null, null, null, "SOCIAL"), null)))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode body = json(result);
        assertThat(byTitle(body.get("tasks"), "물 마시기").get("category").asString()).isEqualTo("OTHER");
        assertThat(byTitle(body.get("tasks"), "모르는 칸").get("category").asString()).isEqualTo("OTHER");
        assertThat(byTitle(body.get("ideas"), "물 마시는 습관").get("category").asString()).isEqualTo("OTHER");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM tasks WHERE category = 'ROUTINE'", Integer.class)).isZero();
    }

    @Test
    void 우선순위는_0과_1_사이로_자르고_없으면_0점5() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "TASK", task("높음", null, future, 30, 1.7, "WORK"), null),
                        item("i2", "TASK", task("낮음", null, future, 30, -0.3, "WORK"), null),
                        item("i3", "TASK", task("없음", null, null, null, null, null), null)))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode tasks = json(result).get("tasks");
        assertThat(byTitle(tasks, "높음").get("aiPriorityScore").asDouble()).isEqualTo(1.0);
        assertThat(byTitle(tasks, "낮음").get("aiPriorityScore").asDouble()).isEqualTo(0.0);
        assertThat(byTitle(tasks, "없음").get("aiPriorityScore").asDouble()).isEqualTo(0.5);
        assertThat(byTitle(tasks, "없음").get("deadline").isNull()).isTrue();
    }

    @Test
    void 유한하지_않은_우선순위는_0점5() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "TASK", task("엔", null, future, 30, Double.NaN, "WORK"), null),
                        item("i2", "TASK", task("무한", null, future, 30, Double.POSITIVE_INFINITY, "WORK"), null),
                        item("i3", "TASK", task("음의무한", null, future, 30, Double.NEGATIVE_INFINITY, "WORK"), null)))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode tasks = json(result).get("tasks");
        assertThat(byTitle(tasks, "엔").get("aiPriorityScore").asDouble()).isEqualTo(0.5);
        assertThat(byTitle(tasks, "무한").get("aiPriorityScore").asDouble()).isEqualTo(0.5);
        assertThat(byTitle(tasks, "음의무한").get("aiPriorityScore").asDouble()).isEqualTo(0.5);
    }

    // ---------- 한 번만 확정 ----------

    @Test
    void 두번째_확정은_409이고_아무것도_더_만들지_않는다() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);
        List<Map<String, Object>> items = List.of(
                item("i1", "BOTH", task("공지 초안 쓰기"), idea("모임 열기")),
                item("i2", "IDEA", null, idea("보드게임 모임")));
        confirm(USER_A, dumpId, items).andExpect(status().isCreated());

        MvcResult second = confirm(USER_A, dumpId, items)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUMP_ALREADY_CONFIRMED"))
                .andExpect(jsonPath("$.error").value("이미 만든 정리예요."))
                .andReturn();
        assertKoreanError(second);

        assertThat(count("tasks")).isEqualTo(1);
        assertThat(count("ideas")).isEqualTo(2);
        assertThat(count("activity_logs")).isEqualTo(4);
        assertThat(stage(dumpId)).isEqualTo("CONFIRMED");
    }

    @Test
    void 동시_두_확정은_하나만_201() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);
        List<Map<String, Object>> items = List.of(
                item("i1", "BOTH", task("공지 초안 쓰기"), idea("모임 열기")),
                item("i2", "TASK", task("보고서 내기"), null));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Integer> statuses = new ArrayList<>();
        List<String> codes = new ArrayList<>();
        // 덤프 행을 잠가 두 요청이 모두 조건부 UPDATE에서 기다리게 한 뒤 한꺼번에 놓는다
        try (Connection lock = dataSource.getConnection()) {
            lock.setAutoCommit(false);
            try (PreparedStatement select = lock.prepareStatement(
                    "SELECT 1 FROM brain_dumps WHERE dump_id = ? FOR UPDATE")) {
                select.setObject(1, dumpId);
                select.executeQuery().close();
            }
            List<Future<MvcResult>> requests = List.of(
                    pool.submit(() -> confirm(USER_A, dumpId, items).andReturn()),
                    pool.submit(() -> confirm(USER_A, dumpId, items).andReturn()));
            awaitLockWaiters(2);
            lock.commit();
            for (Future<MvcResult> request : requests) {
                MvcResult result = request.get(10, TimeUnit.SECONDS);
                statuses.add(result.getResponse().getStatus());
                if (result.getResponse().getStatus() == 409) codes.add(json(result).get("code").asString());
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        // 진 요청이 읽어 둔 덤프는 아직 EXTRACTED라 DB에서 다시 읽어야 "이미 만든 정리"로 답한다
        assertThat(codes).containsExactly("DUMP_ALREADY_CONFIRMED");
        assertThat(count("tasks")).isEqualTo(2);
        assertThat(count("ideas")).isEqualTo(1);
        assertThat(activities("IDEA_CONVERTED")).isEqualTo(1);
        assertThat(stage(dumpId)).isEqualTo("CONFIRMED");
    }

    private void awaitLockWaiters(int expected) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer waiting = jdbcTemplate.queryForObject("""
                    SELECT count(*) FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock'""", Integer.class);
            if (waiting != null && waiting >= expected) return;
            Thread.sleep(20);
        }
        throw new AssertionError("두 확정 요청이 덤프 행 잠금을 기다리지 않았다");
    }

    @Test
    void 뽑기_전_확정은_409_DUMP_NOT_READY() throws Exception {
        UUID dumpId = createDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(item("i1", "TASK", task("보고서 내기"), null)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUMP_NOT_READY"))
                .andExpect(jsonPath("$.error").value("아직 정리가 끝나지 않았어요."))
                .andReturn();
        assertKoreanError(result);
        assertThat(stage(dumpId)).isEqualTo("CLASSIFIED");
        assertThat(count("tasks")).isZero();
    }

    // ---------- 항목 검증 ----------

    @Test
    void 과거_마감_항목이_있으면_400_itemKey와_전부_되돌림() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_A, dumpId, List.of(
                        item("i1", "TASK", task("보고서 내기"), null),
                        item("i2", "IDEA", null, idea("보드게임 모임")),
                        item("i3", "TASK", task("어제 할 일", null, LocalDateTime.now().minusHours(1), 30, 0.5, "WORK"),
                                null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DUMP_ITEM_INVALID"))
                .andExpect(jsonPath("$.error").value(PAST_DEADLINE_MESSAGE))
                .andExpect(jsonPath("$.itemKey").value("i3"))
                .andExpect(jsonPath("$.field").value("task.deadline"))
                .andReturn();
        assertKoreanError(result);
        assertNothingCreated(dumpId);

        // 되돌린 덤프는 다시 확정할 수 있다
        confirm(USER_A, dumpId, List.of(item("i1", "TASK", task("보고서 내기"), null)))
                .andExpect(status().isCreated());
    }

    @Test
    void 둘다인데_idea_없으면_400_field_idea_title() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        assertItemInvalid(dumpId, List.of(
                item("i1", "TASK", task("보고서 내기"), null),
                item("i2", "BOTH", task("공지 초안 쓰기"), null)), "i2", "idea.title");
    }

    @Test
    void 할일_제목이_비면_400_field_task_title() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        assertItemInvalid(dumpId, List.of(item("i1", "TASK", task("   "), null)), "i1", "task.title");
        assertItemInvalid(dumpId, List.of(item("i2", "BOTH", null, idea("모임 열기"))), "i2", "task.title");
    }

    @Test
    void 키가_겹치면_400_field_key() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        assertItemInvalid(dumpId, List.of(
                item("i1", "TASK", task("보고서 내기"), null),
                item("i1", "IDEA", null, idea("보드게임 모임"))), "i1", "key");
    }

    @Test
    void 칸_한도는_검증_오류가_아니라_항목_오류다() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        assertItemInvalid(dumpId, List.of(item("i1", "TASK", task("가".repeat(201)), null)), "i1", "task.title");
        assertItemInvalid(dumpId, List.of(item("i1", "TASK",
                task("보고서", "가".repeat(1001), future, 30, 0.5, "WORK"), null)), "i1", "task.description");
        assertItemInvalid(dumpId, List.of(item("i1", "TASK",
                task("보고서", null, future, 0, 0.5, "WORK"), null)), "i1", "task.estimatedMinutes");
        assertItemInvalid(dumpId, List.of(item("i1", "TASK",
                task("보고서", null, future, 1441, 0.5, "WORK"), null)), "i1", "task.estimatedMinutes");
        assertItemInvalid(dumpId, List.of(item("i1", "IDEA", null,
                idea("가".repeat(201), null, "WORK", null))), "i1", "idea.title");
        assertItemInvalid(dumpId, List.of(item("i1", "IDEA", null,
                idea("모임", "가".repeat(5001), "WORK", null))), "i1", "idea.content");
        assertItemInvalid(dumpId, List.of(item("k".repeat(21), "IDEA", null, idea("모임"))),
                "k".repeat(21), "key");
        assertItemInvalid(dumpId, List.of(item("i1", null, null, idea("모임"))), "i1", "kind");

        confirm(USER_A, dumpId, List.of(
                        item("i1", "TASK", task("가".repeat(200), "가".repeat(1000), future, 1440, 0.5, "WORK"), null),
                        item("i2", "IDEA", null, idea("가".repeat(200), "가".repeat(5000), "WORK", null))))
                .andExpect(status().isCreated());
    }

    // ---------- 권한·없음 ----------

    @Test
    void 남의_덤프는_403() throws Exception {
        UUID dumpId = createExtractedDump(USER_A);

        MvcResult result = confirm(USER_B, dumpId, List.of(item("i1", "TASK", task("보고서 내기"), null)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.error").value("이 브레인덤프에 접근할 권한이 없습니다."))
                .andReturn();
        assertKoreanError(result);
        assertNothingCreated(dumpId);
    }

    @Test
    void 구경로_덤프는_404() throws Exception {
        BrainDump legacy = brainDumpRepository.save(BrainDump.of(userA, "구 경로 원문"));

        MvcResult result = confirm(USER_A, legacy.getDumpId(), List.of(item("i1", "TASK", task("보고서 내기"), null)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error").value("브레인덤프를 찾을 수 없습니다."))
                .andReturn();
        assertKoreanError(result);
        assertThat(count("tasks")).isZero();
    }
}
