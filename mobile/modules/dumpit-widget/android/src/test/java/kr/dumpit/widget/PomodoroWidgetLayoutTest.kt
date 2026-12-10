package kr.dumpit.widget

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PomodoroWidgetLayoutTest {
    private val t0 = 1_000_000L
    private val min = 60_000L
    private val sec = 1_000L

    private fun size(width: Float, height: Float) = DpSize(width.dp, height.dp)

    /** 25분 집중·5분 휴식, 집중 sets번 — engine.ts timeline과 같은 순서 */
    private fun timeline(sets: Int): List<PomodoroPhase> {
        val phases = mutableListOf<PomodoroPhase>()
        var cursor = t0
        for (i in 1..sets) {
            phases += PomodoroPhase("FOCUS", i, false, cursor, cursor + 25 * min)
            cursor += 25 * min
            if (i == sets) break
            phases += PomodoroPhase("BREAK", i, false, cursor, cursor + 5 * min)
            cursor += 5 * min
        }
        return phases
    }

    private fun session(
        phases: List<PomodoroPhase> = timeline(4),
        focusTotal: Int? = 4,
        pausedAt: Long? = null,
        remainingSecAtPause: Long? = null,
        done: Boolean = false,
        taskTitle: String? = "발표 자료 만들기",
    ) = PomodoroSnapshot(
        taskId = "t1", taskTitle = taskTitle, pausedAt = pausedAt, remainingSecAtPause = remainingSecAtPause,
        done = done, phases = phases, phaseDone = 0, phaseTotal = focusTotal?.let { it * 2 - 1 },
        focusDone = 0, focusTotal = focusTotal,
    )

    private val idle = PomodoroIdle(25, 1)
    private val focus2 = timeline(4)[2]
    private val break2 = timeline(4)[3]

    @Test
    fun `pomodoroLayoutFor는 세로·넓은·작은 순서로 맞는 첫 단계를 고른다`() {
        assertEquals(PomodoroLayout.Tall, pomodoroLayoutFor(size(180f, 260f)))
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(size(250f, 170f)))
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(size(320f, 170f)))
        assertEquals(PomodoroLayout.Tall, pomodoroLayoutFor(size(250f, 258f)))
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(size(200f, 224f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(180f, 170f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(163f, 214f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(164f, 213f)))
    }

    @Test
    fun `단계 높이 경계는 시안 블록 높이 합이다`() {
        listOf(PomodoroLayout.Tall, PomodoroLayout.Wide, PomodoroLayout.Compact).forEach { layout ->
            val h = pomodoroContentHeight(layout)
            val w = pomodoroMinWidth(layout)
            assertEquals(layout, pomodoroLayoutFor(DpSize(w, h)))
            assertTrue(layout.name, pomodoroLayoutFor(DpSize(w, h - 1.dp)) != layout)
            assertTrue(layout.name, pomodoroLayoutFor(DpSize(w - 1.dp, h)) != layout)
        }
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(size(250f, 163f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(250f, 162f)))
    }

    @Test
    fun `시안 높이 합`() {
        val tall = POMO_TOP_H + pomoPickHeight(2) + POMO_TIME_TOP + POMO_TIME_H +
            POMO_BAR_TOP + POMO_BAR_H + POMO_BAR_LABEL_H + POMO_BAR_BOTTOM + POMO_BTN_H + POMO_PAD_BOTTOM
        assertEquals(tall, pomodoroContentHeight(PomodoroLayout.Tall))
        assertTrue(tall <= POMO_MOCK_TALL.height)

        val wide = POMO_TOP_H + pomoPickHeight(1) + POMO_WIDE_ROW_TOP + POMO_BTN_H + POMO_PAD_BOTTOM
        assertEquals(wide, pomodoroContentHeight(PomodoroLayout.Wide))
        assertTrue(wide <= POMO_MOCK_WIDE.height)

        val compact = tall - POMO_TIME_TOP - POMO_TIME_H
        assertEquals(compact, pomodoroContentHeight(PomodoroLayout.Compact))
    }

    @Test
    fun `집중할 일 칸은 틀과 안쪽 여백, 글자 줄로 이루어진다`() {
        val chrome = POMO_PICK_TOP + POMO_PICK_FRAME * 2 + POMO_PICK_PAD_TOP + POMO_PICK_PAD_BOTTOM +
            POMO_PICK_LABEL_H + POMO_PICK_LINE_GAP
        assertEquals(chrome + POMO_PICK_VALUE_LINE_H * 2, pomoPickHeight(2))
        assertEquals(chrome + POMO_PICK_VALUE_LINE_H, pomoPickHeight(1))
        // 칸 전체가 누르는 곳이다 — 한 줄(넓은 변형)도 48 이상
        assertTrue(pomoPickHeight(1) - POMO_PICK_TOP >= WIDGET_TOUCH_SIZE)
    }

    @Test
    fun `재생바 이미지 높이 상수는 BarGeometry 높이와 같다`() {
        assertEquals(POMO_BAR_H.value.toInt(), barGeometry(226, 1f, 0.5f).heightPx)
    }

    @Test
    fun `넓은 변형 가로는 버튼 셋과 사이를 빼고도 재생바 40 이상이 판 안쪽에 들어간다`() {
        val inner = POMO_MOCK_WIDE.width - POMO_PAD_H * 2
        val buttons = POMO_SIDE_BTN_W_NARROW * 2 + POMO_PLAY + POMO_WIDE_BTN_GAP * 2 + POMO_WIDE_BAR_GAP
        assertEquals((inner - buttons).value, pomoWideBarWidthDp(inner.value), 0.001f)
        assertTrue(pomoWideBarWidthDp(inner.value) >= 40f)
    }

    @Test
    fun `누르는 칸은 48이 기본이고 넓은·작은 변형의 그만·설정 칸만 계획이 정한 44다`() {
        assertEquals(48.dp, WIDGET_TOUCH_SIZE)
        assertEquals(WIDGET_TOUCH_SIZE, pomoSideButtonWidth(PomodoroLayout.Tall))
        assertEquals(44.dp, pomoSideButtonWidth(PomodoroLayout.Wide))
        assertEquals(44.dp, pomoSideButtonWidth(PomodoroLayout.Compact))
        assertEquals(52.dp, POMO_BTN_H)
        assertTrue(POMO_PLAY >= WIDGET_TOUCH_SIZE)
        // 작은 변형 최소 폭은 버튼 줄이 정한다
        assertEquals(
            POMO_PAD_H * 2 + POMO_SIDE_BTN_W_NARROW * 2 + POMO_PLAY,
            pomodoroMinWidth(PomodoroLayout.Compact),
        )
    }

    @Test
    fun `대기는 설정한 집중 시간과 세트 수를 보인다`() {
        val v = pomodoroView(null, PomodoroIdle(50, 4), t0)
        assertEquals(PomoKind.Idle, v.kind)
        assertEquals("FOCUS 1/4", v.modeLabel)
        assertEquals(3000L, v.totalSec)
        assertEquals(3000L, v.remainingSec)
        assertEquals(0L, v.elapsedSec)
        assertEquals(0f, v.fraction, 0f)
        assertNull(v.taskTitle)
        assertEquals(false, v.breakBand)
    }

    @Test
    fun `무한 세트 대기는 분모 없이 FOCUS 1`() {
        assertEquals("FOCUS 1", pomodoroView(null, PomodoroIdle(25, 0), t0).modeLabel)
    }

    @Test
    fun `집중 중에는 회차와 지난·남은 시간, 진행률을 그리는 시각으로 계산한다`() {
        val v = pomodoroView(session(), idle, focus2.startsAt + 12 * min + 47 * sec)
        assertEquals(PomoKind.Focus, v.kind)
        assertEquals("FOCUS 2/4", v.modeLabel)
        assertEquals(1500L, v.totalSec)
        assertEquals(767L, v.elapsedSec)
        assertEquals(733L, v.remainingSec)
        assertEquals(0.5113f, v.fraction, 0.001f)
        assertEquals(focus2, v.phase)
        assertEquals("발표 자료 만들기", v.taskTitle)
        assertEquals(false, v.breakBand)
    }

    @Test
    fun `재생바 위치는 그리는 시각을 따라 움직인다`() {
        val a = pomodoroView(session(), idle, focus2.startsAt + 5 * min)
        val b = pomodoroView(session(), idle, focus2.startsAt + 6 * min)
        assertTrue(b.fraction > a.fraction)
        assertEquals(a.elapsedSec + 60, b.elapsedSec)
    }

    @Test
    fun `휴식 중에는 BREAK 회차와 휴식 띠`() {
        val v = pomodoroView(session(), idle, break2.startsAt + 100 * sec)
        assertEquals(PomoKind.Break, v.kind)
        assertEquals("BREAK 2/4", v.modeLabel)
        assertEquals(true, v.breakBand)
        assertEquals(300L, v.totalSec)
        assertEquals(100L, v.elapsedSec)
    }

    @Test
    fun `일시정지는 멈춘 시각에 고정되고 그리는 시각이 지나도 같다`() {
        val pausedAt = focus2.startsAt + 12 * min + 47 * sec
        val s = session(phases = timeline(4).drop(2), pausedAt = pausedAt, remainingSecAtPause = 733)
        val v = pomodoroView(s, idle, pausedAt + 1 * min)
        assertEquals(PomoKind.Paused, v.kind)
        assertEquals("PAUSE", v.modeLabel)
        assertEquals(767L, v.elapsedSec)
        assertEquals(733L, v.remainingSec)
        assertEquals(1500L, v.totalSec)
        assertEquals(false, v.breakBand)
        assertEquals(v, pomodoroView(s, idle, pausedAt + 11 * min))
    }

    @Test
    fun `남은 초가 없는 옛 일시정지는 멈춘 시각으로 남은 시간을 잰다`() {
        val pausedAt = focus2.startsAt + 12 * min + 47 * sec
        val v = pomodoroView(session(phases = timeline(4).drop(2), pausedAt = pausedAt), idle, pausedAt + 5 * min)
        assertEquals(733L, v.remainingSec)
        assertEquals(767L, v.elapsedSec)
    }

    @Test
    fun `휴식 중 일시정지는 휴식 띠를 유지한다`() {
        val pausedAt = break2.startsAt + 100 * sec
        val s = session(phases = timeline(4).drop(3), pausedAt = pausedAt, remainingSecAtPause = 200)
        val v = pomodoroView(s, idle, pausedAt + 30 * min)
        assertEquals(PomoKind.Paused, v.kind)
        assertEquals("PAUSE", v.modeLabel)
        assertEquals(true, v.breakBand)
        assertEquals(100L, v.elapsedSec)
    }

    @Test
    fun `무한 세트는 분모 없이 회차만 보인다`() {
        val phases = timeline(6)
        val focus3 = phases[4]
        val v = pomodoroView(session(phases = phases, focusTotal = null), idle, focus3.startsAt + 1 * min)
        assertEquals("FOCUS 3", v.modeLabel)
    }

    @Test
    fun `회차는 전체 세트 수를 넘지 않게 묶는다`() {
        val phases = timeline(4)
        val v = pomodoroView(session(phases = phases, focusTotal = 2), idle, phases[4].startsAt + 1 * min)
        assertEquals("FOCUS 2/2", v.modeLabel)
    }

    @Test
    fun `마지막 페이즈가 지난 유한 세션은 완료다`() {
        val last = timeline(4).last()
        val v = pomodoroView(session(), idle, last.endsAt + 1 * min)
        assertEquals(PomoKind.Done, v.kind)
        assertEquals("DONE", v.modeLabel)
        assertEquals(1f, v.fraction, 0f)
        assertEquals(0L, v.remainingSec)
        assertEquals(1500L, v.totalSec)
        assertEquals(1500L, v.elapsedSec)
        assertNull(v.phase)
    }

    @Test
    fun `완료 표시로 온 세션은 남은 페이즈가 없어도 완료다`() {
        val v = pomodoroView(session(phases = emptyList(), done = true), idle, t0)
        assertEquals(PomoKind.Done, v.kind)
        assertEquals(1f, v.fraction, 0f)
        assertEquals(0L, v.totalSec)
        assertEquals(0L, v.remainingSec)
    }

    @Test
    fun `지금 페이즈가 없는 무한 세션은 대기로 그린다`() {
        val phases = timeline(2)
        val v = pomodoroView(session(phases = phases, focusTotal = null), idle, phases.last().endsAt + 1 * min)
        assertEquals(PomoKind.Idle, v.kind)
        assertEquals("FOCUS 1/1", v.modeLabel)
    }

    @Test
    fun `버튼은 상태마다 그림·동작·이름이 정해져 있다`() {
        fun buttons(kind: PomoKind) = pomodoroButtons(pomodoroView(null, idle, t0).copy(kind = kind))
        assertEquals(PomodoroButtons(false, "w_i_play", "start", null, "시작"), buttons(PomoKind.Idle))
        assertEquals(PomodoroButtons(true, "w_i_pause", "pause", null, "일시정지"), buttons(PomoKind.Focus))
        assertEquals(PomodoroButtons(true, "w_i_pause", "pause", null, "일시정지"), buttons(PomoKind.Break))
        assertEquals(PomodoroButtons(true, "w_i_play", "resume", null, "다시 시작"), buttons(PomoKind.Paused))
        assertEquals(PomodoroButtons(true, "w_i_play", null, DEEPLINK_POMODORO, "뽀모도로 열기"), buttons(PomoKind.Done))
    }

    @Test
    fun `앱 시트를 여는 딥링크는 고정값이다`() {
        assertEquals("dumpit:///pomodoro?sheet=task", DEEPLINK_POMODORO_TASK)
        assertEquals("dumpit:///pomodoro?sheet=settings", DEEPLINK_POMODORO_SETTINGS)
    }

    @Test
    fun `집중할 일 칸 읽기 이름은 값과 동작이다`() {
        val running = pomodoroView(session(), idle, focus2.startsAt + 1 * min)
        assertEquals("집중할 일 발표 자료 만들기, 앱에서 고르기", pickerDescription(running))
        assertEquals("집중할 일 선택 안 함, 앱에서 고르기", pickerDescription(pomodoroView(null, idle, t0)))
    }

    @Test
    fun `모드 글자는 둥근모 글자 집합 안이다`() {
        val labels = mutableListOf<String>()
        listOf(0, 1, 4, 12).forEach { n -> labels += pomodoroView(null, PomodoroIdle(25, n), t0).modeLabel }
        val long = timeline(12)
        long.forEach { phase ->
            labels += pomodoroView(session(phases = long, focusTotal = 12), idle, phase.startsAt + 1 * min).modeLabel
            labels += pomodoroView(session(phases = long, focusTotal = null), idle, phase.startsAt + 1 * min).modeLabel
        }
        labels += pomodoroView(session(pausedAt = t0 + 1 * min), idle, t0).modeLabel
        labels += pomodoroView(session(), idle, long.last().endsAt).modeLabel
        assertTrue(labels.containsAll(listOf("FOCUS 1", "FOCUS 12/12", "BREAK 11/12", "PAUSE", "DONE")))
        labels.forEach { label -> assertTrue(label, label.all { it in WidgetAssets.DGM_ADVANCE }) }
    }

    @Test
    fun `시간 글자는 웹 mmss처럼 분을 두 자리 이상으로 쓴다`() {
        assertEquals("00:00", mmss(0))
        assertEquals("12:13", mmss(733))
        assertEquals("25:00", mmss(1500))
        assertEquals("120:00", mmss(7200))
        assertEquals("00:00", mmss(-3))
    }

    @Test
    fun `Chronometer 기준 시각은 목표 시각을 elapsedRealtime 시간대로 옮긴 값이다`() {
        val now = focus2.startsAt + 12 * min + 47 * sec
        val elapsedNow = 5_000_000L
        // 카운트다운은 페이즈 끝에서 0, 카운트업은 페이즈 시작에서 0
        assertEquals(elapsedNow + 733 * sec, chronometerBase(focus2.endsAt, now, elapsedNow))
        assertEquals(elapsedNow - 767 * sec, chronometerBase(focus2.startsAt, now, elapsedNow))
    }
}
