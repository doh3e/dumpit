package com.dumpit.dto;

import java.time.LocalDateTime;
import java.util.List;

public record AchievementsResponse(
        int achievedCount,
        int totalCount,
        List<AchievementItem> items,
        List<AchievementItem> newlyAchieved
) {
    public record AchievementItem(
            String code,
            String title,
            String icon,
            int current,
            int target,
            String unit,
            boolean achieved,
            LocalDateTime achievedAt,
            String rewardItemCode,
            String rewardItemName,
            String rewardSlot
    ) {}
}
