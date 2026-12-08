package com.dumpit.controller;

import com.dumpit.dto.RoutineStatsResponse;
import com.dumpit.entity.User;
import com.dumpit.exception.BadRequestException;
import com.dumpit.repository.RoutineRepository;
import com.dumpit.repository.TaskRepository;
import com.dumpit.repository.UserRepository;
import com.dumpit.service.routine.RoutineStatsCalculator;
import com.dumpit.service.routine.RoutineStatsCalculator.Occurrence;
import com.dumpit.service.routine.RoutineStatsCalculator.Period;
import com.dumpit.service.routine.RoutineStatsCalculator.RoutineInfo;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class RoutineStatsController {

    private final UserRepository userRepository;
    private final RoutineRepository routineRepository;
    private final TaskRepository taskRepository;

    @GetMapping("/me/routine-stats")
    public ResponseEntity<RoutineStatsResponse> getRoutineStats(
            @AuthenticationPrincipal OAuth2User principal,
            @RequestParam(defaultValue = "30d") String period) {
        User user = resolveUser(principal);
        if (user == null) return ResponseEntity.status(401).build();

        Period selected = Period.fromParam(period)
                .orElseThrow(() -> new BadRequestException("기간은 30일 또는 전체만 고를 수 있어요."));

        List<RoutineInfo> routines = routineRepository.findByUserAndDeletedAtIsNullOrderByEnabledDescCreatedAtDesc(user)
                .stream()
                .map(r -> new RoutineInfo(
                        r.getRoutineId(),
                        r.getName(),
                        r.getCategory() != null ? r.getCategory().name() : null,
                        Boolean.TRUE.equals(r.getEnabled())))
                .toList();
        List<Occurrence> occurrences = taskRepository.findOccurrencesOfActiveRoutines(user).stream()
                .map(o -> new Occurrence(
                        o.getRoutineId(),
                        o.getStatus().name(),
                        o.getDeletedAt(),
                        o.getDeadline(),
                        o.getRoutineScheduledDate(),
                        o.getCreatedAt()))
                .toList();
        long totalCompleted = taskRepository.countAllRoutineCompletions(user);

        return ResponseEntity.ok(RoutineStatsCalculator.aggregate(
                routines, occurrences, totalCompleted, selected, LocalDateTime.now()));
    }

    private User resolveUser(OAuth2User principal) {
        if (principal == null) return null;
        String email = principal.getAttribute("email");
        return userRepository.findByEmail(email)
                .filter(User::isActive)
                .orElse(null);
    }
}
