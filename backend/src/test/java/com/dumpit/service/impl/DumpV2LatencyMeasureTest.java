package com.dumpit.service.impl;

import com.dumpit.common.ActiveHours;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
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
 * 1,500자 글 3개로 v2 두 단계(분류 → 할 일·아이디어 병렬)의 실제 지연을 잰다. 제한 시간 확정용 유료 호출이라
 * OPENAI_SMOKE_KEY와 DUMP_MEASURE=1이 모두 있을 때만 돈다. 결과는 build/dump-v2-measure.json.
 */
@EnabledIfEnvironmentVariable(named = "OPENAI_SMOKE_KEY", matches = ".+")
@EnabledIfEnvironmentVariable(named = "DUMP_MEASURE", matches = "1")
class DumpV2LatencyMeasureTest {

    private static final Path OUT = Path.of("build", "dump-v2-measure.json");
    private static final int RUNS = 2;
    private static final DateTimeFormatter NOW_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private static final Map<String, Object> JSON_OBJECT = Map.of("type", "json_object");

    private final ObjectMapper mapper = new ObjectMapper();
    private final String model = System.getenv().getOrDefault("OPENAI_SMOKE_MODEL", "gpt-6.1-terra");
    private final RestClient client = RestClient.builder()
            .baseUrl("https://api.openai.com/v1")
            .requestFactory(ClientHttpRequestFactoryBuilder.detect()
                    .build(HttpClientSettings.defaults()
                            .withConnectTimeout(Duration.ofSeconds(5))
                            .withReadTimeout(Duration.ofSeconds(120))))
            .defaultHeader("Authorization", "Bearer " + System.getenv("OPENAI_SMOKE_KEY"))
            .build();

    private record Input(String id, int chars, List<String> segments) {
    }

    private record Call(long latencyMs, Integer httpStatus, String finishReason, String content, String error) {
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
        String nowStr = LocalDateTime.now().format(NOW_FORMAT);

        Call classify = call(DumpPrompts.classifyPrompt(segments, null), DumpPrompts.classifyResponseFormat());
        Map<Integer, String> labels = parseLabels(classify.content(), segments.size());
        Set<Integer> taskTargets = new TreeSet<>();
        Set<Integer> ideaTargets = new TreeSet<>();
        Map<String, Integer> labelCounts = new TreeMap<>();
        for (int n = 1; n <= segments.size(); n++) {
            String label = labels.getOrDefault(n, "IDEA");
            labelCounts.merge(label, 1, Integer::sum);
            if (label.equals("TASK") || label.equals("BOTH")) taskTargets.add(n);
            if (label.equals("IDEA") || label.equals("BOTH")) ideaTargets.add(n);
        }

        long step2Start = System.nanoTime();
        CompletableFuture<Call> tasks = taskTargets.isEmpty() ? null : CompletableFuture.supplyAsync(() -> call(
                DumpPrompts.extractTasksPrompt(segments, taskTargets, nowStr, ActiveHours.DEFAULT, null), JSON_OBJECT), pool);
        CompletableFuture<Call> ideas = ideaTargets.isEmpty() ? null : CompletableFuture.supplyAsync(() -> call(
                DumpPrompts.extractIdeasPromptV2(segments, ideaTargets, null), JSON_OBJECT), pool);
        Call taskCall = tasks == null ? null : tasks.join();
        Call ideaCall = ideas == null ? null : ideas.join();
        long step2WallMs = elapsedMs(step2Start);

        List<Map<String, Object>> rows = new ArrayList<>();
        Map<String, Object> classifyRow = row(input, run, "classify", classify, segments.size());
        classifyRow.put("labels", labelCounts);
        if (classify.error() == null && labels.isEmpty()) classifyRow.put("error", "unparseable content");
        rows.add(classifyRow);
        if (taskCall != null) {
            Map<String, Object> taskRow = row(input, run, "tasks", taskCall, taskTargets.size());
            taskRow.put("step2WallMs", step2WallMs);
            taskRow.put("rawTaskCount", rawTaskCount(taskCall.content()));
            rows.add(taskRow);
        }
        if (ideaCall != null) {
            Map<String, Object> ideaRow = row(input, run, "ideas", ideaCall, ideaTargets.size());
            ideaRow.put("step2WallMs", step2WallMs);
            rows.add(ideaRow);
        }
        return rows;
    }

    private Call call(String userPrompt, Map<String, Object> responseFormat) {
        Map<String, Object> body = OpenAiServiceImpl.chatRequestBody(
                model, "none", DumpPrompts.V2_DATA_BOUNDARY_RULE, userPrompt, responseFormat);
        long start = System.nanoTime();
        try {
            ResponseEntity<String> response = client.post()
                    .uri("/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .toEntity(String.class);
            long latencyMs = elapsedMs(start);
            JsonNode choice = mapper.readTree(response.getBody()).path("choices").path(0);
            JsonNode finishReason = choice.get("finish_reason");
            JsonNode content = choice.path("message").get("content");
            return new Call(latencyMs, response.getStatusCode().value(),
                    finishReason == null ? null : finishReason.asString(),
                    content == null ? null : content.asString(), null);
        } catch (RestClientResponseException e) {
            // 401 본문은 키 끝자리를 되돌려 주므로 상태 코드만 남긴다
            int status = e.getStatusCode().value();
            return new Call(elapsedMs(start), status, null, null, "HTTP " + status);
        } catch (RuntimeException e) {
            return new Call(elapsedMs(start), null, null, null, e.getClass().getSimpleName());
        }
    }

    private Map<Integer, String> parseLabels(String content, int segmentCount) {
        Map<Integer, String> labels = new TreeMap<>();
        if (content == null) return labels;
        try {
            for (JsonNode entry : mapper.readTree(content).path("segments")) {
                int n = entry.path("n").asInt();
                if (n >= 1 && n <= segmentCount) labels.put(n, entry.path("label").asString());
            }
        } catch (JacksonException e) {
            labels.clear();
        }
        return labels;
    }

    private Integer rawTaskCount(String content) {
        if (content == null) return null;
        try {
            JsonNode tasks = mapper.readTree(content).get("tasks");
            return tasks == null ? null : tasks.size();
        } catch (JacksonException e) {
            return null;
        }
    }

    private static Map<String, Object> row(Input input, int run, String step, Call call, int targetCount) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("input", input.id());
        row.put("chars", input.chars());
        row.put("segments", input.segments().size());
        row.put("run", run);
        row.put("step", step);
        row.put("targets", targetCount);
        row.put("latencyMs", call.latencyMs());
        row.put("httpStatus", call.httpStatus());
        row.put("finishReason", call.finishReason());
        row.put("error", call.error());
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
