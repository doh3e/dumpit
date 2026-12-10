package com.dumpit.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "tasks")
@Getter
@NoArgsConstructor
public class Task {

    public enum Status { TODO, IN_PROGRESS, DONE, CANCELLED }
    public enum SyncSource { LOCAL, GOOGLE }
    public enum Category { WORK, STUDY, APPOINTMENT, CHORE, ROUTINE, HEALTH, HOBBY, OTHER }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "task_id")
    private UUID taskId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_task_id")
    @Setter
    private Task parentTask;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "dump_id")
    @Setter
    private BrainDump brainDump;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "routine_id")
    @Setter
    private Routine routine;

    @Column(name = "routine_id", insertable = false, updatable = false)
    private UUID routineId;

    @Setter
    private LocalDate routineScheduledDate;

    @Column(nullable = false, columnDefinition = "TEXT")
    @Setter
    private String title;

    @Setter
    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "sticker_code", length = 64)
    @Setter
    private String stickerCode;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Setter
    private Status status = Status.TODO;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Setter
    private Category category = Category.OTHER;

    @Setter
    private LocalDateTime deadline;

    @Setter
    private LocalDateTime startTime;

    @Setter
    private LocalDateTime endTime;

    @Setter
    private Integer estimatedMinutes;

    @Column(nullable = false)
    @Setter
    private Integer bufferMinutes = 0;

    @Column(nullable = false)
    @Setter
    private Boolean isLocked = false;

    @Setter
    private Double aiPriorityScore;

    // null이면 AI 점수 사용
    @Setter
    private Double userPriorityScore;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Setter
    private SyncSource syncSource = SyncSource.LOCAL;

    @Setter
    private String externalEventId;

    @Setter
    private LocalDateTime completedAt;

    // 완료 시 실제 지급한 코인 — 해제·삭제 시 이 금액만 회수한다 (재계산 금지: 마감/우선순위가 바뀌면 금액이 달라짐)
    @Column(nullable = false)
    @Setter
    private Integer coinsGranted = 0;

    @CreationTimestamp
    private LocalDateTime createdAt;

    @UpdateTimestamp
    private LocalDateTime updatedAt;

    @Setter
    private LocalDateTime deletedAt;

    public Double getEffectivePriority() {
        return userPriorityScore != null ? userPriorityScore : aiPriorityScore;
    }

    public static Task of(User user, String title, String description,
                           LocalDateTime deadline, Integer estimatedMinutes) {
        Task task = new Task();
        task.user = user;
        task.title = title;
        task.description = description;
        task.deadline = deadline;
        task.estimatedMinutes = estimatedMinutes;
        return task;
    }
}
