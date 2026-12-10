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

    @Test fun 집중_시작_반분_뒤에는_시작_한_분에_깨우지_않는_틱() {
        assertEquals(WidgetTick(t0 + min, false), nextWidgetTick(snap(), t0 + 30_000))
    }

    @Test fun 시작_순간과_직전_밀리초는_같은_분() {
        assertEquals(WidgetTick(t0 + min, false), nextWidgetTick(snap(), t0))
        assertEquals(WidgetTick(t0 + min, false), nextWidgetTick(snap(), t0 + 59_999))
        assertEquals(WidgetTick(t0 + 2 * min, false), nextWidgetTick(snap(), t0 + min))
    }

    @Test fun 경계가_분_틱보다_가까우면_깨우는_알람() {
        val s = snap(phases = listOf(PomodoroPhase("FOCUS", 0, false, t0, t0 + 90_000)))
        assertEquals(WidgetTick(t0 + 90_000, true), nextWidgetTick(s, t0 + 70_000))
    }

    @Test fun 분_틱이_경계와_겹치면_깨우는_알람() {
        assertEquals(WidgetTick(t0 + 25 * min, true), nextWidgetTick(snap(), t0 + 24 * min + 10_000))
    }

    @Test fun 휴식_페이즈에서도_분_틱() {
        assertEquals(WidgetTick(t0 + 26 * min, false), nextWidgetTick(snap(), t0 + 25 * min + 20_000))
    }

    @Test fun 일시정지_완료_없음은_틱이_없다() {
        assertNull(nextWidgetTick(snap(pausedAt = t0 + 1_000), t0 + 30_000))
        assertNull(nextWidgetTick(snap(done = true), t0 + 30_000))
        assertNull(nextWidgetTick(snap(), t0 + 40 * min))
        assertNull(nextWidgetTick(null, t0))
    }

    @Test fun 현재_페이즈가_없으면_틱이_없다() {
        val s = snap(focusTotal = null, phases = listOf(PomodoroPhase("FOCUS", 0, false, t0 + 10 * min, t0 + 20 * min)))
        assertNull(nextWidgetTick(s, t0))
    }
}
