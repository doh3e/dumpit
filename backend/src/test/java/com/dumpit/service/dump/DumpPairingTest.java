package com.dumpit.service.dump;

import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static com.dumpit.service.dump.SegmentLabel.BOTH;
import static com.dumpit.service.dump.SegmentLabel.IDEA;
import static com.dumpit.service.dump.SegmentLabel.NOISE;
import static com.dumpit.service.dump.SegmentLabel.TASK;
import static org.assertj.core.api.Assertions.assertThat;

class DumpPairingTest {

    private static DumpTaskV2 task(String title, Integer... src) {
        return new DumpTaskV2(title, "", null, 30, 0.5, "WORK", List.of(src));
    }

    private static DumpIdeaNodeV2 idea(String title, List<DumpIdeaNodeV2> children, Integer... src) {
        return new DumpIdeaNodeV2(title, "", "WORK", List.of(src), children);
    }

    private static DumpIdeaNodeV2 leaf(String title, Integer... src) {
        return idea(title, List.of(), src);
    }

    @Test
    void 한_문장_둘다는_할일과_아이디어_한_쌍() {
        List<SegmentLabel> labels = List.of(NOISE, NOISE, NOISE, NOISE, NOISE, NOISE, NOISE, BOTH);
        List<DumpItem> items = DumpPairing.pair(labels,
                List.of(task("모임 공지 초안 쓰기", 8)), List.of(leaf("동아리 보드게임 모임", 8)));

        assertThat(items).hasSize(1);
        DumpItem item = items.get(0);
        assertThat(item.kind()).isEqualTo(DumpItemKind.BOTH);
        assertThat(item.task().title()).isEqualTo("모임 공지 초안 쓰기");
        assertThat(item.idea().title()).isEqualTo("동아리 보드게임 모임");
        assertThat(item.sourceSegments()).containsExactly(8);
        assertThat(item.key()).isEqualTo("i1");
    }

    @Test
    void 한_문장에서_짝은_하나만() {
        List<DumpItem> items = DumpPairing.pair(List.of(NOISE, NOISE, BOTH),
                List.of(task("할 일 A", 3), task("할 일 B", 3)),
                List.of(leaf("아이디어 A", 3), leaf("아이디어 B", 3)));

        assertThat(items).extracting(DumpItem::kind)
                .containsExactly(DumpItemKind.BOTH, DumpItemKind.TASK, DumpItemKind.IDEA);
        assertThat(items.get(0).task().title()).isEqualTo("할 일 A");
        assertThat(items.get(0).idea().title()).isEqualTo("아이디어 A");
        assertThat(items.get(1).task().title()).isEqualTo("할 일 B");
        assertThat(items.get(2).idea().title()).isEqualTo("아이디어 B");
        assertThat(items).extracting(DumpItem::key).containsExactly("i1", "i2", "i3");
    }

    @Test
    void 첫_근거가_같으면_할일이_아이디어보다_앞() {
        List<DumpItem> items = DumpPairing.pair(List.of(IDEA, TASK, IDEA),
                List.of(task("할 일", 2, 3)),
                List.of(leaf("먼저 나온 아이디어", 1), leaf("같은 근거 아이디어", 2)));

        assertThat(items).extracting(DumpItem::kind)
                .containsExactly(DumpItemKind.IDEA, DumpItemKind.TASK, DumpItemKind.IDEA);
        assertThat(items.get(1).task().title()).isEqualTo("할 일");
        assertThat(items.get(2).idea().title()).isEqualTo("같은 근거 아이디어");
    }

    @Test
    void 라벨이_null이면_짝없이_정렬만_한다() {
        List<DumpItem> items = DumpPairing.pair(null, List.of(task("할 일", 1)), List.of(leaf("아이디어", 1)));

        assertThat(items).extracting(DumpItem::kind).containsExactly(DumpItemKind.TASK, DumpItemKind.IDEA);
    }

    @Test
    void 자식_있는_아이디어는_짝이_안_된다() {
        DumpIdeaNodeV2 head = idea("머리글", List.of(leaf("자식", 2)), 1);
        List<DumpItem> items = DumpPairing.pair(List.of(BOTH, IDEA),
                List.of(task("할 일", 1)), List.of(head));

        assertThat(items).extracting(DumpItem::kind).containsExactly(DumpItemKind.TASK, DumpItemKind.IDEA, DumpItemKind.IDEA);
    }

    @Test
    void 한쪽만_나오면_그_종류로_둔다() {
        List<DumpItem> onlyTask = DumpPairing.pair(List.of(BOTH), List.of(task("할 일", 1)), List.of());
        assertThat(onlyTask).extracting(DumpItem::kind).containsExactly(DumpItemKind.TASK);
        assertThat(onlyTask.get(0).idea()).isNull();

        List<DumpItem> onlyIdea = DumpPairing.pair(List.of(BOTH), List.of(), List.of(leaf("아이디어", 1)));
        assertThat(onlyIdea).extracting(DumpItem::kind).containsExactly(DumpItemKind.IDEA);
        assertThat(onlyIdea.get(0).task()).isNull();
    }

