package com.dumpit.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

// 스케줄러(generateDueRoutines)가 전 사용자 루틴을 한 트랜잭션에서 읽고 커밋하므로, 바뀐 컬럼만 UPDATE해야
// 그 사이 커밋된 PATCH·백필의 category 변경을 옛 값으로 덮지 않는다
@Entity
@Table(name = "routines")
@DynamicUpdate
@Getter
@NoArgsConstructor
public class Routine {

    public enum RepeatType { DAILY, WEEKLY, MONTHLY, MONTHLY_WEEKDAY }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "routine_id")
    private UUID routineId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 200)
    @Setter
    private String name;

    @Setter
    @Column(columnDefinition = "TEXT")
    private String description;

    // null = 카테고리 도입 전 미분류 루틴 — 이 루틴이 만드는 태스크는 Task.Category.ROUTINE으로 남는다
    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    @Setter
    private Task.Category category;

    @Column(nullable = false)
    @Setter
    private Boolean enabled = true;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Setter
    private RepeatType repeatType = RepeatType.DAILY;

    @Column(length = 40)
    @Setter
    private String daysOfWeek;

    @Column(length = 100)
    @Setter
    private String daysOfMonth;

    @Setter
    private Integer monthlyWeekOrdinal;

    @Setter
    private Integer monthlyWeekDay;

    @Column(nullable = false)
    @Setter
    private Boolean runOnLastDayIfMissing = false;

    @Setter
    private LocalTime createTime;

    @Setter
    private LocalTime routineStartTime;

    @Setter
    private LocalTime routineEndTime;

    @Column(nullable = false)
    @Setter
    private LocalDate startDate;

    @Setter
    private LocalDate endDate;

    @Setter
    private LocalDate lastGeneratedDate;

    @Setter
    private LocalDateTime nextRunAt;

    @CreationTimestamp
    private LocalDateTime createdAt;

    @UpdateTimestamp
    private LocalDateTime updatedAt;

    private LocalDateTime deletedAt;

    public static Routine of(User user, String name) {
        Routine routine = new Routine();
        routine.user = user;
        routine.name = name;
        routine.startDate = LocalDate.now();
        return routine;
    }

    public Set<Integer> dayOfWeekSet() {
        return parseIntSet(daysOfWeek);
    }

    public Set<Integer> dayOfMonthSet() {
        return parseIntSet(daysOfMonth);
    }

    private Set<Integer> parseIntSet(String raw) {
        if (raw == null || raw.isBlank()) return Set.of();
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter((value) -> !value.isBlank())
                .map(Integer::parseInt)
                .collect(Collectors.toSet());
    }

    public void markDeleted() {
        this.deletedAt = LocalDateTime.now();
        this.enabled = false;
    }
}
