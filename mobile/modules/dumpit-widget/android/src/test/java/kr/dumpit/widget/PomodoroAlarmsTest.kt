package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PomodoroAlarmsTest {
    private val t0 = 1_000_000L
    private val min = 60_000L

    private fun snap(
        pausedAt: Long? = null, done: Boolean = false, focusTotal: Int? = 2,
        phases: List<PomodoroPhase> = listOf(
            PomodoroPhase("FOCUS", 0, false, t0, t0 + 25 * min),
            PomodoroPhase("BREAK", 0, false, t0 + 25 * min, t0 + 30 * min),
        ),
    ) = PomodoroSnapshot(
        taskId = "t1", taskTitle = "그림", pausedAt = pausedAt, remainingSecAtPause = null, done = done,
        phases = phases, phaseDone = 0, phaseTotal = 4, focusDone = 0, focusTotal = focusTotal,
    )

    /** 뽀모도로 위젯이 있을 때 */
    private fun tick(s: PomodoroSnapshot?, now: Long) = nextWidgetTick(s, now, minuteTicks = true)

    /** 오늘 위젯만 있을 때 */
    private fun todayOnlyTick(s: PomodoroSnapshot?, now: Long) = nextWidgetTick(s, now, minuteTicks = false)

    @Test fun 집중_시작_반분_뒤에는_시작_한_분에_깨우지_않는_틱() {
        assertEquals(WidgetTick(t0 + min, false), tick(snap(), t0 + 30_000))
    }

    @Test fun 시작_순간과_직전_밀리초는_같은_분() {
        assertEquals(WidgetTick(t0 + min, false), tick(snap(), t0))
        assertEquals(WidgetTick(t0 + min, false), tick(snap(), t0 + 59_999))
        assertEquals(WidgetTick(t0 + 2 * min, false), tick(snap(), t0 + min))
    }

    @Test fun 경계가_분_틱보다_가까우면_깨우는_알람() {
        val s = snap(phases = listOf(PomodoroPhase("FOCUS", 0, false, t0, t0 + 90_000)))
        assertEquals(WidgetTick(t0 + 90_000, true), tick(s, t0 + 70_000))
    }

    @Test fun 분_틱이_경계와_겹치면_깨우는_알람() {
        assertEquals(WidgetTick(t0 + 25 * min, true), tick(snap(), t0 + 24 * min + 10_000))
    }

    @Test fun 휴식_페이즈에서도_분_틱() {
        assertEquals(WidgetTick(t0 + 26 * min, false), tick(snap(), t0 + 25 * min + 20_000))
    }

    @Test fun 일시정지_완료_없음은_틱이_없다() {
        assertNull(tick(snap(pausedAt = t0 + 1_000), t0 + 30_000))
        assertNull(tick(snap(done = true), t0 + 30_000))
        assertNull(tick(snap(), t0 + 40 * min))
        assertNull(tick(null, t0))
    }

    @Test fun 현재_페이즈가_없으면_틱이_없다() {
        val s = snap(focusTotal = null, phases = listOf(PomodoroPhase("FOCUS", 0, false, t0 + 10 * min, t0 + 20 * min)))
        assertNull(tick(s, t0))
    }

    @Test fun 오늘_위젯만_있으면_1분_틱_없이_페이즈_경계만_깨운다() {
        assertEquals(WidgetTick(t0 + 25 * min, true), todayOnlyTick(snap(), t0))
        assertEquals(WidgetTick(t0 + 25 * min, true), todayOnlyTick(snap(), t0 + 30_000))
        assertEquals(WidgetTick(t0 + 30 * min, true), todayOnlyTick(snap(), t0 + 25 * min + 20_000))
    }

    @Test fun 오늘_위젯만_있어도_일시정지_완료_없음은_틱이_없다() {
        assertNull(todayOnlyTick(snap(pausedAt = t0 + 1_000), t0 + 30_000))
        assertNull(todayOnlyTick(snap(done = true), t0 + 30_000))
        assertNull(todayOnlyTick(snap(), t0 + 40 * min))
        assertNull(todayOnlyTick(null, t0))
    }
}
