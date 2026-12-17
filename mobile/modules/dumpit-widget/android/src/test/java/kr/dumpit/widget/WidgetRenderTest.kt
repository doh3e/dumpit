package kr.dumpit.widget

import android.content.Context
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.compose
import androidx.glance.appwidget.provideContent
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.test.runTest
import kotlin.math.ceil
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** 계산이 아니라 실제 배치(RemoteViews를 펼쳐 잰 뷰)로 요소가 위젯 안에 드는지 본다 */
// sdk 35 — Robolectric은 SDK 36부터 Java 21을 요구하는데 RN gradle 플러그인이 테스트 JVM을 17(jvmToolchain)로 고정한다
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "xxhdpi")
class WidgetRenderTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()
    private val theme = WidgetTheme.resolve(null, systemDark = false)

    private class FixedWidget(private val body: @Composable () -> Unit) : GlanceAppWidget() {
        override suspend fun provideGlance(context: Context, id: GlanceId) {
            provideContent { body() }
        }
    }

    private fun px(dp: Dp): Int = (dp.value * context.resources.displayMetrics.density).toInt()

    private suspend fun renderToView(widget: GlanceAppWidget, effective: DpSize): View {
        val remoteViews = widget.compose(context, size = effective)
        val root = FrameLayout(context)
        root.addView(remoteViews.apply(context, root))
        val width = px(effective.width)
        val height = px(effective.height)
        root.measure(
            View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, width, height)
        return root
    }

    private fun findByDescription(root: View, text: String): View? {
        if (root.contentDescription?.toString() == text) return root
        if (root is ViewGroup) {
            for (i in 0 until root.childCount) findByDescription(root.getChildAt(i), text)?.let { return it }
        }
        return null
    }

    private fun findText(root: View, text: String): TextView? {
        if (root is TextView && root.text?.toString() == text) return root
        if (root is ViewGroup) {
            for (i in 0 until root.childCount) findText(root.getChildAt(i), text)?.let { return it }
        }
        return null
    }

    /** container는 view의 조상이다(root 또는 그 안의 칸) */
    private fun assertInside(container: View, view: View, label: String) {
        var left = 0
        var top = 0
        var v: View = view
        while (v !== container) {
            left += v.left - v.scrollX
            top += v.top - v.scrollY
            v = v.parent as View
        }
        val rect = "[$left,$top - ${left + view.width},${top + view.height}] 바깥 ${container.width}×${container.height}"
        assertTrue("$label 높이가 0이다 $rect", view.height > 0)
        assertTrue(
            "$label 가 바깥 칸 밖에 있다 $rect",
            left >= 0 && top >= 0 && left + view.width <= container.width && top + view.height <= container.height,
        )
    }

    private fun assertFound(root: View, text: String): View =
        findByDescription(root, text).also { assertNotNull("'$text' 뷰가 없다", it) }!!

    private fun assertInside(root: View, text: String) = assertInside(root, assertFound(root, text), text)

    /** 새로고침 칸이 궤도선을 다 담고 누르는 칸 48 이상인지 본다 — 눌린 궤도선도 실패한다 */
    private fun assertRefresh(root: View, orbitHeight: Dp) {
        val refresh = assertFound(root, "오늘 할 일 새로고침")
        assertInside(root, refresh, "새로고침 칸")
        val minPx = px(maxOf(orbitHeight, WIDGET_TOUCH_SIZE))
        assertTrue("새로고침 칸 ${refresh.height}px < $minPx px", refresh.height >= minPx)
    }

    // 오늘 위젯 고정 입력 — 기획서 초안이 추천(히어로), 나머지 둘이 줄 후보다
    private val now = WidgetDateTime(2026, 12, 9, 14, 0)

    private fun task(id: String, title: String, hour: Int, category: String) =
        WidgetTask(id, title, WidgetDateTime(2026, 12, 9, hour, 0), false, category, hero = true, next = true)

    private val todaySnapshot = TodaySnapshot(
        0L, true, DEFAULT_START_HOUR, DEFAULT_END_HOUR, "1",
        listOf(task("1", "기획서 초안", 15, "work"), task("2", "장보기", 17, "chore"), task("3", "운동", 19, "health")),
    )

    // 완주 고정 입력 — 오늘 일이 모두 끝났고 내일 일이 다음 줄 후보다
    private val doneSnapshot = todaySnapshot.copy(
        suggestedId = null,
        tasks = todaySnapshot.tasks.map { it.copy(done = true) } +
            WidgetTask("4", "보고서 제출", WidgetDateTime(2026, 12, 10, 10, 0), false, "work", hero = false, next = true),
    )

    private suspend fun renderToday(effective: DpSize, snapshot: TodaySnapshot = todaySnapshot): View {
        val view = resolveToday(snapshot, null, now)
        return renderToView(
            FixedWidget { TodayContent(todayPresentation(snapshot, view), snapshot, theme, now, effective) },
            effective,
        )
    }

    @Test
    fun `오늘 4×2(250×170) — 히어로·새로고침 칸이 모두 안에 있다`() = runTest {
        val root = renderToday(DpSize(250.dp, 170.dp))
        assertInside(root, "기획서 초안 완료")
        assertRefresh(root, ORBIT_H)
    }

    @Test
    fun `오늘 4×3(250×260) — 할 일 두 줄이 안에 있다`() = runTest {
        val root = renderToday(DpSize(250.dp, 260.dp))
        assertRefresh(root, ORBIT_H)
        assertInside(root, "장보기 완료")
        assertInside(root, "운동 완료")
    }

    @Test
    fun `오늘 삼성 4×2(423×179 ×0·8) Short — 새로고침 칸이 안에 있다`() = runTest {
        val effective = effectiveWidgetSize(DpSize(423.dp, 179.dp), 0.8f)
        assertEquals(TodayLayout.Short, todayLayoutFor(effective))
        val root = renderToday(effective)
        assertInside(root, "기획서 초안 완료")
        assertRefresh(root, ORBIT_H_COMPACT)
    }

    // 계획 크기 단계대로 삼성 0.8배에서는 줄 수가 준다(스펙 §9-9 실측)
    @Test
    fun `오늘 삼성 4×3 후보(423×271 ×0·8) — 할 일 한 줄이 안에 있다`() = runTest {
        val effective = effectiveWidgetSize(DpSize(423.dp, 271.dp), 0.8f)
        assertEquals(TodayLayout.Regular(1), todayLayoutFor(effective))
        val root = renderToday(effective)
        assertRefresh(root, ORBIT_H)
        assertInside(root, "장보기 완료")
        assertNull(findByDescription(root, "운동 완료"))
    }

    /** 다음 줄 글자가 히어로 글자 열 안에 있고 눌리지 않았는지 본다 */
    private fun assertDoneNextLine(root: View, view: TodayView) {
        val next = heroNextLine(view, showDoneNext = true)!!
        val column = assertFound(root, heroDescription(view, next))
        assertInside(root, column, "히어로 글자 열")
        val line = findText(root, next).also { assertNotNull("다음 줄 '$next'이 없다", it) }!!
        assertInside(column, line, "다음 줄")
        assertTrue("다음 줄이 눌렸다 ${line.height}px < 줄 높이 ${line.lineHeight}px", line.height >= line.lineHeight)
    }

    @Test
    fun `오늘 완주 4×3(250×260)·삼성 4×3 — 다음 줄이 히어로 안에 있고 궤도선 칸이 온전하다`() = runTest {
        val view = resolveToday(doneSnapshot, null, now)
        assertEquals(TodayState.Done, view.state)
        listOf(DpSize(250.dp, 260.dp), effectiveWidgetSize(DpSize(423.dp, 271.dp), 0.8f)).forEach { effective ->
            val root = renderToday(effective, doneSnapshot)
            assertDoneNextLine(root, view)
            assertRefresh(root, ORBIT_H)
        }
    }

    private fun findImages(root: View): List<ImageView> = when (root) {
        is ImageView -> listOf(root)
        is ViewGroup -> (0 until root.childCount).flatMap { findImages(root.getChildAt(it)) }
        else -> emptyList()
    }

    private fun isDescendant(view: View, ancestor: View): Boolean {
        var v: View? = view
        while (v != null) {
            if (v === ancestor) return true
            v = v.parent as? View
        }
        return false
    }

    // 440dpi = 밀도 2.75 — 완주 그림 기본 정수배(6, 69.8dp)가 85 히어로 내용 높이 65를 넘는 밀도
    @Test
    @Config(qualifiers = "440dpi")
    fun `오늘 완주(다음 줄 없음) 밀도 2·75 — 완주 그림이 히어로 내용 칸 안에 있다`() = runTest {
        assertEquals(2.75f, context.resources.displayMetrics.density, 0.001f)
        val view = resolveToday(doneSnapshot, null, now)
        val root = renderToday(DpSize(250.dp, 170.dp), doneSnapshot)
        assertNull("다음 줄이 없어야 한다", findText(root, heroNextLine(view, showDoneNext = true)!!))
        val column = assertFound(root, heroDescription(view, null))
        // Glance는 글자 열을 FrameLayout으로 감싸 겹친 ImageView를 둔다 — 히어로 줄은 가장 가까운 가로 LinearLayout이다
        val ancestors = generateSequence(column.parent as? View) { it.parent as? View }
        val row = ancestors.filterIsInstance<LinearLayout>().first { it.orientation == LinearLayout.HORIZONTAL }
        val columnBranch = generateSequence(column) { it.parent as? View }.first { it.parent === row }
        assertInside(root, row, "히어로 줄")
        val finish = findImages(row).filter { !isDescendant(it, columnBranch) }
        assertEquals("히어로 줄의 완주 그림 수", 1, finish.size)
        val image = finish.single()
        var top = 0
        var v: View = image
        while (v !== row) {
            top += v.top
            v = v.parent as View
        }
        val content = "그림 ${top}..${top + image.height}px, 내용 칸 ${row.paddingTop}..${row.height - row.paddingBottom}px"
        assertTrue("완주 그림이 히어로 내용 칸을 넘는다 $content", top >= row.paddingTop && top + image.height <= row.height - row.paddingBottom)
        assertEquals("완주 그림 px", Math.round(finishImageSizeDp(2.75f) * 2.75f), image.height)
    }

    @Test
    fun `오늘 완주 다음 줄 문턱 — 문턱에서는 다음 줄과 온전한 궤도선, 1dp 아래에서는 다음 줄이 없다`() = runTest {
        val view = resolveToday(doneSnapshot, null, now)
        val hero = heroDoneNextHeightDp(250f - TODAY_PAD_H.value * 2, context.resources.displayMetrics.density, lineDp(12f))
        val threshold = ceil((TODAY_PAD_V * 2 + ORBIT_H).value + hero)
        assertTrue(showDoneNextLine(DpSize(250.dp, threshold.dp), hero))
        assertFalse(showDoneNextLine(DpSize(250.dp, (threshold - 1).dp), hero))

        val at = renderToday(DpSize(250.dp, threshold.dp), doneSnapshot)
        assertDoneNextLine(at, view)
        assertRefresh(at, ORBIT_H)

        val below = renderToday(DpSize(250.dp, (threshold - 1).dp), doneSnapshot)
        assertNull(findText(below, heroNextLine(view, showDoneNext = true)!!))
        assertInside(below, heroDescription(view, null))
        assertRefresh(below, ORBIT_H)
    }

    // 뽀모도로 고정 입력 — 일시정지 세션이라 그만하기가 켜진다(대기 화면의 그만하기는 흐린 칸이라 설명이 없다)
    private val t0 = 1_000_000L
    private val min = 60_000L
    private val pomoNowMs = t0 + 12 * min
    private val pausedSession = PomodoroSnapshot(
        taskId = "1", taskTitle = "기획서 초안", pausedAt = t0 + 10 * min, remainingSecAtPause = 15 * 60L,
        done = false, phases = listOf(PomodoroPhase("FOCUS", 1, false, t0, t0 + 25 * min)),
        phaseDone = 0, phaseTotal = 7, focusDone = 0, focusTotal = 4, focusMin = 25,
    )
    private val pomoView = pomodoroView(pausedSession, PomodoroIdle(25, 4), pomoNowMs)

    private suspend fun renderPomodoro(effective: DpSize): View =
        renderToView(FixedWidget { PomodoroContent(pomoView, theme, pomoNowMs, effective) }, effective)

    private fun assertPomodoroInside(root: View, layout: PomodoroLayout) {
        listOf("그만하기", pomodoroButtons(pomoView).primaryLabel, "뽀모도로 설정").forEach {
            assertInside(root, assertFound(root, it), "${layout.name} $it")
        }
        val picker = pickerDescription(pomoView)
        if (layout == PomodoroLayout.WideShort) {
            assertNull("WideShort에는 고르는 칸이 없다", findByDescription(root, picker))
        } else {
            assertInside(root, assertFound(root, picker), "${layout.name} 고르는 칸")
        }
    }

    @Test
    fun `뽀모도로 각 단계 최소 크기 — 그만하기·시작·뽀모도로 설정·고르는 칸이 안에 있다`() = runTest {
        listOf(PomodoroLayout.Tall, PomodoroLayout.Wide, PomodoroLayout.Compact, PomodoroLayout.WideShort).forEach { layout ->
            val effective = DpSize(pomodoroMinWidth(layout), pomodoroContentHeight(layout))
            assertEquals(layout, pomodoroLayoutFor(effective))
            assertPomodoroInside(renderPomodoro(effective), layout)
        }
    }

    /** PomodoroContent와 같은 방식으로 잰 줄 높이(dp) */
    private fun lineDp(sp: Float): Float {
        val metrics = context.resources.displayMetrics
        return pomoLineDp(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics) / metrics.density)
    }

    @Test
    @Config(fontScale = 1.3f)
    fun `뽀모도로 fontScale 1·3 Tall — 버튼 줄이 안에 있다`() = runTest {
        val fontScale = context.resources.configuration.fontScale
        assertEquals(1.3f, fontScale, 0.001f)
        val effective = DpSize(pomodoroMinWidth(PomodoroLayout.Tall), pomodoroContentHeight(PomodoroLayout.Tall))
        val labelLineDp = lineDp(POMO_PICK_LABEL_SP)
        val titleLineDp = lineDp(POMO_PICK_TITLE_SP)
        val plan = pomodoroPlanFor(effective, fontScale, labelLineDp, titleLineDp)
        assertEquals(PomodoroLayout.Tall, plan.layout)
        val box = pomoPickBoxHeight(fontScale, plan.titleLines, labelLineDp, titleLineDp)
        assertTrue("실제 줄 높이 $box > 시안 줄 높이", box > pomoPickHeight(plan.titleLines) - POMO_PICK_TOP)

        val root = renderPomodoro(effective)
        assertPomodoroInside(root, PomodoroLayout.Tall)
        val picker = assertFound(root, pickerDescription(pomoView))
        assertEquals("고르는 칸 높이(px)", px(box).toFloat(), picker.height.toFloat(), 1f)
    }

    @Test
    @Config(fontScale = 2.0f)
    fun `뽀모도로 fontScale 2 Compact 최소 크기 — 이름 줄을 빼고 버튼 줄이 안에 있다`() = runTest {
        val fontScale = context.resources.configuration.fontScale
        assertEquals(2.0f, fontScale, 0.001f)
        val effective = DpSize(pomodoroMinWidth(PomodoroLayout.Compact), pomodoroContentHeight(PomodoroLayout.Compact))
        val titleLineDp = lineDp(POMO_PICK_TITLE_SP)
        assertEquals(
            PomodoroPlan(PomodoroLayout.Compact, 1, false),
            pomodoroPlanFor(effective, fontScale, lineDp(POMO_PICK_LABEL_SP), titleLineDp),
        )

        val root = renderPomodoro(effective)
        assertPomodoroInside(root, PomodoroLayout.Compact)
        val picker = assertFound(root, pickerDescription(pomoView))
        assertEquals("고르는 칸 높이(px)", px(pomoPickBoxNoLabelDp(titleLineDp).dp).toFloat(), picker.height.toFloat(), 1f)
    }
}
