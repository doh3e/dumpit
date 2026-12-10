package com.dumpit.api;

import com.dumpit.service.OpenAiService.DumpIdeaNodeV2;
import com.dumpit.service.OpenAiService.DumpTaskV2;
import com.dumpit.service.dump.SegmentLabel;
import com.dumpit.service.impl.UnifiedDumpServiceImpl;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.JsonNode;

import javax.sql.DataSource;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 모델 호출 동안 트랜잭션도 DB 연결도 잡지 않는다는 경계를 고정한다.
 * 워커 스레드의 스레드 로컬 트랜잭션 검사만으로는 항상 통과하므로, 모델 호출이 멈춰 있는 동안
 * Hikari 활성 연결 수를 직접 재서 요청 전 기준선과 비교한다.
 */
class BrainDumpV2TransactionBoundaryTest extends ApiIntegrationTestBase {

    @Autowired private DataSource dataSource;

    private static final String TEXT = "보고서 내일까지 내기\n보드게임 모임 열면 좋겠다";

    private int activeConnections() throws Exception {
        return dataSource.unwrap(HikariDataSource.class).getHikariPoolMXBean().getActiveConnections();
    }

    // 앞선 요청이 연결을 반납하는 시점이 늦을 수 있어 기준선과 같아질 때까지 잠깐 기다린 뒤 마지막 값을 돌려준다
    private int settledDelta(int baseline) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        int delta = activeConnections() - baseline;
        while (delta != 0 && System.nanoTime() < deadline) {
            Thread.sleep(25);
            delta = activeConnections() - baseline;
        }
        return delta;
    }

    private UUID createDump() throws Exception {
        given(openAiService.classifySegments(anyList(), any()))
                .willReturn(List.of(SegmentLabel.TASK, SegmentLabel.IDEA));
        MvcResult result = mockMvc.perform(post("/brain-dump/v2").with(asUser(USER_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(Map.of(
                                "rawText", TEXT, "requestId", UUID.randomUUID()))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return UUID.fromString(json.get("dumpId").asString());
    }

    @Test
    void 분류_호출_중에는_트랜잭션도_연결도_없다() throws Exception {
        int baseline = activeConnections();
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        List<Boolean> txActive = new CopyOnWriteArrayList<>();
        given(openAiService.classifySegments(anyList(), any())).willAnswer(inv -> {
            txActive.add(TransactionSynchronizationManager.isActualTransactionActive());
            entered.countDown();
            release.await(10, TimeUnit.SECONDS);
            return List.of(SegmentLabel.TASK, SegmentLabel.IDEA);
        });

        ExecutorService pool = Executors.newSingleThreadExecutor();
        try {
            Future<MvcResult> request = pool.submit(() -> mockMvc.perform(post("/brain-dump/v2").with(asUser(USER_A))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsBytes(Map.of(
                                    "rawText", TEXT, "requestId", UUID.randomUUID()))))
                    .andReturn());
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();

            assertThat(settledDelta(baseline)).isZero();
            release.countDown();
            assertThat(request.get(10, TimeUnit.SECONDS).getResponse().getStatus()).isEqualTo(201);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertThat(txActive).containsExactly(false);
    }

    @Test
    void 추출_두_호출_중에도_없다() throws Exception {
        UUID dumpId = createDump();
        int baseline = activeConnections();
        CountDownLatch bothEntered = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        List<Boolean> txActive = new CopyOnWriteArrayList<>();
        given(openAiService.extractDumpTasks(anyList(), anySet(), any(), any(), any())).willAnswer(inv -> {
            txActive.add(TransactionSynchronizationManager.isActualTransactionActive());
            bothEntered.countDown();
            release.await(10, TimeUnit.SECONDS);
            return List.<DumpTaskV2>of();
        });
        given(openAiService.extractDumpIdeas(anyList(), anySet(), any())).willAnswer(inv -> {
            txActive.add(TransactionSynchronizationManager.isActualTransactionActive());
            bothEntered.countDown();
            release.await(10, TimeUnit.SECONDS);
            return List.<DumpIdeaNodeV2>of();
        });

        ExecutorService pool = Executors.newSingleThreadExecutor();
        try {
            Future<MvcResult> request = pool.submit(() ->
                    mockMvc.perform(post("/brain-dump/{dumpId}/extract", dumpId).with(asUser(USER_A))).andReturn());
            assertThat(bothEntered.await(5, TimeUnit.SECONDS)).isTrue();

            assertThat(settledDelta(baseline)).isZero();
            release.countDown();
            assertThat(request.get(10, TimeUnit.SECONDS).getResponse().getStatus()).isEqualTo(200);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertThat(txActive).containsExactly(false, false);
    }

    @Test
    void 모델을_부르는_서비스_메서드에는_Transactional이_없다() {
        assertThat(AnnotatedElementUtils.hasAnnotation(UnifiedDumpServiceImpl.class, Transactional.class)).isFalse();
        assertThat(AnnotatedElementUtils.hasAnnotation(UnifiedDumpServiceImpl.class,
                jakarta.transaction.Transactional.class)).isFalse();
        List<String> annotated = new ArrayList<>();
        for (Method m : UnifiedDumpServiceImpl.class.getDeclaredMethods()) {
            boolean transactional = AnnotatedElementUtils.hasAnnotation(m, Transactional.class)
                    || AnnotatedElementUtils.hasAnnotation(m, jakarta.transaction.Transactional.class);
            if (transactional && !m.getName().equals("confirm")) annotated.add(m.getName());
        }
        assertThat(annotated).isEmpty();
    }
}
