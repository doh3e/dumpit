package com.dumpit.service.impl;

import com.dumpit.achievement.AchievementCatalog;
import com.dumpit.achievement.AchievementDefinition;
import com.dumpit.dto.AchievementsResponse;
import com.dumpit.dto.AchievementsResponse.AchievementItem;
import com.dumpit.dto.RoutineStatsResponse;
import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import com.dumpit.entity.UserAchievement;
import com.dumpit.exception.NotFoundException;
import com.dumpit.repository.BrainDumpRepository;
import com.dumpit.repository.IdeaRepository;
import com.dumpit.repository.RoutineRepository;
import com.dumpit.repository.TaskRepository;
import com.dumpit.repository.UserAchievementRepository;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.AchievementService;
import com.dumpit.service.routine.RoutineStatsCalculator;
import com.dumpit.service.routine.RoutineStatsCalculator.Occurrence;
import com.dumpit.service.routine.RoutineStatsCalculator.Period;
import com.dumpit.service.routine.RoutineStatsCalculator.RoutineInfo;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AchievementServiceImpl implements AchievementService {

    // 30일 루틴 회차가 5건 미만이면 첫날 1/1로 80% 업적이 바로 열리지 않도록 0% 처리
    private static final int MIN_ROUTINE_RATE_OCCURRENCES = 5;

    private final AchievementCatalog catalog;
    private final UserRepository userRepository;
    private final UserAchievementRepository userAchievementRepository;
    private final TaskRepository taskRepository;
    private final BrainDumpRepository brainDumpRepository;
    private final IdeaRepository ideaRepository;
    private final RoutineRepository routineRepository;

    @Override
    @Transactional
    public AchievementsResponse evaluate(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("사용자를 찾을 수 없어요."));
        return evaluateForUser(user);
    }

    @Override
    @Transactional
    public void evaluateQuietly(UUID userId) {
        if (userId == null) return;
        try {
            userRepository.findById(userId).ifPresent(this::evaluateForUser);
        } catch (Exception e) {
            log.warn("Achievement evaluation failed for userId={}", userId, e);
        }
    }

    private AchievementsResponse evaluateForUser(User user) {
        LocalDateTime now = LocalDateTime.now().truncatedTo(ChronoUnit.MICROS);
        Map<String, UserAchievement> existingByCode = userAchievementRepository
                .findByUserUserIdOrderByAchievedAtDesc(user.getUserId())
                .stream()
                .collect(Collectors.toMap(UserAchievement::getAchievementCode, Function.identity(), (a, b) -> a));

        int totalDoneTasks = clampToInt(taskRepository.countByUserAndStatusAndDeletedAtIsNull(user, Task.Status.DONE));
        List<LocalDateTime> completedAtAsc = taskRepository.findAllCompletedAtAsc(user);
        StreakStats streakStats = computeStreakStats(completedAtAsc);
        int maxStreak = streakStats.maxStreak();
        int brainDumpCount = clampToInt(brainDumpRepository.countConfirmedByUser(user));
        int ideaCount = clampToInt(ideaRepository.countByUserAndDeletedAtIsNull(user));
        int pomodoroHours = Math.max(0, user.getPomodoroTotalMinutes()) / 60;
        int maxSingleRoutineCompletions = clampToInt(
                taskRepository.countDoneGroupedByRoutine(user).stream()
                        .mapToLong(Long::longValue)
                        .max()
                        .orElse(0L));
        int monthlyRoutineSuccessRate = computeMonthlyRoutineSuccessRate(user, now);

        List<AchievementItem> items = new ArrayList<>(catalog.getAll().size());
        List<AchievementItem> newlyAchieved = new ArrayList<>();
        int achievedCount = 0;

        for (AchievementDefinition def : catalog.getAll()) {
            int rawCurrent = metricFor(
                    def.code(), totalDoneTasks, maxStreak, brainDumpCount, ideaCount,
                    pomodoroHours, maxSingleRoutineCompletions, monthlyRoutineSuccessRate);

            UserAchievement existing = existingByCode.get(def.code());
            boolean achieved;
            LocalDateTime achievedAt;
            int displayCurrent;

            if (existing != null) {
                achieved = true;
                achievedAt = existing.getAchievedAt();
                displayCurrent = Math.max(rawCurrent, def.target());
                achievedCount++;
                items.add(toItem(def, displayCurrent, true, achievedAt));
            } else if (rawCurrent >= def.target()) {
                achieved = true;
                achievedAt = estimateAchievedAt(def.code(), completedAtAsc, streakStats, now);
                int inserted = userAchievementRepository.insertIfAbsent(
                        UUID.randomUUID(), user.getUserId(), def.code(), def.rewardItemCode(), achievedAt);
                displayCurrent = Math.max(rawCurrent, def.target());
                achievedCount++;
                AchievementItem item = toItem(def, displayCurrent, achieved, achievedAt);
                items.add(item);
                if (inserted > 0) {
                    newlyAchieved.add(item);
                }
            } else {
                items.add(toItem(def, rawCurrent, false, null));
            }
        }

        return new AchievementsResponse(achievedCount, items.size(), List.copyOf(items), List.copyOf(newlyAchieved));
    }

    private int metricFor(String code, int totalDoneTasks, int maxStreak, int brainDumpCount, int ideaCount,
                          int pomodoroHours, int maxSingleRoutineCompletions, int monthlyRoutineSuccessRate) {
        return switch (code) {
            case "task.first", "task.done_100", "task.done_500" -> totalDoneTasks;
            case "streak.7", "streak.30" -> maxStreak;
            case "dump.30" -> brainDumpCount;
            case "idea.50" -> ideaCount;
            case "pomo.10h", "pomo.50h" -> pomodoroHours;
            case "routine.one_30", "routine.one_100" -> maxSingleRoutineCompletions;
            case "routine.rate_80" -> monthlyRoutineSuccessRate;
            default -> 0;
        };
    }

    private LocalDateTime estimateAchievedAt(String code, List<LocalDateTime> completedAtAsc,
                                             StreakStats streakStats, LocalDateTime fallback) {
        LocalDateTime estimated = switch (code) {
            case "task.first" -> completedAtAsc.size() >= 1 ? completedAtAsc.get(0) : null;
            case "task.done_100" -> completedAtAsc.size() >= 100 ? completedAtAsc.get(99) : null;
            case "task.done_500" -> completedAtAsc.size() >= 500 ? completedAtAsc.get(499) : null;
            case "streak.7" -> streakStats.milestoneAchievedAt().get(7);
            case "streak.30" -> streakStats.milestoneAchievedAt().get(30);
            default -> null;
        };
        return (estimated != null ? estimated : fallback).truncatedTo(ChronoUnit.MICROS);
    }

    private int computeMonthlyRoutineSuccessRate(User user, LocalDateTime now) {
        List<RoutineInfo> routines = routineRepository
                .findByUserAndDeletedAtIsNullOrderByEnabledDescCreatedAtDesc(user)
                .stream()
                .map(r -> new RoutineInfo(
                        r.getRoutineId(),
                        r.getName(),
                        r.getCategory() != null ? r.getCategory().name() : null,
                        Boolean.TRUE.equals(r.getEnabled())))
                .toList();
        if (routines.isEmpty()) {
            return 0;
        }
        List<Occurrence> occurrences = taskRepository.findOccurrencesOfActiveRoutines(user).stream()
                .map(o -> new Occurrence(
                        o.getRoutineId(),
                        o.getStatus().name(),
                        o.getDeletedAt(),
                        o.getDeadline(),
                        o.getRoutineScheduledDate(),
                        o.getCreatedAt()))
                .toList();
        RoutineStatsResponse stats = RoutineStatsCalculator.aggregate(
                routines, occurrences, 0L, Period.LAST_30_DAYS, now);

        int totalSucceeded = 0;
        int totalCounted = 0;
        for (RoutineStatsResponse.RoutineRow row : stats.routines()) {
            totalSucceeded += row.succeeded();
            totalCounted += row.counted();
        }
        if (totalCounted < MIN_ROUTINE_RATE_OCCURRENCES) {
            return 0;
        }
        return (int) ((totalSucceeded * 100L) / totalCounted);
    }

    record StreakStats(int maxStreak, Map<Integer, LocalDateTime> milestoneAchievedAt) {}

    static StreakStats computeStreakStats(List<LocalDateTime> completedAtAsc) {
        LinkedHashMap<LocalDate, LocalDateTime> firstCompletionByDate = new LinkedHashMap<>();
        for (LocalDateTime ts : completedAtAsc) {
            if (ts == null) continue;
            firstCompletionByDate.putIfAbsent(ts.toLocalDate(), ts);
        }

        int maxStreak = 0;
        int run = 0;
        LocalDate prevDate = null;
        Map<Integer, LocalDateTime> milestones = new HashMap<>();

        for (Map.Entry<LocalDate, LocalDateTime> entry : firstCompletionByDate.entrySet()) {
            LocalDate date = entry.getKey();
            if (prevDate != null && prevDate.plusDays(1).equals(date)) {
                run++;
            } else {
                run = 1;
            }
            if (run > maxStreak) {
                maxStreak = run;
            }
            if (run == 7) {
                milestones.putIfAbsent(7, entry.getValue());
            }
            if (run == 30) {
                milestones.putIfAbsent(30, entry.getValue());
            }
            prevDate = date;
        }
        return new StreakStats(maxStreak, milestones);
    }

    private static AchievementItem toItem(AchievementDefinition def, int current, boolean achieved, LocalDateTime achievedAt) {
        return new AchievementItem(
                def.code(),
                def.title(),
                def.icon(),
                current,
                def.target(),
                def.unit(),
                achieved,
                achievedAt,
                def.rewardItemCode(),
                def.rewardItemName(),
                def.rewardSlot().name()
        );
    }

    private static int clampToInt(long value) {
        if (value <= 0L) return 0;
        return value > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) value;
    }
}
