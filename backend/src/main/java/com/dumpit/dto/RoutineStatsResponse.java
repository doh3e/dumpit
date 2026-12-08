package com.dumpit.dto;

import java.util.List;
import java.util.UUID;

// 비율은 0~1, 집계 회차가 0이면 null. totalCompleted는 기간·루틴 삭제 여부와 무관한 전체 누적.
public record RoutineStatsResponse(long totalCompleted, Double periodSuccessRate, List<RoutineRow> routines) {

    public record RoutineRow(
            UUID routineId,
            String name,
            String category,
            boolean enabled,
            int succeeded,
            int counted,
            Double successRate
    ) {}
}