    @Test
    void 둘다가_아닌_문장은_짝짓지_않는다() {
        List<DumpItem> items = DumpPairing.pair(List.of(TASK), List.of(task("할 일", 1)), List.of(leaf("아이디어", 1)));
        assertThat(items).extracting(DumpItem::kind).containsExactly(DumpItemKind.TASK, DumpItemKind.IDEA);
    }

    private static List<SegmentLabel> mockLabels() {
        return List.of(TASK, NOISE, TASK, IDEA, IDEA, IDEA, IDEA, BOTH, NOISE, TASK, TASK, NOISE, IDEA, TASK);
    }

    private static List<DumpItem> mockItems() {
        List<DumpTaskV2> tasks = List.of(
                task("회의 안건 정리하기", 1, 14),
                task("엄마 생신 선물 사기", 3),
                task("모임 공지 초안 쓰기", 8),
                task("도서관 책 반납", 10),
                task("세탁소에서 코트 찾기", 11));
        List<DumpIdeaNodeV2> ideas = List.of(
                idea("여행 앱 아이디어", List.of(
                        leaf("동선을 지도에 자동으로 그리기", 5),
                        leaf("친구와 경비 나눠 내기", 6),
                        leaf("비 오는 날 대체 코스 추천", 7)), 4),
                leaf("동아리 보드게임 모임", 8),
                leaf("개발 일지 블로그 연재", 13));
        return DumpPairing.pair(mockLabels(), tasks, ideas);
    }

    @Test
    void 첫_근거_순서와_키() {
        List<DumpItem> items = mockItems();

        assertThat(items).hasSize(10);
        assertThat(items).extracting(DumpItem::key)
                .containsExactly("i1", "i2", "i3", "i4", "i5", "i6", "i7", "i8", "i9", "i10");
        assertThat(items).extracting(DumpItem::kind).containsExactly(
                DumpItemKind.TASK, DumpItemKind.TASK, DumpItemKind.IDEA, DumpItemKind.IDEA, DumpItemKind.IDEA,
                DumpItemKind.IDEA, DumpItemKind.BOTH, DumpItemKind.TASK, DumpItemKind.TASK, DumpItemKind.IDEA);
        assertThat(items.get(0).sourceSegments()).containsExactly(1, 14);
        assertThat(items.get(0).task().title()).isEqualTo("회의 안건 정리하기");
        assertThat(items.get(6).sourceSegments()).containsExactly(8);
        assertThat(items.get(9).idea().title()).isEqualTo("개발 일지 블로그 연재");
    }

    @Test
    void 부모키는_정렬_뒤_키를_가리킨다() {
        List<DumpItem> items = mockItems();

        assertThat(items.get(2).idea().parentKey()).isNull();
        assertThat(items.get(3).idea().parentKey()).isEqualTo("i3");
        assertThat(items.get(4).idea().parentKey()).isEqualTo("i3");
        assertThat(items.get(5).idea().parentKey()).isEqualTo("i3");
        assertThat(items.get(9).idea().parentKey()).isNull();
    }

    @Test
    void 부모가_더_늦은_근거여도_키는_정렬_뒤_위치() {
        DumpIdeaNodeV2 parent = idea("부모", List.of(leaf("자식", 1)), 5);
        List<DumpItem> items = DumpPairing.pair(List.of(IDEA, NOISE, NOISE, NOISE, IDEA), List.of(), List.of(parent));

        assertThat(items).extracting(i -> i.idea().title()).containsExactly("자식", "부모");
        assertThat(items.get(0).idea().parentKey()).isEqualTo("i2");
    }

    @Test
    void 공유_자료의_시안_항목은_짝짓기_결과와_같다() throws IOException {
        ObjectMapper mapper = new ObjectMapper();
        JsonNode mock;
        try (InputStream in = DumpPairingTest.class.getResourceAsStream("/dump-v2/dump-item-cases.json")) {
            mock = mapper.readTree(in).get("mock");
        }
        List<SegmentLabel> labels = new ArrayList<>();
        mock.get("segments").forEach(s -> labels.add(SegmentLabel.valueOf(s.get("label").asString())));
        List<DumpTaskV2> tasks = Arrays.asList(mapper.treeToValue(mock.get("model").get("tasks"), DumpTaskV2[].class));
        List<DumpIdeaNodeV2> ideas =
                Arrays.asList(mapper.treeToValue(mock.get("model").get("ideas"), DumpIdeaNodeV2[].class));

        assertThat(DumpPairing.pair(labels, tasks, ideas))
                .containsExactly(mapper.treeToValue(mock.get("items"), DumpItem[].class));
        assertThat(labels).isEqualTo(mockLabels());
    }

    @Test
    void 빈_근거는_맨_뒤() {
        List<DumpItem> items = DumpPairing.pair(List.of(TASK, TASK),
                List.of(task("근거 없음"), task("둘째", 2), task("첫째", 1)), List.of(leaf("근거 없는 아이디어")));

        assertThat(items).extracting(i -> i.kind() == DumpItemKind.TASK ? i.task().title() : i.idea().title())
                .containsExactly("첫째", "둘째", "근거 없음", "근거 없는 아이디어");
        assertThat(items.get(2).sourceSegments()).isEmpty();
    }
}
