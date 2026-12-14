package com.dumpit.repository;

import com.dumpit.entity.UserAchievement;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public interface UserAchievementRepository extends JpaRepository<UserAchievement, UUID> {

    List<UserAchievement> findByUserUserIdOrderByAchievedAtDesc(UUID userId);

    boolean existsByUserUserIdAndAchievementCode(UUID userId, String achievementCode);

    boolean existsByUserUserIdAndRewardItemCode(UUID userId, String rewardItemCode);

    @Modifying
    @Query("DELETE FROM UserAchievement ua WHERE ua.user.userId = :userId")
    int deleteByUserUserId(@Param("userId") UUID userId);

    @Modifying
    @Query(nativeQuery = true, value = """
        INSERT INTO user_achievements (user_achievement_id, user_id, achievement_code, reward_item_code, achieved_at)
        VALUES (:id, :userId, :achievementCode, :rewardItemCode, :achievedAt)
        ON CONFLICT (user_id, achievement_code) DO NOTHING
    """)
    int insertIfAbsent(@Param("id") UUID id,
                       @Param("userId") UUID userId,
                       @Param("achievementCode") String achievementCode,
                       @Param("rewardItemCode") String rewardItemCode,
                       @Param("achievedAt") LocalDateTime achievedAt);
}
