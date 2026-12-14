package com.dumpit.repository;

import com.dumpit.entity.BrainDump;
import com.dumpit.entity.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BrainDumpRepository extends JpaRepository<BrainDump, UUID> {

    long countByUser(User user);

    long countByUserAndDeletedAtIsNull(User user);

    // 확정된 브레인덤프 수 — v2는 CONFIRMED, 구 경로(stage IS NULL)는 ANALYZED 기준
    @Query("""
        SELECT COUNT(b) FROM BrainDump b
        WHERE b.user = :user
          AND b.deletedAt IS NULL
          AND (b.stage = 'CONFIRMED' OR (b.stage IS NULL AND b.status = 'ANALYZED'))
    """)
    long countConfirmedByUser(@Param("user") User user);

    long countByCreatedAtGreaterThanEqual(LocalDateTime since);

    List<BrainDump> findByUserAndDeletedAtIsNull(User user);

    @EntityGraph(attributePaths = "user")
    Optional<BrainDump> findWithUserByDumpId(UUID dumpId);

    Optional<BrainDump> findByUserAndClientRequestId(User user, UUID clientRequestId);

    // extract 상태 기계(설계 §4.3). 선점 토큰은 extract_started_at이다 — EXTRACTING을 떠나는 모든 UPDATE가
    // stage = 'EXTRACTING'을 조건으로 걸어서, 시도 2의 실패 환불은 markExtractFailed·failStaleExhausted 중 한쪽에서만 난다.
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(nativeQuery = true, value = """
        UPDATE brain_dumps
        SET stage = 'EXTRACTING', extract_attempts = extract_attempts + 1, extract_started_at = :now
        WHERE dump_id = :id AND extract_attempts < 2
          AND (stage IN ('CLASSIFIED', 'EXTRACT_FAILED')
               OR (stage = 'EXTRACTING' AND extract_started_at < :staleBefore))
    """)
    int claimExtract(@Param("id") UUID id, @Param("now") LocalDateTime now,
                     @Param("staleBefore") LocalDateTime staleBefore);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(nativeQuery = true, value = """
        UPDATE brain_dumps SET stage = 'EXTRACT_FAILED'
        WHERE dump_id = :id AND stage = 'EXTRACTING' AND extract_attempts >= 2
          AND extract_started_at < :staleBefore
    """)
    int failStaleExhausted(@Param("id") UUID id, @Param("staleBefore") LocalDateTime staleBefore);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(nativeQuery = true, value = """
        UPDATE brain_dumps SET stage = 'EXTRACT_FAILED'
        WHERE dump_id = :id AND stage = 'EXTRACTING' AND extract_started_at = :token
    """)
    int markExtractFailed(@Param("id") UUID id, @Param("token") LocalDateTime token);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(nativeQuery = true, value = """
        UPDATE brain_dumps SET stage = 'EXTRACTED', items = CAST(:itemsJson AS jsonb)
        WHERE dump_id = :id AND stage = 'EXTRACTING' AND extract_started_at = :token
    """)
    int saveExtracted(@Param("id") UUID id, @Param("token") LocalDateTime token,
                      @Param("itemsJson") String itemsJson);

    @Query("select b.extractAttempts from BrainDump b where b.dumpId = :id")
    int findExtractAttempts(@Param("id") UUID id);

    // 확정은 이 조건부 UPDATE로 한 번만 된다. 확정 트랜잭션 안에서만 불러야 항목 검증·저장이 실패할 때 단계도 함께 되돌아간다.
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional(propagation = Propagation.MANDATORY)
    @Query(nativeQuery = true, value = """
        UPDATE brain_dumps SET stage = 'CONFIRMED'
        WHERE dump_id = :id AND stage = 'EXTRACTED'
    """)
    int markConfirmed(@Param("id") UUID id);

    @Query("select b.stage from BrainDump b where b.dumpId = :id")
    BrainDump.Stage findStage(@Param("id") UUID id);

    // Admin 유저 목록에서 유저당 1쿼리씩 도는 N+1을 피하기 위한 집계 쿼리 — AdminUserController 참고
    @Query("""
        SELECT b.user.userId, COUNT(b) FROM BrainDump b
        WHERE b.deletedAt IS NULL
        GROUP BY b.user.userId
    """)
    List<Object[]> countActiveGroupedByUser();

    // 원문(rawText)은 건드리지 않는다 — 유예 기간 안에 복구하면 그대로 돌려줘야 한다.
    @Modifying
    @Query("""
        UPDATE BrainDump b
        SET b.deletedAt = :deletedAt
        WHERE b.user = :user
          AND b.deletedAt IS NULL
    """)
    int softDeleteByUser(@Param("user") User user, @Param("deletedAt") LocalDateTime deletedAt);

    @Modifying
    @Query("""
        UPDATE BrainDump b
        SET b.deletedAt = NULL
        WHERE b.user = :user
          AND b.deletedAt = :deletedAt
    """)
    int restoreByUser(@Param("user") User user, @Param("deletedAt") LocalDateTime deletedAt);

    // tasks보다 반드시 나중에 지워야 한다 — tasks.dump_id가 brain_dumps를 NO ACTION으로 참조한다.
    @Modifying
    @Query("DELETE FROM BrainDump b WHERE b.user = :user")
    int hardDeleteByUser(@Param("user") User user);
}
