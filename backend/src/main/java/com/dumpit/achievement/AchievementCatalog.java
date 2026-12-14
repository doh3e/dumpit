package com.dumpit.achievement;

import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.dumpit.achievement.AchievementDefinition.RewardSlot.PLANET;
import static com.dumpit.achievement.AchievementDefinition.RewardSlot.STICKER;

/**
 * 업적 12종 및 상점 미판매 전용 보상 카탈로그의 유일한 원본.
 * 코드·이름·보상 코드는 웹·모바일과 동기화 계약을 유지한다.
 */
@Service
public class AchievementCatalog {

    private static final List<AchievementDefinition> DEFINITIONS = List.of(
            new AchievementDefinition("task.first",      "첫 할 일 완료",          "sprout",   1,   "",    "sticker.ach.sprout", "새싹 배지",   STICKER),
            new AchievementDefinition("task.done_100",   "할 일 100개 완료",       "target",   100, "",    "sticker.ach.medal",  "백 개 메달",  STICKER),
            new AchievementDefinition("task.done_500",   "할 일 500개 완료",       "target",   500, "",    "planet.ach.aurora",  "오로라 행성", PLANET),
            new AchievementDefinition("streak.7",        "7일 연속 완료",          "calendar", 7,   "",    "sticker.ach.spark",  "주간 불꽃",   STICKER),
            new AchievementDefinition("streak.30",       "30일 연속 완료",         "calendar", 30,  "",    "planet.ach.comet",   "혜성 행성",   PLANET),
            new AchievementDefinition("dump.30",         "브레인덤프 30번",        "dump",     30,  "",    "sticker.ach.cloud",  "생각 구름",   STICKER),
            new AchievementDefinition("idea.50",         "아이디어 50개 모으기",   "bulb",     50,  "",    "sticker.ach.prism",  "프리즘",      STICKER),
            new AchievementDefinition("pomo.10h",        "뽀모도로 누적 10시간",   "tomato",   10,  "시간", "sticker.ach.tomato", "황금 토마토", STICKER),
            new AchievementDefinition("pomo.50h",        "뽀모도로 누적 50시간",   "tomato",   50,  "시간", "planet.ach.chrono",  "시계 행성",   PLANET),
            new AchievementDefinition("routine.one_30",  "루틴 하나를 30번 완수",  "routine",  30,  "",    "sticker.ach.ribbon", "리본",        STICKER),
            new AchievementDefinition("routine.one_100", "루틴 하나를 100번 완수", "routine",  100, "",    "planet.ach.crown",   "왕관 행성",   PLANET),
            new AchievementDefinition("routine.rate_80", "한 달 루틴 성공률 80%",  "routine",  80,  "%",   "sticker.ach.trophy", "트로피",      STICKER)
    );

    private static final Map<String, AchievementDefinition> BY_CODE =
            DEFINITIONS.stream().collect(Collectors.toUnmodifiableMap(AchievementDefinition::code, Function.identity()));

    private static final Map<String, AchievementDefinition> BY_REWARD_CODE =
            DEFINITIONS.stream().collect(Collectors.toUnmodifiableMap(AchievementDefinition::rewardItemCode, Function.identity()));

    public List<AchievementDefinition> getAll() {
        return DEFINITIONS;
    }

    public Optional<AchievementDefinition> findByCode(String code) {
        return Optional.ofNullable(code == null ? null : BY_CODE.get(code));
    }

    public Optional<AchievementDefinition> findByRewardItemCode(String rewardItemCode) {
        return Optional.ofNullable(rewardItemCode == null ? null : BY_REWARD_CODE.get(rewardItemCode));
    }

    public boolean isExclusiveReward(String itemCode) {
        return itemCode != null && BY_REWARD_CODE.containsKey(itemCode);
    }
}
