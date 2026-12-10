package com.dumpit.service.dump;

import com.dumpit.dto.DumpConfirmV2Request.IdeaInput;
import com.dumpit.dto.DumpConfirmV2Request.Item;
import com.dumpit.dto.DumpConfirmV2Request.TaskInput;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;

/** 기대값은 웹·앱 테스트와 함께 읽는 dump-v2/dump-item-cases.json에서만 가져온다. */
class DumpParentPlanTest {

    private static final JsonNode CASES = load();

    private static JsonNode load() {
        try (InputStream in = DumpParentPlanTest.class.getResourceAsStream("/dump-v2/dump-item-cases.json")) {
            return new ObjectMapper().readTree(in);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static Stream<Arguments> parentCases() {
        return StreamSupport.stream(CASES.get("parentCases").spliterator(), false)
                .map(c -> Arguments.of(c.get("name").asString(), c));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("parentCases")
    void 공유_부모_경우(String name, JsonNode c) {
        assertPlan(selectedItems(c.get("items")), c.get("expected"));
    }

    @Test
    void 부모가_할일이면_뿌리() {
        assertCase("부모가_할일이면_뿌리");
    }

    @Test
    void 부모가_요청에_없으면_뿌리() {
        assertCase("부모가_요청에_없으면_뿌리");
    }

    @Test
    void 순환은_뿌리() {
        assertCase("순환은_뿌리");
    }

    @Test
    void 깊이4는_깊이2_조상_밑으로() {
        assertCase("깊이4는_깊이2_조상_밑으로");
    }

    @Test
    void 저장_순서는_부모_먼저() {
        assertCase("저장_순서는_부모_먼저");
    }

    @Test
    void 시안_항목은_머리글_아래_세_자식() {
        JsonNode mock = CASES.get("mock");
        List<Item> items = new ArrayList<>();
        for (JsonNode n : mock.get("items")) {
            DumpItemKind kind = DumpItemKind.valueOf(n.get("kind").asString());
            JsonNode idea = n.get("idea");
            items.add(new Item(n.get("key").asString(), kind, n.get("task").isNull() ? null : someTask(),
                    idea.isNull() ? null : new IdeaInput(idea.get("title").asString(), null, null,
                            textOrNull(idea.get("parentKey")))));
        }
        assertPlan(items, mock.get("expected"));
    }

    private static void assertCase(String name) {
        JsonNode c = StreamSupport.stream(CASES.get("parentCases").spliterator(), false)
                .filter(n -> n.get("name").asString().equals(name))
                .findFirst().orElseThrow(() -> new AssertionError("공유 자료에 경우가 없다: " + name));
        assertPlan(selectedItems(c.get("items")), c.get("expected"));
    }

    private static void assertPlan(List<Item> items, JsonNode expected) {
        DumpParentPlan.Plan plan = DumpParentPlan.resolve(items);

        List<String> saveOrder = new ArrayList<>();
        expected.get("saveOrder").forEach(n -> saveOrder.add(n.asString()));
        Map<String, String> parents = new HashMap<>();
        for (Map.Entry<String, JsonNode> e : expected.get("parentOf").properties()) {
            if (!e.getValue().isNull()) parents.put(e.getKey(), e.getValue().asString());
        }
        assertThat(plan.ideaSaveOrder()).containsExactlyElementsOf(saveOrder);
        assertThat(plan.parentOf()).isEqualTo(parents);
    }

    /** 확정 본문처럼 고른 항목만, 종류에 맞는 쪽만 싣는다. */
    private static List<Item> selectedItems(JsonNode caseItems) {
        List<Item> out = new ArrayList<>();
        for (JsonNode n : caseItems) {
            if (n.has("selected") && !n.get("selected").asBoolean()) continue;
            DumpItemKind kind = DumpItemKind.valueOf(n.get("kind").asString());
            out.add(new Item(n.get("key").asString(), kind,
                    kind == DumpItemKind.IDEA ? null : someTask(),
                    kind == DumpItemKind.TASK ? null
                            : new IdeaInput("아이디어", null, null, textOrNull(n.get("parentKey")))));
        }
        return out;
    }

    private static TaskInput someTask() {
        return new TaskInput("할 일", null, null, null, null, null);
    }

    private static String textOrNull(JsonNode n) {
        return n == null || n.isNull() ? null : n.asString();
    }
}
