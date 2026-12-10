package com.dumpit.service.dump;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DumpTaskCapTest {

    private static DumpItem task(int n) {
        return new DumpItem("i" + n, DumpItemKind.TASK, List.of(n),
                new DumpItem.TaskPart("할 일 " + n, null, null, null, null, null), null);
    }

    private static DumpItem both(int n) {
        return new DumpItem("i" + n, DumpItemKind.BOTH, List.of(n),
                new DumpItem.TaskPart("할 일 " + n, null, null, null, null, null),
                new DumpItem.IdeaPart("아이디어 " + n, "내용", "HOBBY", null));
    }

    private static DumpItem idea(int n) {
        return new DumpItem("i" + n, DumpItemKind.IDEA, List.of(n), null,
                new DumpItem.IdeaPart("아이디어 " + n, null, null, null));
    }

    private static List<DumpItem> tasks(int count) {
        List<DumpItem> items = new ArrayList<>();
        for (int n = 1; n <= count; n++) items.add(task(n));
        return items;
    }

    @Test
    void _20개면_그대로_false() {
        List<DumpItem> items = tasks(20);

        DumpTaskCap.Capped capped = DumpTaskCap.cap(items, DumpTaskCap.MAX_TASKS);

        assertThat(capped.items()).isEqualTo(items);
        assertThat(capped.truncated()).isFalse();
    }

    @Test
    void TASK_25개면_20개_true() {
        DumpTaskCap.Capped capped = DumpTaskCap.cap(tasks(25), DumpTaskCap.MAX_TASKS);

        assertThat(capped.items()).hasSize(20);
        assertThat(capped.items()).allMatch(item -> item.kind() == DumpItemKind.TASK);
        assertThat(capped.truncated()).isTrue();
    }

    @Test
    void _21번째_BOTH는_IDEA로() {
        List<DumpItem> items = tasks(20);
        items.add(both(21));

        DumpTaskCap.Capped capped = DumpTaskCap.cap(items, DumpTaskCap.MAX_TASKS);

        assertThat(capped.items()).hasSize(21);
        DumpItem demoted = capped.items().get(20);
        assertThat(demoted.key()).isEqualTo("i21");
        assertThat(demoted.kind()).isEqualTo(DumpItemKind.IDEA);
        assertThat(demoted.task()).isNull();
        assertThat(demoted.idea().title()).isEqualTo("아이디어 21");
        assertThat(demoted.sourceSegments()).containsExactly(21);
        assertThat(capped.truncated()).isTrue();
    }

    @Test
    void 아이디어는_세지_않는다() {
        List<DumpItem> items = new ArrayList<>();
        for (int n = 1; n <= 30; n++) items.add(idea(n));
        for (int n = 31; n <= 50; n++) items.add(task(n));

        DumpTaskCap.Capped capped = DumpTaskCap.cap(items, DumpTaskCap.MAX_TASKS);

        assertThat(capped.items()).isEqualTo(items);
        assertThat(capped.truncated()).isFalse();
    }

    @Test
    void 키와_순서_유지() {
        List<DumpItem> items = new ArrayList<>();
        for (int n = 1; n <= 24; n++) items.add(n % 3 == 0 ? both(n) : task(n));
        items.add(idea(25));

        DumpTaskCap.Capped capped = DumpTaskCap.cap(items, 20);

        // 22·23번은 빠진 TASK, 21·24번은 IDEA로 내려간 BOTH, 나머지 키는 그대로
        assertThat(capped.items()).extracting(DumpItem::key).containsExactlyElementsOf(
                items.stream().map(DumpItem::key).filter(k -> !k.equals("i22") && !k.equals("i23")).toList());
        assertThat(capped.items().subList(0, 20)).isEqualTo(items.subList(0, 20));
        assertThat(capped.items().stream().filter(i -> i.task() != null)).hasSize(20);
        assertThat(capped.truncated()).isTrue();
    }
}
