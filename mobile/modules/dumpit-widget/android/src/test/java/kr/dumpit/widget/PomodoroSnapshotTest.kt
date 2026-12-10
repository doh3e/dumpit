package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PomodoroSnapshotTest {
    private val t0 = 1_000_000L
    private val min = 60_000L

    private fun json(
        taskId: String? = "t1", pausedAt: Long? = null, extraPhases: String = "",
        focusTotal: Int? = 2,
    ): String {
        val tid = if (taskId == null) "" else """"taskId":"$taskId","""
        val paused = pausedAt?.toString() ?: "null"
        val total = focusTotal?.toString() ?: "null"
        return """{$tid"taskTitle":"그림","pausedAt":$paused,"remainingSecAtPause":null,"done":false,
            "phases":[
              {"kind":"FOCUS","index":0,"long":false,"startsAt":$t0,"endsAt":${t0 + 25 * min}},
              {"kind":"BREAK","index":0,"long":false,"startsAt":${t0 + 25 * min},"endsAt":${t0 + 30 * min}}$extraPhases],
            "phaseDone":0,"phaseTotal":4,"focusDone":0,"focusTotal":$total}"""
    }

    @Test fun 대기_JSON은_설정을_읽고_세션으로는_null() {
        val idle = """{"idle":true,"focusMin":50,"setsTarget":4}"""
        assertEquals(PomodoroIdle(50, 4), PomodoroIdle.from(idle))
        assertNull(PomodoroSnapshot.from(idle))
    }

    @Test fun 대기_기본값은_세션_JSON_깨진_JSON_null에도_적용된다() {
        val d = PomodoroIdle(25, 1)
        assertEquals(d, PomodoroIdle.from(json()))
        assertEquals(d, PomodoroIdle.from("{oops"))
        assertEquals(d, PomodoroIdle.from(null))
    }

    @Test fun 세션_JSON의_taskId를_읽고_옛_JSON은_null() {
        assertEquals("t1", PomodoroSnapshot.from(json())!!.taskId)
        assertNull(PomodoroSnapshot.from(json(taskId = null))!!.taskId)
    }

    @Test fun 세션_JSON의_집중_시간을_읽고_옛_JSON은_null() {
        val withFocusMin = json().replace("\"done\":false,", "\"done\":false,\"focusMin\":50,")
        assertEquals(50, PomodoroSnapshot.from(withFocusMin)!!.focusMin)
        assertNull(PomodoroSnapshot.from(json())!!.focusMin)
    }

    @Test fun 집중_진행_중이면_taskId() {
        assertEquals("t1", focusTaskIdOf(PomodoroSnapshot.from(json()), t0 + 5 * min))
    }

    @Test fun 일시정지면_null() {
        assertNull(focusTaskIdOf(PomodoroSnapshot.from(json(pausedAt = t0 + 5 * min)), t0 + 6 * min))
    }

    @Test fun 휴식이면_null() {
        assertNull(focusTaskIdOf(PomodoroSnapshot.from(json()), t0 + 27 * min))
    }

    @Test fun 마지막_페이즈가_지난_유한_세션이면_null() {
        assertNull(focusTaskIdOf(PomodoroSnapshot.from(json()), t0 + 31 * min))
    }

    @Test fun taskId가_없으면_null() {
        assertNull(focusTaskIdOf(PomodoroSnapshot.from(json(taskId = null)), t0 + 5 * min))
        assertNull(focusTaskIdOf(null, t0))
    }
}
