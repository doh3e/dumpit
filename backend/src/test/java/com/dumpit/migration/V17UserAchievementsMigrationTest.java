package com.dumpit.migration;

import com.dumpit.api.ApiIntegrationTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class V17UserAchievementsMigrationTest extends ApiIntegrationTestBase {

    private void runMigration() throws Exception {
        String sql = new ClassPathResource("db/migration/V17__user_achievements.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        jdbcTemplate.execute(sql);
    }

    private void insertRow(UUID userId, String achievementCode, String rewardItemCode) {
        jdbcTemplate.update(
                "INSERT INTO user_achievements (user_achievement_id, user_id, achievement_code, reward_item_code, achieved_at) "
                        + "VALUES (?, ?, ?, ?, ?)",
                UUID.randomUUID(), userId, achievementCode, rewardItemCode, LocalDateTime.now());
    }

    @Test
    void 마이그레이션은_두_번_돌려도_된다() throws Exception {
        runMigration();
        runMigration();
    }

    @Test
    void 테이블과_유일제약과_인덱스가_존재한다() throws Exception {
        runMigration();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_achievements'",
                Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM pg_constraint WHERE conname = 'uk_user_achievements_user_code'",
                Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM pg_indexes WHERE tablename = 'user_achievements' AND indexname = 'idx_user_achievements_user_id'",
                Integer.class)).isEqualTo(1);
    }

    @Test
    void 같은_사용자_같은_업적코드는_중복_저장할_수_없다() {
        insertRow(userA.getUserId(), "task.first", "sticker.ach.sprout");
        assertThatThrownBy(() -> insertRow(userA.getUserId(), "task.first", "sticker.ach.sprout"))
                .isInstanceOf(DataIntegrityViolationException.class);
        insertRow(userB.getUserId(), "task.first", "sticker.ach.sprout");
    }
}
