package kr.dumpit.widget

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import org.json.JSONObject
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
        focusMin: Int? = null,
    ) = PomodoroSnapshot(
        taskId = "t1", taskTitle = taskTitle, pausedAt = pausedAt, remainingSecAtPause = remainingSecAtPause,
        done = done, phases = phases, phaseDone = 0, phaseTotal = focusTotal?.let { it * 2 - 1 },
        focusDone = 0, focusTotal = focusTotal, focusMin = focusMin,
    )

    /** 테스트는 글자 확대를 선형으로 둔다 — 실제 위젯은 TypedValue(안드로이드 14 비선형 확대 포함)로 잰다 */
    private fun plan(width: Float, height: Float, fontScale: Float) = pomodoroPlanFor(
        size(width, height), fontScale,
        pomoLineDp(POMO_PICK_LABEL_SP * fontScale), pomoLineDp(POMO_PICK_TITLE_SP * fontScale),
    )

    private val idle = PomodoroIdle(25, 1)
    private val focus2 = timeline(4)[2]
    private val break2 = timeline(4)[3]

    @Test
    fun `pomodoroLayoutFor는 세로·작은·넓은·작은 넓은 순서로 맞는 첫 단계를 고른다`() {
        assertEquals(PomodoroLayout.Tall, pomodoroLayoutFor(size(180f, 260f)))
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(size(250f, 170f)))
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(size(320f, 170f)))
        assertEquals(PomodoroLayout.Tall, pomodoroLayoutFor(size(250f, 258f)))
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(size(200f, 224f)))
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(size(250f, 224f)))
        assertEquals(PomodoroLayout.WideShort, pomodoroLayoutFor(size(250f, 150f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(180f, 170f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(163f, 214f)))
        assertEquals(PomodoroLayout.ResizeRequired, pomodoroLayoutFor(size(164f, 213f)))
    }

    @Test
    fun `단계 높이 경계는 시안 블록 높이 합이다`() {
        PomodoroLayout.values().filter { it != PomodoroLayout.ResizeRequired }.forEach { layout ->
            val h = pomodoroContentHeight(layout)
            val w = pomodoroMinWidth(layout)
            assertEquals(layout, pomodoroLayoutFor(DpSize(w, h)))
            assertTrue(layout.name, pomodoroLayoutFor(DpSize(w, h - 1.dp)) != layout)
            assertTrue(layout.name, pomodoroLayoutFor(DpSize(w - 1.dp, h)) != layout)
        }
        val wide = pomodoroMinWidth(PomodoroLayout.Wide)
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(DpSize(wide, pomodoroContentHeight(PomodoroLayout.Wide))))
        assertEquals(PomodoroLayout.WideShort, pomodoroLayoutFor(DpSize(wide, pomodoroContentHeight(PomodoroLayout.Wide) - 0.5.dp)))
        assertEquals(PomodoroLayout.WideShort, pomodoroLayoutFor(DpSize(wide, pomodoroContentHeight(PomodoroLayout.WideShort))))
        assertEquals(
            PomodoroLayout.ResizeRequired,
            pomodoroLayoutFor(DpSize(wide, pomodoroContentHeight(PomodoroLayout.WideShort) - 0.5.dp)),
        )
    }

    @Test
    fun `삼성 hsResizeRatio 0_8 실효 크기에도 맞는 단계가 있다`() {
        // 4×2 보고 423×179 → 실효 338×143: 넓은 변형 높이에 못 미쳐 집중할 일 칸을 뺀다
        val wide4x2 = effectiveWidgetSize(size(423f, 179f), 0.8f)
        assertTrue(wide4x2.height < pomodoroContentHeight(PomodoroLayout.Wide))
        assertEquals(PomodoroLayout.WideShort, pomodoroLayoutFor(wide4x2))
        assertEquals(PomodoroPlan(PomodoroLayout.WideShort, 0, false), plan(423f * 0.8f, 179f * 0.8f, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.WideShort, 0, false), plan(423f * 0.8f, 179f * 0.8f, 1.3f))

        // 3×3 보고 약 317×268 → 실효 약 254×214: 세로 높이에는 못 미치고 작은 변형이 든다
        val square3x3 = effectiveWidgetSize(size(317f, 268f), 0.8f)
        assertTrue(square3x3.height < pomodoroContentHeight(PomodoroLayout.Tall))
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(square3x3))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, true), plan(317f * 0.8f, 268f * 0.8f, 1.3f))
    }

    @Test
    fun `작은 변형에 제목 한 줄도 넘치는 큰 글자면 넓은 변형이 들 때 넓은 변형 줄이기로 넘긴다`() {
        val w = 317f * 0.8f
        val h = 268f * 0.8f
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(size(w, h)))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 2, true), plan(w, h, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, true), plan(w, h, 1.3f))
        listOf(1.5f, 2.0f).forEach { scale ->
            val label = pomoLineDp(POMO_PICK_LABEL_SP * scale)
            val title = pomoLineDp(POMO_PICK_TITLE_SP * scale)
            // 작은 변형은 제목 한 줄로도 넘친다
            val compactOneLine = pomodoroContentHeight(PomodoroLayout.Compact) -
                (POMO_PICK_LABEL_H + POMO_PICK_VALUE_LINE_H * 2) + (label + title).dp
            assertTrue("$scale", compactOneLine.value > h)
            // 넓은 변형은 이름 줄까지 든다
            val wideWithLabel = pomodoroContentHeight(PomodoroLayout.Wide) -
                (POMO_PICK_LABEL_H + POMO_PICK_VALUE_LINE_H) + (label + title).dp
            assertTrue("$scale", wideWithLabel.value <= h)
            assertEquals("$scale", PomodoroPlan(PomodoroLayout.Wide, 1, true), plan(w, h, scale))
        }
        // 넓은 변형이 들지 않는 폭은 작은 변형 그대로다
        assertEquals(PomodoroLayout.Compact, plan(200f, h, 2.0f).layout)
    }

    @Test
    fun `작은 넓은 변형은 넓은 변형에서 집중할 일 칸만 뺀 높이이고 재생바 줄은 버튼 줄 안에 든다`() {
        assertEquals(
            POMO_TOP_H + POMO_WIDE_ROW_TOP + POMO_BTN_H + POMO_PAD_BOTTOM,
            pomodoroContentHeight(PomodoroLayout.WideShort),
        )
        assertEquals(
            pomodoroContentHeight(PomodoroLayout.Wide) - pomoPickHeight(1),
            pomodoroContentHeight(PomodoroLayout.WideShort),
        )
        assertEquals(pomodoroMinWidth(PomodoroLayout.Wide), pomodoroMinWidth(PomodoroLayout.WideShort))
        assertTrue(POMO_BAR_H + POMO_BAR_LABEL_H <= POMO_BTN_H)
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
    fun `글자를 키우지 않으면 시안 줄 수 그대로다`() {
        assertEquals(PomodoroPlan(PomodoroLayout.Tall, 2, true), plan(180f, 260f, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 2, true), plan(200f, 224f, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.Wide, 1, true), plan(250f, 170f, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.ResizeRequired, 2, true), plan(180f, 170f, 1.3f))
    }

    @Test
    fun `글자를 키우면 남는 높이가 두 줄을 덮을 때만 제목 두 줄이다`() {
        assertEquals(PomodoroPlan(PomodoroLayout.Tall, 1, true), plan(180f, 260f, 1.3f))
        assertEquals(PomodoroPlan(PomodoroLayout.Tall, 2, true), plan(180f, 320f, 1.3f))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, true), plan(200f, 224f, 1.3f))
        val label = pomoLineDp(POMO_PICK_LABEL_SP * 1.3f)
        val title = pomoLineDp(POMO_PICK_TITLE_SP * 1.3f)
        assertEquals(1, pomoTitleLines(PomodoroLayout.Tall, 260.dp, label, title))
        assertEquals(2, pomoTitleLines(PomodoroLayout.Tall, 320.dp, label, title))
    }

    @Test
    fun `넓은 변형이 들지 않는 작은 변형은 큰 글자에서 이름 줄을 빼고, 그래도 넘치면 크기 안내다`() {
        val w = pomodoroMinWidth(PomodoroLayout.Compact).value
        val h = pomodoroContentHeight(PomodoroLayout.Compact).value
        assertEquals(PomodoroLayout.Compact, pomodoroLayoutFor(size(w, h)))
        // 2.0(선형): 이름 줄이 있으면 214 − 50 + 30.45 + 1 + 37.7 = 233.15 > 214, 빼면 214 − 66 + max(48, 37.7 + 16) = 201.7
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, false), plan(w, h, 2.0f))
        assertEquals(201.7f, pomoCompactNoLabelHeight(pomoLineDp(POMO_PICK_TITLE_SP * 2.0f)).value, 0.001f)
        // 3.0: 이름 줄을 빼도 214 − 66 + 56.55 + 16 = 220.55 > 214
        assertEquals(PomodoroLayout.ResizeRequired, plan(w, h, 3.0f).layout)
        // 100%·1.3은 그대로 이름 줄이 있다
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 2, true), plan(w, h, 1.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, true), plan(w, h, 1.3f))
    }

    @Test
    fun `한 줄도 세로 배치에 들지 않으면 큰 시간을 빼고 작은 변형이다`() {
        assertEquals(PomodoroPlan(PomodoroLayout.Compact, 1, true), plan(180f, 260f, 2.0f))
    }

    @Test
    fun `넓은 변형은 글자를 키워 한 줄 칸이 넘치면 집중할 일 이름 줄을 뺀다`() {
        assertEquals(PomodoroPlan(PomodoroLayout.Wide, 1, false), plan(250f, 170f, 1.3f))
        assertEquals(PomodoroPlan(PomodoroLayout.Wide, 1, true), plan(250f, 200f, 1.3f))
    }

    @Test
    fun `넓은 변형은 이름 줄을 빼고도 칸이 넘치면 작은 넓은 변형이다`() {
        val title = pomoLineDp(POMO_PICK_TITLE_SP * 2.0f)
        val height = pomodoroContentHeight(PomodoroLayout.Wide).value
        assertTrue(pomoWideNoLabelHeight(title).value > height)
        assertEquals(PomodoroPlan(PomodoroLayout.WideShort, 0, false), plan(250f, height, 2.0f))
        assertEquals(PomodoroPlan(PomodoroLayout.Wide, 1, false), plan(250f, pomoWideNoLabelHeight(title).value, 2.0f))
    }

    @Test
    fun `이름 줄을 뺀 넓은 변형 칸은 48 이상이고 시안 넓은 높이에 든다`() {
        listOf(1.3f, 2.0f).forEach { scale ->
            val title = pomoLineDp(POMO_PICK_TITLE_SP * scale)
            val box = pomoPickBoxNoLabelDp(title)
            assertTrue("$scale", box >= WIDGET_TOUCH_SIZE.value)
            val total = POMO_TOP_H + POMO_PICK_TOP + box.dp + POMO_WIDE_ROW_TOP + POMO_BTN_H + POMO_PAD_BOTTOM
            assertEquals("$scale", total.value, pomoWideNoLabelHeight(title).value, 0.001f)
            assertTrue("$scale $total", total <= POMO_MOCK_WIDE.height)
        }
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
    fun `이름 줄이 있는 칸 높이는 100%에서 시안 줄 높이, 1·3에서 실제 줄 높이다`() {
        val label100 = pomoLineDp(POMO_PICK_LABEL_SP)
        val title100 = pomoLineDp(POMO_PICK_TITLE_SP)
        // 시안: 틀 4 + 여백 12 + 이름 14 + 사이 1 + 제목 17.5×줄
        assertEquals(66f, pomoPickBoxHeight(1f, 2, label100, title100).value, 0.001f)
        assertEquals(48.5f, pomoPickBoxHeight(1f, 1, label100, title100).value, 0.001f)
        // 1.3: 이름 10.5×1.3×1.45 = 19.7925, 제목 13×1.3×1.45 = 24.505
        val label = pomoLineDp(POMO_PICK_LABEL_SP * 1.3f)
        val title = pomoLineDp(POMO_PICK_TITLE_SP * 1.3f)
        assertEquals(4f + 12f + 19.7925f + 1f + 24.505f, pomoPickBoxHeight(1.3f, 1, label, title).value, 0.001f)
        assertEquals(4f + 12f + 19.7925f + 1f + 24.505f * 2, pomoPickBoxHeight(1.3f, 2, label, title).value, 0.001f)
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
        assertEquals(44.dp, pomoSideButtonWidth(PomodoroLayout.WideShort))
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
    fun `옛 미러의 완료 표시 세션은 남은 페이즈가 없으면 전체 0이다`() {
        val v = pomodoroView(session(phases = emptyList(), done = true), idle, t0)
        assertEquals(PomoKind.Done, v.kind)
        assertEquals(1f, v.fraction, 0f)
        assertEquals(0L, v.totalSec)
        assertEquals(0L, v.remainingSec)
    }

    @Test
    fun `집중 시간이 실린 세션은 시간이 지나 끝나도 완료 표시로 와도 같은 완료 화면이다`() {
        val byTime = pomodoroView(session(focusMin = 50), idle, timeline(4).last().endsAt + 1 * min)
        val byFlag = pomodoroView(session(phases = emptyList(), done = true, focusMin = 50), idle, t0)
        assertEquals(PomoKind.Done, byTime.kind)
        assertEquals(3000L, byTime.totalSec)
        assertEquals(byTime, byFlag)
    }

    @Test
    fun `지금 페이즈가 없는 무한 세션은 세션 값으로 분모 없이 대기처럼 그린다`() {
        val phases = timeline(2)
        val after = phases.last().endsAt + 1 * min
        val v = pomodoroView(session(phases = phases, focusTotal = null, focusMin = 50), idle, after)
        assertEquals(PomoKind.Idle, v.kind)
        assertEquals("FOCUS 1", v.modeLabel)
        assertEquals(3000L, v.totalSec)
        // 옛 미러는 집중 시간이 없다 — 대기 기본값
        assertEquals(idle.focusMin * 60L, pomodoroView(session(phases = phases, focusTotal = null), idle, after).totalSec)
    }

    @Test
    fun `지금 페이즈가 없는 유한 세션은 세션 세트 수를 분모로 쓴다`() {
        assertEquals("FOCUS 1/4", pomodoroView(session(), idle, t0 - 1 * min).modeLabel)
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
    fun `모드 글자는 웹 pomodoroModeLabel로 만든 픽스처와 같다`() {
        val url = requireNotNull(javaClass.classLoader?.getResource("widget-fixtures/today_model.expected.json"))
        val cases = JSONObject(url.readText()).getJSONArray("modeLabels")
        assertTrue(cases.length() > 0)
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val index = c.getInt("index")
            val sets = c.getInt("setsTarget")
            val focusTotal = sets.takeIf { it > 0 }
            val view = when (val phase = c.getString("phase")) {
                "IDLE" -> pomodoroView(null, PomodoroIdle(25, sets), t0)
                else -> {
                    val phases = timeline(index + 1)
                    val kind = if (phase == "BREAK") "BREAK" else "FOCUS"
                    val current = phases.first { it.kind == kind && it.index == index }
                    if (phase == "PAUSED") {
                        val s = session(phases = phases.dropWhile { it != current }, focusTotal = focusTotal, pausedAt = current.startsAt + min)
                        pomodoroView(s, idle, current.startsAt + 2 * min)
                    } else {
                        pomodoroView(session(phases = phases, focusTotal = focusTotal), idle, current.startsAt + min)
                    }
                }
            }
            assertEquals(c.toString(), c.getString("label"), view.modeLabel)
        }
    }

    @Test
    fun `시간 글자는 Chronometer처럼 한 시간부터 H·MM·SS다`() {
        assertEquals("00:00", timerText(0))
        assertEquals("12:13", timerText(733))
        assertEquals("25:00", timerText(1500))
        assertEquals("59:59", timerText(3599))
        assertEquals("1:00:00", timerText(3600))
        assertEquals("2:02:02", timerText(7322))
        assertEquals("00:00", timerText(-3))
    }

    @Test
    fun `윗줄 읽기 이름은 단계와 회차다`() {
        assertEquals("집중 1/4", pomoModeDescription(pomodoroView(null, PomodoroIdle(50, 4), t0)))
        assertEquals("집중 2/4", pomoModeDescription(pomodoroView(session(), idle, focus2.startsAt + 1 * min)))
        assertEquals("휴식 2/4", pomoModeDescription(pomodoroView(session(), idle, break2.startsAt + 1 * min)))
        val endless = timeline(6)
        assertEquals("집중 3", pomoModeDescription(pomodoroView(session(phases = endless, focusTotal = null), idle, endless[4].startsAt)))
        assertEquals("휴식 2", pomoModeDescription(pomodoroView(session(phases = endless, focusTotal = null), idle, endless[3].startsAt)))
        assertEquals("일시정지", pomoModeDescription(pomodoroView(session(pausedAt = t0 + 1 * min), idle, t0)))
        assertEquals("완료", pomoModeDescription(pomodoroView(session(), idle, timeline(4).last().endsAt)))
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
