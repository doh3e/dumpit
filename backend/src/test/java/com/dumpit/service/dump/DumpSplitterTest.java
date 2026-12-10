package com.dumpit.service.dump;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DumpSplitterTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private static JsonNode load(String name) throws IOException {
        try (InputStream in = DumpSplitterTest.class.getResourceAsStream("/dump-v2/" + name)) {
            return MAPPER.readTree(in);
        }
    }

    private static List<String> texts(String text) {
        return DumpSplitter.split(text).stream().map(s -> s.textOf(text)).toList();
    }

    private static List<String> strings(JsonNode array) {
        List<String> out = new ArrayList<>();
        array.forEach(n -> out.add(n.asString()));
        return out;
    }

    @Test
    void 함정_문장_20개는_실험_v2와_같다() throws IOException {
        JsonNode traps = load("splitter-traps.json");
        assertThat(traps.size()).isEqualTo(20);
        for (JsonNode t : traps) {
            String text = t.get("text").asString();
            assertThat(texts(text)).as(text).isEqualTo(strings(t.get("segments")));
        }
    }

    @Test
    void 평가_글_12개는_eval_gt_v2_문장과_같다() throws IOException {
        JsonNode evals = load("eval-dumps.json");
        assertThat(evals.size()).isEqualTo(12);
        int total = 0;
        for (JsonNode d : evals) {
            String text = d.get("text").asString();
            List<String> expected = strings(d.get("segments"));
            assertThat(texts(text)).as(d.get("id").asString()).isEqualTo(expected);
            total += expected.size();
        }
        assertThat(total).isEqualTo(58);
    }

    @Test
    void 측정_입력_3개는_실험_v2와_같다() throws IOException {
        JsonNode inputs = load("measure-inputs.json");
        assertThat(inputs.size()).isEqualTo(3);
        for (JsonNode d : inputs) {
            String text = d.get("text").asString();
            assertThat(texts(text)).as(d.get("id").asString()).isEqualTo(strings(d.get("segments")));
        }
    }

    @Test
    void 공유_자료의_시안_글은_같은_문장으로_나뉜다() throws IOException {
        JsonNode mock = load("dump-item-cases.json").get("mock");
        List<DumpSegment> segs = DumpSplitter.split(mock.get("text").asString());
        JsonNode expected = mock.get("segments");
        assertThat(segs).hasSize(expected.size());
        for (int i = 0; i < segs.size(); i++) {
            JsonNode e = expected.get(i);
            assertThat(segs.get(i)).as("문장 %d", i + 1).isEqualTo(new DumpSegment(
                    e.get("n").asInt(), e.get("start").asInt(), e.get("end").asInt(), e.get("heading").asBoolean()));
        }
    }

    @Test
    void 위치는_UTF16_부분문자열이다() {
        String text = "오늘 🍎 사기. 내일 운동";
        List<DumpSegment> segs = DumpSplitter.split(text);
        assertThat(segs).hasSize(2);
        assertThat(segs.get(0).textOf(text)).isEqualTo("오늘 🍎 사기.");
        assertThat(segs.get(1).start()).isEqualTo(10);
        assertThat(segs.get(1).textOf(text)).isEqualTo("내일 운동");
        assertThat(segs.get(1).n()).isEqualTo(2);
    }

    @Test
    void CRLF_줄끝은_문장에_들어가지_않는다() {
        String text = "<할 일>\r\n- 우유 사기\r\n";
        List<DumpSegment> segs = DumpSplitter.split(text);
        assertThat(texts(text)).containsExactly("<할 일>", "- 우유 사기");
        assertThat(segs.get(0).heading()).isTrue();
        assertThat(segs.get(1).heading()).isFalse();
    }

    @Test
    void 머리글_판정() {
        assertThat(DumpSplitter.isHeadingLine("<여행 앱>")).isTrue();
        assertThat(DumpSplitter.isHeadingLine("[메모]")).isTrue();
        assertThat(DumpSplitter.isHeadingLine("# 제목")).isTrue();
        assertThat(DumpSplitter.isHeadingLine("오늘 할 일:")).isTrue();
        assertThat(DumpSplitter.isHeadingLine("우유 사기")).isFalse();
    }

    @Test
    void 숫자_뒤_점은_자르지_않는다() {
        assertThat(texts("1. 홈 화면 위젯 2. 다크모드 지원")).containsExactly("1. 홈 화면 위젯 2. 다크모드 지원");
    }

    @Test
    void 잡담_자모는_앞_문장에_붙는다() {
        assertThat(texts("보고서 다 했다 ㅋㅋ 이제 발표 준비")).containsExactly("보고서 다 했다 ㅋㅋ", "이제 발표 준비");
    }

    @Test
    void 상한_100개를_넘으면_가장_짧은_이웃부터_합친다() {
        String text = "가다. ".repeat(101).strip();
        List<DumpSegment> segs = DumpSplitter.split(text);
        assertThat(segs).hasSize(100);
        assertThat(segs.get(0).textOf(text)).isEqualTo("가다. 가다.");
        assertThat(segs.get(99).textOf(text)).isEqualTo("가다.");
        assertThat(segs.get(99).n()).isEqualTo(100);
    }

    @Test
    void 상한_합치기는_마지막_문장에_몰지_않는다() {
        String text = "가다. ".repeat(120).strip();
        List<DumpSegment> segs = DumpSplitter.split(text);
        assertThat(segs).hasSize(100);
        assertThat(segs.get(99).textOf(text).length()).isLessThanOrEqualTo(12);
    }

    @Test
    void 빈_글은_빈_목록() {
        assertThat(DumpSplitter.split("")).isEmpty();
    }
}
