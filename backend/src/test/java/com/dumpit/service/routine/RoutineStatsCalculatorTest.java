package com.dumpit.service.routine;

import com.dumpit.dto.RoutineStatsResponse;
import com.dumpit.dto.RoutineStatsResponse.RoutineRow;
import com.dumpit.service.routine.RoutineStatsCalculator.Occurrence;
import com.dumpit.service.routine.RoutineStatsCalculator.Period;
import com.dumpit.service.routine.RoutineStatsCalculator.RoutineInfo;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static com.dumpit.service.routine.RoutineStatsCalculator.Outcome.EXCLUDED;
import static com.dumpit.service.routine.RoutineStatsCalculator.Outcome.FAILURE;
import static com.dumpit.service.routine.RoutineStatsCalculator.Outcome.SUCCESS;
import static com.dumpit.service.routine.RoutineStatsCalculator.aggregate;
import static com.dumpit.service.routine.RoutineStatsCalculator.classify;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class RoutineStatsCalculatorTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 8, 12, 0);
    private static final LocalDate TODAY = NOW.toLocalDate();
    private static final LocalDateTime FUTURE_DEADLINE = LocalDateTime.of(2026, 12, 8, 23, 0);
    private static final LocalDateTime PAST_DEADLINE = LocalDateTime.of(2026, 12, 8, 10, 0);

    // ---------- classify ----------

    @Test
    void 완료는_성공이고_완료후_삭제해도_성공이다() {
        assertThat(classify("DONE", null, PAST_DEADLINE, TODAY, NOW)).isEqualTo(SUCCESS);
        assertThat(classify("DONE", NOW.minusHours(1), FUTURE_DEADLINE, TODAY, NOW)).isEqualTo(SUCCESS);
    }

    @Test
    void 미완료는_마감이_지났으면_실패_아직이면_제외다() {
        assertThat(classify("TODO", null, PAST_DEADLINE, TODAY, NOW)).isEqualTo(FAILURE);
        assertThat(classify("TODO", null, FUTURE_DEADLINE, TODAY, NOW)).isEqualTo(EXCLUDED);
    }

    @Test
    void 미완료_삭제는_마감전이어도_실패이고_취소는_마감기준을_따른다() {
        assertThat(classify("TODO", NOW.minusHours(1), FUTURE_DEADLINE, TODAY, NOW)).isEqualTo(FAILURE);
        assertThat(classify("CANCELLED", null, FUTURE_DEADLINE, TODAY, NOW)).isEqualTo(EXCLUDED);
        assertThat(classify("CANCELLED", null, PAST_DEADLINE, TODAY, NOW)).isEqualTo(FAILURE);
    }

    @Test
    void 마감이_없으면_회차날짜가_오늘보다_이전일때만_실패다() {
        assertThat(classify("TODO", null, null, TODAY.minusDays(1), NOW)).isEqualTo(FAILURE);
        assertThat(classify("TODO", null, null, TODAY, NOW)).isEqualTo(EXCLUDED);
        assertThat(classify("IN_PROGRESS", null, null, TODAY.minusDays(1), NOW)).isEqualTo(FAILURE);
    }

    // ---------- aggregate ----------

    private static final UUID R1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID R2 = UUID.fromString("00000000-0000-0000-0000-000000000002");
    private static final UUID R3 = UUID.fromString("00000000-0000-0000-0000-000000000003");

    private static RoutineInfo routine(UUID id, String name) {
        return new RoutineInfo(id, name, "HEALTH", true);
    }

    private static Occurrence done(UUID routineId, LocalDate date) {
        return new Occurrence(routineId, "DONE", null, null, date, date.atTime(9, 0));
    }

    private static Occurrence missed(UUID routineId, LocalDate date) {
        return new Occurrence(routineId, "TODO", null, null, date, date.atTime(9, 0));
    }

    private static RoutineRow row(RoutineStatsResponse res, UUID routineId) {
        return res.routines().stream().filter(r -> r.routineId().equals(routineId)).findFirst().orElseThrow();
    }

    @Test
    void 기간30일은_오늘부터_29일전_회차까지_포함한다() {
        List<Occurrence> occurrences = List.of(
                done(R1, LocalDate.of(2026, 11, 9)),
                done(R1, LocalDate.of(2026, 11, 8)));

        RoutineStatsResponse last30 = aggregate(List.of(routine(R1, "운동")), occurrences, 2, Period.LAST_30_DAYS, NOW);
        RoutineStatsResponse all = aggregate(List.of(routine(R1, "운동")), occurrences, 2, Period.ALL, NOW);

        assertThat(row(last30, R1).counted()).isEqualTo(1);
        assertThat(row(all, R1).counted()).isEqualTo(2);
    }

    @Test
    void 회차날짜가_없으면_생성일시의_날짜를_쓴다() {
        Occurrence noScheduledInRange = new Occurrence(R1, "DONE", null, null, null, LocalDateTime.of(2026, 11, 9, 8, 0));
        Occurrence noScheduledOutOfRange = new Occurrence(R1, "DONE", null, null, null, LocalDateTime.of(2026, 11, 8, 23, 59));
        // 마감 null 미완료: 생성일이 어제면 실패로 집계된다
        Occurrence noScheduledMissed = new Occurrence(R1, "TODO", null, null, null, LocalDateTime.of(2026, 12, 7, 8, 0));

        RoutineStatsResponse res = aggregate(List.of(routine(R1, "운동")),
                List.of(noScheduledInRange, noScheduledOutOfRange, noScheduledMissed), 0, Period.LAST_30_DAYS, NOW);

        assertThat(row(res, R1).succeeded()).isEqualTo(1);
        assertThat(row(res, R1).counted()).isEqualTo(2);
    }

    @Test
    void 회차별_집계와_성공률을_계산한다() {
        List<Occurrence> occurrences = List.of(
                done(R1, TODAY.minusDays(1)),
                done(R1, TODAY.minusDays(2)),
                done(R1, TODAY.minusDays(3)),
                missed(R1, TODAY.minusDays(4)),
                // 오늘 마감 전 회차는 제외
                new Occurrence(R1, "TODO", null, FUTURE_DEADLINE, TODAY, TODAY.atTime(6, 0)),
                done(R2, TODAY.minusDays(1)),
                missed(R2, TODAY.minusDays(2)));

        RoutineStatsResponse res = aggregate(List.of(routine(R1, "운동"), routine(R2, "독서")),
                occurrences, 4, Period.LAST_30_DAYS, NOW);

        assertThat(row(res, R1).succeeded()).isEqualTo(3);
        assertThat(row(res, R1).counted()).isEqualTo(4);
        assertThat(row(res, R1).successRate()).isCloseTo(0.75, within(1e-9));
        assertThat(row(res, R2).successRate()).isCloseTo(0.5, within(1e-9));
        // 가중 평균: (3+1)/(4+2)
        assertThat(res.periodSuccessRate()).isCloseTo(4.0 / 6.0, within(1e-9));
        assertThat(res.totalCompleted()).isEqualTo(4);
    }

    @Test
    void 회차가_없으면_성공률은_null이다() {
        RoutineStatsResponse res = aggregate(List.of(routine(R1, "운동")),
                List.of(new Occurrence(R1, "TODO", null, FUTURE_DEADLINE, TODAY, TODAY.atTime(6, 0))),
                0, Period.LAST_30_DAYS, NOW);

        assertThat(row(res, R1).counted()).isZero();
        assertThat(row(res, R1).successRate()).isNull();
        assertThat(res.periodSuccessRate()).isNull();
    }

    @Test
    void 루틴이_없어도_빈_목록과_null_성공률을_돌려준다() {
        RoutineStatsResponse res = aggregate(List.of(), List.of(), 7, Period.ALL, NOW);

        assertThat(res.routines()).isEmpty();
        assertThat(res.periodSuccessRate()).isNull();
        assertThat(res.totalCompleted()).isEqualTo(7);
    }

    @Test
    void 목록에_없는_루틴의_회차는_성공률에_섞이지_않는다() {
        RoutineStatsResponse res = aggregate(List.of(routine(R1, "운동")),
                List.of(done(R1, TODAY.minusDays(1)), missed(R2, TODAY.minusDays(1))),
                1, Period.ALL, NOW);

        assertThat(res.routines()).extracting(RoutineRow::routineId).containsExactly(R1);
        assertThat(res.periodSuccessRate()).isCloseTo(1.0, within(1e-9));
    }

    @Test
    void 루틴_정보를_행에_그대로_싣는다() {
        RoutineInfo off = new RoutineInfo(R1, "명상", null, false);

        RoutineRow r = aggregate(List.of(off), List.of(), 0, Period.ALL, NOW).routines().get(0);

        assertThat(r.name()).isEqualTo("명상");
        assertThat(r.category()).isNull();
        assertThat(r.enabled()).isFalse();
    }

    @Test
    void 정렬은_회차있는_루틴_먼저_성공률_내림차순_동률은_이름순이다() {
        UUID r4 = UUID.fromString("00000000-0000-0000-0000-000000000004");
        List<RoutineInfo> routines = new ArrayList<>(List.of(
                routine(R1, "회차없음"),
                routine(R2, "나반타"),
                routine(R3, "가반타"),
                routine(r4, "만점")));
        List<Occurrence> occurrences = List.of(
                done(R2, TODAY.minusDays(1)), missed(R2, TODAY.minusDays(2)),
                done(R3, TODAY.minusDays(1)), missed(R3, TODAY.minusDays(2)),
                done(r4, TODAY.minusDays(1)));

        RoutineStatsResponse res = aggregate(routines, occurrences, 3, Period.ALL, NOW);

        assertThat(res.routines()).extracting(RoutineRow::name)
                .containsExactly("만점", "가반타", "나반타", "회차없음");
    }

    // ---------- period ----------

    @Test
    void 기간_파라미터는_30d와_all만_허용한다() {
        assertThat(Period.fromParam("30d")).contains(Period.LAST_30_DAYS);
        assertThat(Period.fromParam("all")).contains(Period.ALL);
        assertThat(Period.fromParam("7d")).isEmpty();
        assertThat(Period.fromParam(null)).isEmpty();
    }
}
