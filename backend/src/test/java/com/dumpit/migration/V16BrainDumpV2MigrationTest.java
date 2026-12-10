package com.dumpit.migration;

import com.dumpit.api.ApiIntegrationTestBase;
import com.dumpit.entity.BrainDump;
import com.dumpit.entity.Task;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.repository.TaskRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class V16BrainDumpV2MigrationTest extends ApiIntegrationTestBase {

    @Autowired BrainDumpRepository brainDumpRepository;
    @Autowired TaskRepository taskRepository;

    private void runMigration() throws Exception {
        String sql = new ClassPathResource("db/migration/V16__brain_dump_v2.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        jdbcTemplate.execute(sql);
    }

    // 빈 DB에서 ddl-auto가 만든 created_at은 NOT NULL에 DEFAULT가 없다
    private void insertDump(Object userId, UUID requestId) {
        jdbcTemplate.update(
                "INSERT INTO brain_dumps (dump_id, user_id, raw_text, status, extract_attempts, client_request_id, created_at) "
                        + "VALUES (gen_random_uuid(), ?, '글', 'ANALYZED', 0, ?, ?)", userId, requestId, LocalDateTime.now());
    }

    @Test
    void 마이그레이션은_두_번_돌려도_된다() throws Exception {
        runMigration();
        runMigration();
    }

    @Test
    void 여섯_열과_유일_제약이_있다() throws Exception {
        runMigration();
        for (String col : new String[]{"segments", "items"}) {
            assertThat(jdbcTemplate.queryForObject(
                    "SELECT data_type FROM information_schema.columns WHERE table_name = 'brain_dumps' AND column_name = ?",
                    String.class, col)).isEqualTo("jsonb");
        }
        assertThat(jdbcTemplate.queryForObject(
                "SELECT column_default FROM information_schema.columns WHERE table_name = 'brain_dumps' AND column_name = 'extract_attempts'",
                String.class)).startsWith("0");
        for (String col : new String[]{"stage", "extract_started_at", "client_request_id"}) {
            assertThat(jdbcTemplate.queryForObject(
                    "SELECT count(*) FROM information_schema.columns WHERE table_name = 'brain_dumps' AND column_name = ?",
                    Integer.class, col)).isEqualTo(1);
        }
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM pg_constraint WHERE conname = 'uk_brain_dumps_user_request'",
                Integer.class)).isEqualTo(1);
    }

    @Test
    void 같은_사용자_같은_requestId는_두_번_못_넣는다() {
        UUID id = UUID.randomUUID();
        insertDump(userA.getUserId(), id);
        assertThatThrownBy(() -> insertDump(userA.getUserId(), id))
                .isInstanceOf(DataIntegrityViolationException.class);
        insertDump(userB.getUserId(), id);
    }

    @Test
    void requestId_NULL은_여러_개_된다() {
        insertDump(userA.getUserId(), null);
        insertDump(userA.getUserId(), null);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM brain_dumps WHERE user_id = ?", Integer.class, userA.getUserId())).isEqualTo(2);
    }

    @Test
    void 엔티티로_jsonb를_쓰고_읽는다() throws Exception {
        UUID rid = UUID.randomUUID();
        BrainDump saved = brainDumpRepository.saveAndFlush(
                BrainDump.classified(userA, "글", "[{\"n\":1}]", rid));
        assertThat(saved.getStage()).isEqualTo(BrainDump.Stage.CLASSIFIED);
        assertThat(saved.getStatus()).isEqualTo(BrainDump.Status.ANALYZED);

        String raw = jdbcTemplate.queryForObject(
                "SELECT segments::text FROM brain_dumps WHERE dump_id = ?", String.class, saved.getDumpId());
        assertThat(objectMapper.readTree(raw)).isEqualTo(objectMapper.readTree("[{\"n\":1}]"));
        BrainDump read = brainDumpRepository.findById(saved.getDumpId()).orElseThrow();
        assertThat(objectMapper.readTree(read.getSegments())).isEqualTo(objectMapper.readTree("[{\"n\":1}]"));
        assertThat(read.getExtractAttempts()).isZero();
        assertThat(read.getClientRequestId()).isEqualTo(rid);
    }

    @Test
    void 태스크_설명은_1000자를_받는다() throws Exception {
        runMigration();
        String longDesc = "가".repeat(1000);
        taskRepository.saveAndFlush(Task.of(userA, "t", longDesc, null, null));
        assertThat(jdbcTemplate.queryForObject(
                "SELECT length(description) FROM tasks WHERE user_id = ?", Integer.class, userA.getUserId()))
                .isEqualTo(1000);
    }
}
