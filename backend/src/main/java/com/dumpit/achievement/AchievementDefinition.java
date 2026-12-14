package com.dumpit.achievement;

public record AchievementDefinition(
        String code,
        String title,
        String icon,
        int target,
        String unit,
        String rewardItemCode,
        String rewardItemName,
        RewardSlot rewardSlot
) {
    public enum RewardSlot { STICKER, PLANET }
}
