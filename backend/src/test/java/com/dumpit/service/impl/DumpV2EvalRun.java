package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.dump.DumpItem;
import com.dumpit.service.dump.DumpPairing;
import com.dumpit.service.dump.DumpSplitter;
import com.dumpit.service.dump.SegmentLabel;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 평가 글 12개를 운영 경로(분할기 → 분류 → 두 뽑기 → 짝짓기)로 한 번씩 돌려 build/dump-v2-eval.json에 쓴다.
 * 유료 호출이라 OPENAI_SMOKE_KEY와 DUMP_EVAL=1이 모두 있을 때만 돈다. 채점은 eval_report_v4.py가 한다.
 *
 * 정답 마감은 2026-12-10(목) 09:00 기준이다. 실제 시계는 지난 마감을 버리므로, 프롬프트의 "지금"은
 * 내일 이후 첫 목요일 09:00으로 옮겨 같은 요일 관계를 유지하고, 그 날짜 차이를 evalNow로 JSON에 남긴다.
 */
@EnabledIfEnvironmentVariable(named = "OPENAI_SMOKE_KEY", matches = ".+")
@EnabledIfEnvironmentVariable(named = "DUMP_EVAL", matches = "1")
class DumpV2EvalRun {

    private static final Path OUT = Path.of("build", "dump-v2-eval.json");

    private final ObjectMapper mapper = new ObjectMapper();
    private final String model = System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra");
    private final OpenAiServiceImpl service = new OpenAiServiceImpl(
            System.getenv("OPENAI_SMOKE_KEY"), model, "none",
            Duration.ofSeconds(20), Duration.ofSeconds(50), mapper);

    private record Timed<T>(long ms, T value, String error) {
    }

    private static <T> Timed<T> timed(java.util.function.Supplier<T> supplier) {
        long start = System.nanoTime();
        try {
            T value = supplier.get();
            return new Timed<>((System.nanoTime() - start) / 1_000_000, value, null);
        } catch (RuntimeException e) {
            return new Timed<>((System.nanoTime() - start) / 1_000_000, null, e.getClass().getSimpleName());
        }
    }

    @Test
    void 평가_글_열두_개를_운영_경로로_한_번씩_돈다() throws IOException {
        LocalDate day = LocalDate.now().plusDays(1);
        while (day.getDayOfWeek() != DayOfWeek.THURSDAY) day = day.plusDays(1);
        LocalDateTime evalNow = day.atTime(9, 0);

        List<Map<String, Object>> dumps = new ArrayList<>();
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try (InputStream in = getClass().getResourceAsStream("/dump-v2/eval-dumps.json")) {
            assertThat(in).isNotNull();
            for (JsonNode node : mapper.readTree(in)) {
                dumps.add(run(node.get("id").asString(), node.get("text").asString(), evalNow, pool));
            }
        } finally {
            pool.shutdownNow();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("model", model);
        out.put("evalNow", evalNow.toString());
        out.put("dumps", dumps);
        Files.createDirectories(OUT.getParent());
        Files.writeString(OUT, mapper.writerWithDefaultPrettyPrinter().writeValueAsString(out));

        assertThat(dumps).hasSize(12);
        assertThat(dumps).allSatisfy(d -> assertThat(d.get("error")).as(String.valueOf(d.get("id"))).isNull());
    }

    private Map<String, Object> run(String id, String text, LocalDateTime evalNow, ExecutorService pool) {
        List<String> segments = DumpSplitter.split(text).stream().map(s -> s.textOf(text)).toList();
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", id);
        row.put("segmentCount", segments.size());

        Timed<List<SegmentLabel>> classify = timed(() -> service.classifySegments(segments, null));
        row.put("classifyMs", classify.ms());
        if (classify.error() != null) {
            row.put("error", "classify:" + classify.error());
            return row;
        }
        List<SegmentLabel> labels = classify.value();
        row.put("labels", labels.stream().map(Enum::name).toList());

        Set<Integer> taskTargets = new TreeSet<>();
        Set<Integer> ideaTargets = new TreeSet<>();
        for (int n = 1; n <= labels.size(); n++) {
            SegmentLabel label = labels.get(n - 1);
            if (label == SegmentLabel.TASK || label == SegmentLabel.BOTH) taskTargets.add(n);
            if (label == SegmentLabel.IDEA || label == SegmentLabel.BOTH) ideaTargets.add(n);
        }
        long step2 = System.nanoTime();
        CompletableFuture<Timed<List<DumpTaskV2>>> tasks = taskTargets.isEmpty() ? null : CompletableFuture.supplyAsync(
                () -> timed(() -> service.extractDumpTasks(segments, taskTargets, evalNow, ActiveHours.DEFAULT, null)), pool);
        CompletableFuture<Timed<List<DumpIdeaNodeV2>>> ideas = ideaTargets.isEmpty() ? null : CompletableFuture.supplyAsync(
                () -> timed(() -> service.extractDumpIdeas(segments, ideaTargets, null)), pool);
        Timed<List<DumpTaskV2>> taskResult = tasks == null ? null : tasks.join();
        Timed<List<DumpIdeaNodeV2>> ideaResult = ideas == null ? null : ideas.join();
        row.put("step2WallMs", (System.nanoTime() - step2) / 1_000_000);
        if (taskResult != null) row.put("tasksMs", taskResult.ms());
        if (ideaResult != null) row.put("ideasMs", ideaResult.ms());
        if (taskResult != null && taskResult.error() != null) row.put("error", "tasks:" + taskResult.error());
        if (ideaResult != null && ideaResult.error() != null) row.put("error", "ideas:" + ideaResult.error());
        if (row.containsKey("error")) return row;

        List<DumpItem> items = DumpPairing.pair(labels,
                taskResult == null ? List.of() : taskResult.value(),
                ideaResult == null ? List.of() : ideaResult.value());
        List<Map<String, Object>> itemRows = new ArrayList<>();
        for (DumpItem item : items) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("key", item.key());
            r.put("kind", item.kind().name());
            r.put("sources", item.sourceSegments());
            if (item.task() != null) {
                r.put("taskTitle", item.task().title());
                r.put("deadline", item.task().deadline());
            }
            if (item.idea() != null) {
                r.put("ideaTitle", item.idea().title());
                r.put("parentKey", item.idea().parentKey());
            }
            itemRows.add(r);
        }
        row.put("items", itemRows);
        return row;
    }
}
