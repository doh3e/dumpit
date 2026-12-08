package com.dumpit.service.routine;

import com.dumpit.dto.RoutineStatsResponse;
import com.dumpit.dto.RoutineStatsResponse.RoutineRow;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * 루틴 회차(루틴이 만든 태스크)를 성공·실패·제외로 나눠 루틴별 성공률을 집계한다.
 * 규칙 원본: docs/superpowers/specs/2026-12-08-routine-category-separation-design.md §5.5
 * - 성공 = DONE (완료 후 삭제해도 성공)
 * - 실패 = DONE 아님 AND (삭제됨 OR 마감 경과). 마감이 없으면 회차 날짜 < 오늘이 경과다.
 * - 제외 = 그 외(아직 마감 전)
 */
public final class RoutineStatsCalculator {

    public enum Outcome { SUCCESS, FAILURE, EXCLUDED }

    public enum Period {
        LAST_30_DAYS("30d"), ALL("all");

        private final String param;

        Period(String param) {
            this.param = param;
        }

        public static Optional<Period> fromParam(String value) {
            return Arrays.stream(values()).filter(p -> p.param.equals(value)).findFirst();
        }
    }

    public record RoutineInfo(UUID routineId, String name, String category, boolean enabled) {}

    public record Occurrence(UUID routineId, String status, LocalDateTime deletedAt, LocalDateTime deadline,
                             LocalDate routineScheduledDate, LocalDateTime createdAt) {

        LocalDate occurrenceDate() {
            if (routineScheduledDate != null) return routineScheduledDate;
            return createdAt != null ? createdAt.toLocalDate() : null;
        }
    }

    private static final int PERIOD_DAYS = 30;

    private RoutineStatsCalculator() {}

    public static Outcome classify(String status, LocalDateTime deletedAt, LocalDateTime deadline,
                                   LocalDate occurrenceDate, LocalDateTime now) {
        if ("DONE".equals(status)) return Outcome.SUCCESS;
        if (deletedAt != null) return Outcome.FAILURE;
        boolean overdue = deadline != null
                ? deadline.isBefore(now)
                : occurrenceDate != null && occurrenceDate.isBefore(now.toLocalDate());
        return overdue ? Outcome.FAILURE : Outcome.EXCLUDED;
    }

    public static RoutineStatsResponse aggregate(List<RoutineInfo> routines, List<Occurrence> occurrences,
                                                 long totalCompleted, Period period, LocalDateTime now) {
        LocalDate from = period == Period.LAST_30_DAYS ? now.toLocalDate().minusDays(PERIOD_DAYS - 1) : null;

        Map<UUID, int[]> tallies = new HashMap<>();
        for (RoutineInfo routine : routines) {
            tallies.put(routine.routineId(), new int[2]);
        }
        for (Occurrence occurrence : occurrences) {
            int[] tally = tallies.get(occurrence.routineId());
            if (tally == null) continue;
            LocalDate date = occurrence.occurrenceDate();
            if (from != null && (date == null || date.isBefore(from))) continue;
            Outcome outcome = classify(occurrence.status(), occurrence.deletedAt(), occurrence.deadline(), date, now);
            if (outcome == Outcome.EXCLUDED) continue;
            if (outcome == Outcome.SUCCESS) tally[0]++;
            tally[1]++;
        }

        List<RoutineRow> rows = new ArrayList<>(routines.size());
        int totalSucceeded = 0;
        int totalCounted = 0;
        for (RoutineInfo routine : routines) {
            int[] tally = tallies.get(routine.routineId());
            totalSucceeded += tally[0];
            totalCounted += tally[1];
            rows.add(new RoutineRow(routine.routineId(), routine.name(), routine.category(), routine.enabled(),
                    tally[0], tally[1], rate(tally[0], tally[1])));
        }
        rows.sort(Comparator
                .comparing((RoutineRow r) -> r.counted() == 0)
                .thenComparing(RoutineRow::successRate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(RoutineRow::name));

        return new RoutineStatsResponse(totalCompleted, rate(totalSucceeded, totalCounted), rows);
    }

    private static Double rate(int succeeded, int counted) {
        return counted == 0 ? null : (double) succeeded / counted;
    }
}
