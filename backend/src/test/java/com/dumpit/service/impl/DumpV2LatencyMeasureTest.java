package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.dump.SegmentLabel;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 1,500자 글 3개로 v2 두 단계(분류 → 할 일·아이디어 병렬)의 실제 지연을 운영 경로(OpenAiServiceImpl)로 잰다. 제한 시간 확정용 유료 호출이라
 * OPENAI_SMOKE_KEY와 DUMP_MEASURE=1이 모두 있을 때만 돈다. 결과는 build/dump-v2-measure.json.
 */
@EnabledIfEnvironmentVariable(named = "OPENAI_SMOKE_KEY", matches = ".+")
@EnabledIfEnvironmentVariable(named = "DUMP_MEASURE", matches = "1")
class DumpV2LatencyMeasureTest {

    private static final Path OUT = Path.of("build", "dump-v2-measure.json");
    private static final int RUNS = 2;

    private final ObjectMapper mapper = new ObjectMapper();
    // 운영 경로(OpenAiServiceImpl v2 메서드)와 확정 제한 시간을 그대로 쓴다
    private final OpenAiServiceImpl service = new OpenAiServiceImpl(
            System.getenv("OPENAI_SMOKE_KEY"),
            System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra"),
            "none",
            Duration.ofSeconds(20),
            Duration.ofSeconds(50),
            mapper);
    private final String model = System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra");

    private record Input(String id, int chars, List<String> segments) {
    }

    private record Call<T>(long latencyMs, T result, String error) {
    }

    private static <T> Call<T> timed(java.util.function.Supplier<T> supplier) {
        long start = System.nanoTime();
        try {
            return new Call<>(elapsedMs(start), supplier.get(), null);
        } catch (RuntimeException e) {
            return new Call<>(elapsedMs(start), null, e.getClass().getSimpleName());
        }
    }

    @Test
    void 천오백자_글_세_개의_두_단계_지연을_잰다() throws IOException {
        List<Input> inputs = readInputs();
        List<Map<String, Object>> rows = new ArrayList<>();
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int run = 1; run <= RUNS; run++) {
                for (Input input : inputs) {
                    rows.addAll(flow(input, run, pool));
                }
            }
        } finally {
            pool.shutdownNow();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("model", model);
        out.put("reasoningEffort", "none");
        out.put("rows", rows);
        Files.createDirectories(OUT.getParent());
        Files.writeString(OUT, mapper.writerWithDefaultPrettyPrinter().writeValueAsString(out));
        printTable(rows);

        assertThat(rows).hasSize(RUNS * inputs.size() * 3);
        assertThat(rows).allSatisfy(row -> assertThat(row.get("error")).as(row.toString()).isNull());
    }

    private List<Map<String, Object>> flow(Input input, int run, ExecutorService pool) {
        List<String> segments = input.segments();
        LocalDateTime now = LocalDateTime.now();

        Call<List<SegmentLabel>> classify = timed(() -> service.classifySegments(segments, null));
        List<SegmentLabel> labels = classify.result() == null ? List.of() : classify.result();
        Set<Integer> taskTargets = new TreeSet<>();
        Set<Integer> ideaTargets = new TreeSet<>();
        Map<String, Integer> labelCounts = new TreeMap<>();
        for (int n = 1; n <= segments.size(); n++) {
            SegmentLabel label = n <= labels.size() ? labels.get(n - 1) : SegmentLabel.IDEA;
            labelCounts.merge(label.name(), 1, Integer::sum);
            if (label == SegmentLabel.TASK || label == SegmentLabel.BOTH) taskTargets.add(n);
            if (label == SegmentLabel.IDEA || label == SegmentLabel.BOTH) ideaTargets.add(n);
        }

        long step2Start = System.nanoTime();
        CompletableFuture<Call<List<DumpTaskV2>>> tasks = taskTargets.isEmpty() ? null : CompletableFuture.supplyAsync(() ->
                timed(() -> service.extractDumpTasks(segments, taskTargets, now, ActiveHours.DEFAULT, null)), pool);
        CompletableFuture<Call<List<DumpIdeaNodeV2>>> ideas = ideaTargets.isEmpty() ? null : CompletableFuture.supplyAsync(() ->
                timed(() -> service.extractDumpIdeas(segments, ideaTargets, null)), pool);
        Call<List<DumpTaskV2>> taskCall = tasks == null ? null : tasks.join();
        Call<List<DumpIdeaNodeV2>> ideaCall = ideas == null ? null : ideas.join();
        long step2WallMs = elapsedMs(step2Start);

        List<Map<String, Object>> rows = new ArrayList<>();
        Map<String, Object> classifyRow = row(input, run, "classify", classify.latencyMs(), classify.error(), segments.size());
        classifyRow.put("labels", labelCounts);
        rows.add(classifyRow);
        if (taskCall != null) {
            Map<String, Object> taskRow = row(input, run, "tasks", taskCall.latencyMs(), taskCall.error(), taskTargets.size());
            taskRow.put("step2WallMs", step2WallMs);
            taskRow.put("taskCount", taskCall.result() == null ? null : taskCall.result().size());
            rows.add(taskRow);
        }
        if (ideaCall != null) {
            Map<String, Object> ideaRow = row(input, run, "ideas", ideaCall.latencyMs(), ideaCall.error(), ideaTargets.size());
            ideaRow.put("step2WallMs", step2WallMs);
            rows.add(ideaRow);
        }
        return rows;
    }

    private static Map<String, Object> row(Input input, int run, String step, long latencyMs, String error, int targetCount) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("input", input.id());
        row.put("chars", input.chars());
        row.put("segments", input.segments().size());
        row.put("run", run);
        row.put("step", step);
        row.put("targets", targetCount);
        row.put("latencyMs", latencyMs);
        row.put("error", error);
        return row;
    }

    private List<Input> readInputs() throws IOException {
        try (InputStream in = getClass().getResourceAsStream("/dump-v2/measure-inputs.json")) {
            assertThat(in).isNotNull();
            List<Input> inputs = new ArrayList<>();
            for (JsonNode node : mapper.readTree(in)) {
                List<String> segments = new ArrayList<>();
                node.get("segments").forEach(s -> segments.add(s.asString()));
                inputs.add(new Input(node.get("id").asString(), node.get("chars").asInt(), segments));
            }
            return inputs;
        }
    }

    private static void printTable(List<Map<String, Object>> rows) {
        System.out.println("input run segs | classify | tasks | ideas | step2 wall");
        Map<String, Map<String, Object>> byRun = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            String key = row.get("input") + " " + row.get("run") + " " + row.get("segments");
            byRun.computeIfAbsent(key, k -> new LinkedHashMap<>()).put((String) row.get("step"), row.get("latencyMs"));
            if (row.containsKey("step2WallMs")) byRun.get(key).put("wall", row.get("step2WallMs"));
        }
        byRun.forEach((key, v) -> System.out.printf("%s | %s | %s | %s | %s%n",
                key, seconds(v.get("classify")), seconds(v.get("tasks")), seconds(v.get("ideas")), seconds(v.get("wall"))));
    }

    private static String seconds(Object ms) {
        return ms == null ? "-" : String.format("%.1fs", ((Number) ms).longValue() / 1000.0);
    }

    private static long elapsedMs(long startNanos) {
        return (System.nanoTime() - startNanos) / 1_000_000;
    }
}
