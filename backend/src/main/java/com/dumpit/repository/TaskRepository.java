package com.dumpit.repository;

import com.dumpit.entity.Task;
import com.dumpit.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TaskRepository extends JpaRepository<Task, UUID> {

    @Query("""
        SELECT t FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status <> 'CANCELLED'
        ORDER BY
            CASE WHEN t.userPriorityScore IS NOT NULL THEN t.userPriorityScore
                ELSE t.aiPriorityScore END DESC NULLS LAST,
            t.deadline ASC NULLS LAST
    """)
    List<Task> findByUserOrderByPriority(@Param("user") User user);

    @Query("""
        SELECT t FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND (
            t.status NOT IN ('DONE', 'CANCELLED')
            OR (t.status = 'DONE' AND t.completedAt >= :doneSince)
          )
        ORDER BY
            CASE WHEN t.userPriorityScore IS NOT NULL THEN t.userPriorityScore
                ELSE t.aiPriorityScore END DESC NULLS LAST,
            t.deadline ASC NULLS LAST
    """)
    List<Task> findByUserWithRecentDoneOrderByPriority(
            @Param("user") User user,
            @Param("doneSince") LocalDateTime doneSince
    );

    List<Task> findByUserAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(User user, Task.Status status);

    boolean existsByRoutineRoutineIdAndRoutineScheduledDateAndDeletedAtIsNull(UUID routineId, LocalDate routineScheduledDate);

    @Query("""
        SELECT t FROM Task t
        WHERE t.taskId = :taskId
          AND t.deletedAt IS NULL
    """)
    Optional<Task> findActiveById(@Param("taskId") UUID taskId);

    @Modifying
    @Query("""
        UPDATE Task t
        SET t.routine = null
        WHERE t.routine.routineId = :routineId
          AND t.deletedAt IS NULL
    """)
    void clearRoutineReference(@Param("routineId") UUID routineId);

    // 루틴 카테고리 과거 전파 — 삭제된 회차도 루틴 기록 집계에 쓰이므로 deletedAt 조건을 두지 않는다.
    // 벌크 UPDATE 후 영속성 컨텍스트를 비우므로(clearAutomatically) 호출 전 미반영 변경은 먼저 flush한다.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
        UPDATE Task t
        SET t.category = :to
        WHERE t.routine.routineId = :routineId
          AND t.category = :from
    """)
    int updateCategoryForRoutine(@Param("routineId") UUID routineId,
                                 @Param("from") Task.Category from,
                                 @Param("to") Task.Category to);

    interface RoutineOccurrenceView {
        UUID getRoutineId();
        Task.Status getStatus();
        LocalDateTime getDeletedAt();
        LocalDateTime getDeadline();
        LocalDate getRoutineScheduledDate();
        LocalDateTime getCreatedAt();
    }

    // 루틴 성공률 집계용 — 삭제된 회차도 성공(완료 후 삭제)·실패(미완료 삭제)로 집계하므로 t.deletedAt 조건을 두지 않는다.
    @Query("""
        SELECT t.routineId AS routineId, t.status AS status, t.deletedAt AS deletedAt,
               t.deadline AS deadline, t.routineScheduledDate AS routineScheduledDate, t.createdAt AS createdAt
        FROM Task t JOIN t.routine r
        WHERE t.user = :user
          AND r.deletedAt IS NULL
    """)
    List<RoutineOccurrenceView> findOccurrencesOfActiveRoutines(@Param("user") User user);

    // 루틴 총 완수 — 기간·태스크 삭제·루틴 삭제와 무관한 전체 누적
    @Query("""
        SELECT COUNT(t) FROM Task t
        WHERE t.user = :user
          AND t.routineId IS NOT NULL
          AND t.status = 'DONE'
    """)
    long countAllRoutineCompletions(@Param("user") User user);

    // 단일 루틴별 누적 완료 횟수 (업적 판정용)
    @Query("""
        SELECT COUNT(t) FROM Task t
        WHERE t.user = :user
          AND t.routineId IS NOT NULL
          AND t.status = 'DONE'
        GROUP BY t.routineId
    """)
    List<Long> countDoneGroupedByRoutine(@Param("user") User user);

    @Query("""
        SELECT t FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status NOT IN ('DONE', 'CANCELLED')
          AND t.deadline IS NOT NULL
        ORDER BY t.deadline ASC
    """)
    List<Task> findDeadlineIndexCandidates(@Param("user") User user);

    @Query("""
        SELECT t FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status NOT IN ('DONE', 'CANCELLED')
          AND t.deadline IS NOT NULL
          AND t.deadline <= :cutoff
        ORDER BY t.deadline ASC
    """)
    List<Task> findDeadlineNudges(@Param("user") User user, @Param("cutoff") LocalDateTime cutoff);

    long countByUserAndStatusAndDeletedAtIsNull(User user, Task.Status status);

    // 완료 코인 점감 기준 카운트 — 현재 완료 상태인 오늘의 부모 태스크 수.
    // 서브태스크는 지급 0이라 제외. (docs/superpowers/specs/2026-07-14-coin-anti-farming-design.md)
    @Query("""
        SELECT COUNT(t) FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.parentTask IS NULL
          AND t.status = 'DONE'
          AND t.completedAt >= :startOfDay
    """)
    long countCompletedSince(@Param("user") User user, @Param("startOfDay") LocalDateTime startOfDay);

    long countByUserAndDeletedAtIsNull(User user);

    long countByCreatedAtGreaterThanEqual(LocalDateTime since);

    // Admin 유저 목록에서 유저당 1쿼리씩 도는 N+1을 피하기 위한 집계 쿼리 — AdminUserController 참고
    @Query("""
        SELECT t.user.userId, COUNT(t) FROM Task t
        WHERE t.deletedAt IS NULL
        GROUP BY t.user.userId
    """)
    List<Object[]> countActiveGroupedByUser();

    @Query("""
        SELECT t FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status NOT IN ('DONE', 'CANCELLED')
          AND t.deadline IS NOT NULL
          AND t.deadline < :now
        ORDER BY t.deadline ASC
    """)
    List<Task> findOverdueTasks(@Param("user") User user, @Param("now") LocalDateTime now);

    @Query("""
        SELECT t.category, COUNT(t) FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status = 'DONE'
        GROUP BY t.category
    """)
    List<Object[]> countDoneByCategory(@Param("user") User user);

    @Query("""
        SELECT t.completedAt FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status = 'DONE'
          AND t.completedAt >= :since
        ORDER BY t.completedAt DESC
    """)
    List<LocalDateTime> findCompletedAtSince(@Param("user") User user, @Param("since") LocalDateTime since);

    @Query("""
        SELECT t.completedAt FROM Task t
        WHERE t.user = :user
          AND t.deletedAt IS NULL
          AND t.status = 'DONE'
          AND t.completedAt IS NOT NULL
        ORDER BY t.completedAt ASC
    """)
    List<LocalDateTime> findAllCompletedAtAsc(@Param("user") User user);

    @Modifying
    @Query("""
        UPDATE Task t
        SET t.deletedAt = :deletedAt
        WHERE t.user = :user
          AND t.deletedAt IS NULL
    """)
    int softDeleteByUser(@Param("user") User user, @Param("deletedAt") LocalDateTime deletedAt);

    // 탈퇴가 찍은 시각과 정확히 일치하는 행만 되살린다 — 사용자가 직접 지운 태스크는 부활하지 않는다.
    @Modifying
    @Query("""
        UPDATE Task t
        SET t.deletedAt = NULL
        WHERE t.user = :user
          AND t.deletedAt = :deletedAt
    """)
    int restoreByUser(@Param("user") User user, @Param("deletedAt") LocalDateTime deletedAt);

    @Modifying
    @Query("DELETE FROM Task t WHERE t.user = :user")
    int hardDeleteByUser(@Param("user") User user);
}
