package com.dumpit.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Entity
@Table(
        name = "user_achievements",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_user_achievements_user_code",
                columnNames = {"user_id", "achievement_code"}
        ),
        indexes = @Index(name = "idx_user_achievements_user_id", columnList = "user_id")
)
@Getter
@NoArgsConstructor
public class UserAchievement {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "user_achievement_id")
    private UUID userAchievementId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "achievement_code", nullable = false, length = 64)
    private String achievementCode;

    @Column(name = "reward_item_code", nullable = false, length = 64)
    private String rewardItemCode;

    @Column(name = "achieved_at", nullable = false)
    private LocalDateTime achievedAt;

    public static UserAchievement of(User user, String achievementCode, String rewardItemCode, LocalDateTime achievedAt) {
        UserAchievement achievement = new UserAchievement();
        achievement.user = user;
        achievement.achievementCode = achievementCode;
        achievement.rewardItemCode = rewardItemCode;
        achievement.achievedAt = (achievedAt != null ? achievedAt : LocalDateTime.now()).truncatedTo(ChronoUnit.MICROS);
        return achievement;
    }
}
