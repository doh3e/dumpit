package com.dumpit.achievement;

import com.dumpit.shop.ShopCatalog;
import com.dumpit.shop.ShopItem;
import org.junit.jupiter.api.Test;

import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class AchievementCatalogTest {

    private final AchievementCatalog achievementCatalog = new AchievementCatalog();
    private final ShopCatalog shopCatalog = new ShopCatalog();

    @Test
    void 업적은_정확히_12종이고_코드가_유일하다() {
        assertThat(achievementCatalog.getAll()).hasSize(12);
        assertThat(achievementCatalog.getAll().stream().map(AchievementDefinition::code).distinct()).hasSize(12);
        assertThat(achievementCatalog.getAll().stream().map(AchievementDefinition::code).toList())
                .containsExactly(
                        "task.first",
                        "task.done_100",
                        "task.done_500",
                        "streak.7",
                        "streak.30",
                        "dump.30",
                        "idea.50",
                        "pomo.10h",
                        "pomo.50h",
                        "routine.one_30",
                        "routine.one_100",
                        "routine.rate_80"
                );
    }

    @Test
    void 보상_코드_12종은_유일하고_상점_카탈로그와_겹치지_않는다() {
        Set<String> rewardCodes = achievementCatalog.getAll().stream()
                .map(AchievementDefinition::rewardItemCode)
                .collect(Collectors.toSet());
        Set<String> shopCodes = shopCatalog.getAll().stream()
                .map(ShopItem::code)
                .collect(Collectors.toSet());

        assertThat(rewardCodes).hasSize(12);
        assertThat(rewardCodes).doesNotContainAnyElementsOf(shopCodes);
    }

    @Test
    void 전용_보상은_스티커_8종과_행성_4종으로_구성된다() {
        long stickers = achievementCatalog.getAll().stream()
                .filter(d -> d.rewardSlot() == AchievementDefinition.RewardSlot.STICKER)
                .count();
        long planets = achievementCatalog.getAll().stream()
                .filter(d -> d.rewardSlot() == AchievementDefinition.RewardSlot.PLANET)
                .count();

        assertThat(stickers).isEqualTo(8);
        assertThat(planets).isEqualTo(4);
        assertThat(achievementCatalog.getAll()).allSatisfy(def -> {
            if (def.rewardSlot() == AchievementDefinition.RewardSlot.STICKER) {
                assertThat(def.rewardItemCode()).startsWith("sticker.ach.");
            } else {
                assertThat(def.rewardItemCode()).startsWith("planet.ach.");
            }
            assertThat(achievementCatalog.isExclusiveReward(def.rewardItemCode())).isTrue();
            assertThat(achievementCatalog.findByCode(def.code())).contains(def);
            assertThat(achievementCatalog.findByRewardItemCode(def.rewardItemCode())).contains(def);
        });
        assertThat(achievementCatalog.isExclusiveReward("bg.ocean")).isFalse();
        assertThat(achievementCatalog.isExclusiveReward(null)).isFalse();
    }
}
