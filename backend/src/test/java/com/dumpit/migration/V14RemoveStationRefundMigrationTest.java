package com.dumpit.migration;

import com.dumpit.api.ApiIntegrationTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class V14RemoveStationRefundMigrationTest extends ApiIntegrationTestBase {

    private void runMigration() throws Exception {
        String sql = new ClassPathResource("db/migration/V14__remove_station_refund.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        jdbcTemplate.execute(sql);
    }

    private void purchase(Object userId, String code, int price) {
        jdbcTemplate.update(
                "INSERT INTO user_purchases (purchase_id, user_id, item_code, price, purchased_at) "
                        + "VALUES (gen_random_uuid(), ?, ?, ?, now())", userId, code, price);
    }

    private void equip(Object userId, String slot, String code) {
        jdbcTemplate.update(
                "INSERT INTO user_equipments (equipment_id, user_id, slot, item_code, updated_at) "
                        + "VALUES (gen_random_uuid(), ?, ?, ?, now())", userId, slot, code);
    }

    private void seedUserA() {
        jdbcTemplate.update("UPDATE users SET coin_balance = 100 WHERE user_id = ?", userA.getUserId());
        purchase(userA.getUserId(), "station.mint", 400);
        purchase(userA.getUserId(), "station.dog", 800);
        purchase(userA.getUserId(), "planet.moon", 400);
        equip(userA.getUserId(), "STATION", "station.dog");
        equip(userA.getUserId(), "PLANET", "planet.moon");
    }

    private int balance(Object userId) {
        return jdbcTemplate.queryForObject("SELECT coin_balance FROM users WHERE user_id = ?", Integer.class, userId);
    }

    @Test
    void refundsStationPurchasesAndDeletesStationRows() throws Exception {
        seedUserA();
        jdbcTemplate.update("UPDATE users SET coin_balance = 50 WHERE user_id = ?", userB.getUserId());
        purchase(userB.getUserId(), "station.wood", 600);

        runMigration();

        assertThat(balance(userA.getUserId())).isEqualTo(1300);
        assertThat(balance(userB.getUserId())).isEqualTo(650);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_purchases WHERE user_id = ? AND item_code LIKE 'station.%'",
                Integer.class, userB.getUserId())).isEqualTo(0);
        List<String> purchases = jdbcTemplate.queryForList(
                "SELECT item_code FROM user_purchases WHERE user_id = ?", String.class, userA.getUserId());
        assertThat(purchases).containsExactly("planet.moon");
        List<String> slots = jdbcTemplate.queryForList(
                "SELECT slot FROM user_equipments WHERE user_id = ?", String.class, userA.getUserId());
        assertThat(slots).containsExactly("PLANET");
    }

    @Test
    void leavesUsersWithoutStationPurchasesUntouched() throws Exception {
        jdbcTemplate.update("UPDATE users SET coin_balance = 50 WHERE user_id = ?", userB.getUserId());
        purchase(userB.getUserId(), "planet.ice", 250);

        runMigration();

        assertThat(balance(userB.getUserId())).isEqualTo(50);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_purchases WHERE user_id = ?", Integer.class, userB.getUserId()))
                .isEqualTo(1);
    }

    @Test
    void runningTwiceDoesNotRefundAgain() throws Exception {
        seedUserA();

        runMigration();
        runMigration();

        assertThat(balance(userA.getUserId())).isEqualTo(1300);
    }
}
