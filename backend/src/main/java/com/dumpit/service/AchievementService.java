package com.dumpit.service;

import com.dumpit.dto.AchievementsResponse;

import java.util.UUID;

public interface AchievementService {

    AchievementsResponse evaluate(UUID userId);

    void evaluateQuietly(UUID userId);
}
