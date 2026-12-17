// 모드 글자(pomodoroView)는 웹 frontend/src/utils/pomodoroCycle.js pomodoroModeLabel과 같아야 한다 — 기대값 픽스처(widget-fixtures/today_model.expected.json)가 둘을 묶는다

package kr.dumpit.widget

import android.content.Context
import android.content.res.Configuration
import android.os.SystemClock
import android.util.TypedValue
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.datastore.preferences.core.Preferences
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.LocalAppWidgetOptions
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.background
import androidx.glance.currentState
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.state.GlanceStateDefinition
import androidx.glance.state.PreferencesGlanceStateDefinition
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import kotlin.math.max
import kotlin.math.min

const val DEEPLINK_POMODORO_TASK = "dumpit:///pomodoro?sheet=task"
const val DEEPLINK_POMODORO_SETTINGS = "dumpit:///pomodoro?sheet=settings"

// 시안 pomo_android()·.pw CSS(build_widgets_v1.py) — 모두 dp
internal val POMO_MOCK_TALL = DpSize(180.dp, 260.dp)
internal val POMO_MOCK_WIDE = DpSize(250.dp, 170.dp)
internal val POMO_PAD_H = 12.dp
internal val POMO_PAD_BOTTOM = 12.dp
internal val POMO_TOP_H = 32.dp
internal val POMO_PICK_TOP = 8.dp
internal val POMO_PICK_FRAME = 2.dp
internal val POMO_PICK_PAD_TOP = 6.dp
internal val POMO_PICK_PAD_END = 4.dp
internal val POMO_PICK_PAD_BOTTOM = 6.dp
internal val POMO_PICK_PAD_START = 8.dp
internal val POMO_PICK_LABEL_H = 14.dp
internal val POMO_PICK_LINE_GAP = 1.dp
internal val POMO_PICK_VALUE_LINE_H = 17.5.dp
internal val POMO_TIME_TOP = 8.dp
internal val POMO_TIME_H = 36.dp

// 시안 재생바는 막대 4 위로 손잡이가 4 솟는다 — 12dp 이미지 위는 시간 글자에서 8, 아래는 곧바로 글자 줄이다
internal val POMO_BAR_TOP = 8.dp
internal val POMO_BAR_H = 12.dp
internal val POMO_BAR_LABEL_H = 14.dp
internal val POMO_BAR_BOTTOM = 10.dp
internal val POMO_BTN_H = 52.dp
internal val POMO_SIDE_BTN_W_NARROW = 44.dp

// 시안 .pb 48 + 계단 틀 2 — SteppedBox 크기는 틀을 포함한다
internal val POMO_PLAY = 52.dp
internal val POMO_WIDE_ROW_TOP = 10.dp
internal val POMO_WIDE_BTN_GAP = 2.dp
internal val POMO_WIDE_BAR_GAP = 10.dp

private val TIME_BLOCK = POMO_TIME_TOP + POMO_TIME_H
private val BAR_BLOCK = POMO_BAR_TOP + POMO_BAR_H + POMO_BAR_LABEL_H + POMO_BAR_BOTTOM
private val TOP_GAP = 8.dp
private val PICK_GAP = 4.dp

// NotchedPanel 모서리 홈과 같은 크기 — 휴식 띠가 판 위 두 모서리 홈을 덮지 않게 비운다
private val BAND_NOTCH = 2.dp

private const val POMODORO_PHRASE = "w_p_pomodoro"
private const val TITLE_DP = 13f
private const val MODE_DP = 11f
private const val ICON_GRID = 24
private const val ICON_DP = 24f
private const val MARK_GRID = 12
private const val PICK_LABEL = "집중할 일"
private const val NO_TASK = "선택 안 함"

// Glance에는 알파가 없다 — 시안 .sb.dis opacity를 카드색과 미리 섞는다
private const val DISABLED_OPACITY = 0.4f

/** WideShort는 넓은 변형에서 집중할 일 칸을 뺀 단계다 — 삼성 4×2(실효 높이 약 143)처럼 Wide 높이에 못 미칠 때만 쓴다 */
internal enum class PomodoroLayout { ResizeRequired, Tall, Compact, Wide, WideShort }

internal fun pomoPickHeight(lines: Int): Dp =
    POMO_PICK_TOP + POMO_PICK_FRAME * 2 + POMO_PICK_PAD_TOP + POMO_PICK_PAD_BOTTOM +
        POMO_PICK_LABEL_H + POMO_PICK_LINE_GAP + POMO_PICK_VALUE_LINE_H * lines

/** 시안 블록 높이 합. 남는 높이는 블록 사이 Spacer(defaultWeight)가 나눈다(시안 space-between) */
internal fun pomodoroContentHeight(layout: PomodoroLayout): Dp = when (layout) {
    PomodoroLayout.Tall -> POMO_TOP_H + pomoPickHeight(2) + TIME_BLOCK + BAR_BLOCK + POMO_BTN_H + POMO_PAD_BOTTOM
    PomodoroLayout.Compact -> POMO_TOP_H + pomoPickHeight(2) + BAR_BLOCK + POMO_BTN_H + POMO_PAD_BOTTOM
    PomodoroLayout.Wide -> POMO_TOP_H + pomoPickHeight(1) + POMO_WIDE_ROW_TOP + POMO_BTN_H + POMO_PAD_BOTTOM
    PomodoroLayout.WideShort -> POMO_TOP_H + POMO_WIDE_ROW_TOP + POMO_BTN_H + POMO_PAD_BOTTOM
    PomodoroLayout.ResizeRequired -> 0.dp
}

/** 세로·넓은 변형은 시안 폭, 작은 변형은 좁은 버튼 줄이 들어가는 폭 */
internal fun pomodoroMinWidth(layout: PomodoroLayout): Dp = when (layout) {
    PomodoroLayout.Tall -> POMO_MOCK_TALL.width
    PomodoroLayout.Wide, PomodoroLayout.WideShort -> POMO_MOCK_WIDE.width
    PomodoroLayout.Compact -> POMO_PAD_H * 2 + POMO_SIDE_BTN_W_NARROW * 2 + POMO_PLAY
    PomodoroLayout.ResizeRequired -> 0.dp
}

private val LAYOUT_ORDER = listOf(PomodoroLayout.Tall, PomodoroLayout.Compact, PomodoroLayout.Wide, PomodoroLayout.WideShort)

/**
 * effective는 실효 크기(effectiveWidgetSize)다. 세로 → 작은 → 넓은 → 작은 넓은 순서로 맞는 첫 단계다 —
 * 세로 높이에 못 미쳐도 작은 변형이 들면 집중할 일 두 줄이 남는 작은 변형이 넓은 변형보다 앞선다.
 */
internal fun pomodoroLayoutFor(effective: DpSize): PomodoroLayout =
    LAYOUT_ORDER.firstOrNull { fits(effective, it) } ?: PomodoroLayout.ResizeRequired

private fun fits(effective: DpSize, layout: PomodoroLayout): Boolean =
    effective.width >= pomodoroMinWidth(layout) && effective.height >= pomodoroContentHeight(layout)

/** 그만·설정 칸 폭 — 넓은·작은 변형의 44는 계획에서 정한 예외다 */
internal fun pomoSideButtonWidth(layout: PomodoroLayout): Dp =
    if (layout == PomodoroLayout.Tall) WIDGET_TOUCH_SIZE else POMO_SIDE_BTN_W_NARROW

internal fun pomoWideBarWidthDp(innerWidthDp: Float): Float =
    innerWidthDp - (POMO_SIDE_BTN_W_NARROW * 2 + POMO_PLAY + POMO_WIDE_BTN_GAP * 2 + POMO_WIDE_BAR_GAP).value

internal const val POMO_PICK_LABEL_SP = 10.5f
internal const val POMO_PICK_TITLE_SP = 13f

// 한글이 섞인 시스템 글꼴 한 줄을 넉넉히 어림한 높이(em) — 시안 CSS 줄 높이(14·17.5)는 Glance에 없다
private const val LINE_EM = 1.45f

/** textDp는 글자 확대를 반영한 글자 크기(dp)다 */
internal fun pomoLineDp(textDp: Float): Float = textDp * LINE_EM

/** WideShort는 집중할 일 칸이 없어 titleLines 0, pickLabel false다 */
internal data class PomodoroPlan(val layout: PomodoroLayout, val titleLines: Int, val pickLabel: Boolean)

private val NO_PICKER_PLAN = PomodoroPlan(PomodoroLayout.WideShort, 0, false)

private fun mockTitleLines(layout: PomodoroLayout): Int = if (layout == PomodoroLayout.Wide) 1 else 2

private val RESIZE_PLAN = PomodoroPlan(PomodoroLayout.ResizeRequired, mockTitleLines(PomodoroLayout.ResizeRequired), true)

/** 집중할 일 칸의 시안 줄 높이를 실제 줄 높이로 바꾼 단계 높이 */
private fun pomoNeededHeight(
    layout: PomodoroLayout, labelLineDp: Float, titleLineDp: Float, titleLines: Int, pickLabel: Boolean,
): Dp {
    val mockText = POMO_PICK_LABEL_H + POMO_PICK_LINE_GAP + POMO_PICK_VALUE_LINE_H * mockTitleLines(layout)
    val label = if (pickLabel) labelLineDp + POMO_PICK_LINE_GAP.value else 0f
    return pomodoroContentHeight(layout) - mockText + (label + titleLineDp * titleLines).dp
}

/** 이름 줄을 뺀 칸 높이(넓은·작은 변형) — 칸 전체가 누르는 곳이라 48 아래로 줄이지 않는다 */
internal fun pomoPickBoxNoLabelDp(titleLineDp: Float): Float =
    max(WIDGET_TOUCH_SIZE.value, titleLineDp + (POMO_PICK_FRAME * 2 + POMO_PICK_PAD_TOP + POMO_PICK_PAD_BOTTOM).value)

/**
 * 이름 줄이 있는 칸 높이(틀 포함). 100% 이하는 시안 줄 높이, 글자를 키우면 실제 줄 높이다 — 시안 높이로 두면 제목이 잘린다.
 * pomoNeededHeight가 잡아 두는 칸 높이와 같아야 한다(바꾸면 함께 고친다)
 */
internal fun pomoPickBoxHeight(fontScale: Float, lines: Int, labelLineDp: Float, titleLineDp: Float): Dp =
    if (fontScale <= 1f) {
        pomoPickHeight(lines) - POMO_PICK_TOP
    } else {
        POMO_PICK_FRAME * 2 + POMO_PICK_PAD_TOP + POMO_PICK_PAD_BOTTOM +
            (labelLineDp + POMO_PICK_LINE_GAP.value + titleLineDp * lines).dp
    }

/** 이름 줄을 뺀 단계 전체 높이 — 칸에는 제목 한 줄만 든다 */
private fun pomoNoLabelHeight(layout: PomodoroLayout, titleLineDp: Float): Dp =
    pomodoroContentHeight(layout) - pomoPickHeight(mockTitleLines(layout)) + POMO_PICK_TOP + pomoPickBoxNoLabelDp(titleLineDp).dp

/** 이름 줄을 뺀 넓은 변형 전체 높이 */
internal fun pomoWideNoLabelHeight(titleLineDp: Float): Dp = pomoNoLabelHeight(PomodoroLayout.Wide, titleLineDp)

/** 이름 줄을 뺀 작은 변형 전체 높이 */
internal fun pomoCompactNoLabelHeight(titleLineDp: Float): Dp = pomoNoLabelHeight(PomodoroLayout.Compact, titleLineDp)

internal fun pomoTitleLines(layout: PomodoroLayout, effectiveHeight: Dp, labelLineDp: Float, titleLineDp: Float): Int =
    if (layout != PomodoroLayout.Wide && pomoNeededHeight(layout, labelLineDp, titleLineDp, 2, true) <= effectiveHeight) 2 else 1

/**
 * 글자를 키운 기기에서만 칸을 줄인다 — 100%는 시안 그대로다. 줄 높이는 그리는 쪽이 TypedValue(안드로이드 14 비선형 확대 포함)로 잰다.
 * 세로 배치에 제목 한 줄도 들지 않으면 큰 시간을 뺀 작은 변형, 넓은 변형은 이름 줄("집중할 일")을 빼고 그래도 넘치면 칸을 뺀다.
 * 작은 변형은 이름 줄을 빼고 그래도 넘치면 크기 안내다 — 칸을 글자보다 낮게 줄이지 않는다.
 */
internal fun pomodoroPlanFor(effective: DpSize, fontScale: Float, labelLineDp: Float, titleLineDp: Float): PomodoroPlan {
    val layout = pomodoroLayoutFor(effective)
    if (layout == PomodoroLayout.WideShort) return NO_PICKER_PLAN
    if (fontScale <= 1f || layout == PomodoroLayout.ResizeRequired) return PomodoroPlan(layout, mockTitleLines(layout), true)
    val height = effective.height
    if (layout == PomodoroLayout.Wide) return widePlan(height, labelLineDp, titleLineDp)
    val fitted = if (layout == PomodoroLayout.Tall && pomoNeededHeight(layout, labelLineDp, titleLineDp, 1, true) > height) {
        PomodoroLayout.Compact
    } else {
        layout
    }
    // 넓은 변형이 들면 넓은 변형 쪽 줄이기가 먼저다(100% 글자는 위에서 이미 돌아갔다)
    if (fitted == PomodoroLayout.Compact && pomoNeededHeight(fitted, labelLineDp, titleLineDp, 1, true) > height) {
        return when {
            fits(effective, PomodoroLayout.Wide) -> widePlan(height, labelLineDp, titleLineDp)
            pomoCompactNoLabelHeight(titleLineDp) <= height -> PomodoroPlan(PomodoroLayout.Compact, 1, false)
            else -> RESIZE_PLAN
        }
    }
    return PomodoroPlan(fitted, pomoTitleLines(fitted, height, labelLineDp, titleLineDp), true)
}

/** 넓은 변형 줄이기 — 이름 줄 있음 → 이름 줄 없음 → 집중할 일 칸 없음(WideShort) */
private fun widePlan(height: Dp, labelLineDp: Float, titleLineDp: Float): PomodoroPlan = when {
    pomoNeededHeight(PomodoroLayout.Wide, labelLineDp, titleLineDp, 1, true) <= height -> PomodoroPlan(PomodoroLayout.Wide, 1, true)
    pomoWideNoLabelHeight(titleLineDp) <= height -> PomodoroPlan(PomodoroLayout.Wide, 1, false)
    else -> NO_PICKER_PLAN
}

internal enum class PomoKind { Idle, Focus, Break, Paused, Done }

internal data class PomodoroView(
    val kind: PomoKind,
    val breakBand: Boolean,
    val modeLabel: String,
    val elapsedSec: Long,
    val totalSec: Long,
    val remainingSec: Long,
    val fraction: Float,
    val phase: PomodoroPhase?,
    val taskTitle: String?,
)

private val PomodoroView.running: Boolean get() = kind == PomoKind.Focus || kind == PomoKind.Break

private fun phaseSec(phase: PomodoroPhase): Long = max(0L, (phase.endsAt - phase.startsAt) / 1000L)

/** 앱 deriveState와 같은 올림 */
private fun ceilSec(ms: Long): Long = Math.floorDiv(ms + 999L, 1000L)

private fun cycleLabel(mode: String, index: Int, total: Int?): String =
    if (total == null || total <= 0) "$mode $index" else "$mode ${min(index, total)}/$total"

private fun idleView(idle: PomodoroIdle): PomodoroView {
    val total = max(0, idle.focusMin) * 60L
    return PomodoroView(PomoKind.Idle, false, cycleLabel("FOCUS", 1, idle.setsTarget), 0L, total, total, 0f, null, null)
}

private fun timedView(kind: PomoKind, label: String, phase: PomodoroPhase, remainingSec: Long, taskTitle: String?): PomodoroView {
    val total = phaseSec(phase)
    val remaining = remainingSec.coerceIn(0L, total)
    val elapsed = total - remaining
    val fraction = if (total > 0) elapsed.toFloat() / total else 0f
    return PomodoroView(kind, phase.kind != "FOCUS", label, elapsed, total, remaining, fraction, phase, taskTitle)
}

/** focusTotal이 없으면 무한 세트(setsTarget 0)다 */
private fun sessionIdle(s: PomodoroSnapshot, idle: PomodoroIdle): PomodoroIdle =
    PomodoroIdle(s.focusMin ?: idle.focusMin, s.focusTotal ?: 0)

/**
 * 그리는 시각(nowMs) 기준 — 다시 그리면 재생바가 움직인다. 일시정지는 pausedAt에 멈춘 값이다.
 * 지금 페이즈가 없는 세션(무한 세션의 미러 범위가 다 지난 경우)은 세션 값으로 대기처럼 그린다 — ▶를 누르면
 * headless가 initPomodoro로 세션을 다시 미러해 바로잡는다(세션이 있으면 시작 자체는 무시된다).
 */
internal fun pomodoroView(snapshot: PomodoroSnapshot?, idle: PomodoroIdle, nowMs: Long): PomodoroView {
    val s = snapshot ?: return idleView(idle)
    if (s.effectivelyDone(nowMs)) {
        // 시간이 지나 끝난 세션과 완료 표시로 온 세션(페이즈 없음)이 같은 전체 시간을 보이게 집중 길이를 먼저 쓴다
        val total = s.focusMin?.let { max(0, it) * 60L } ?: s.phases.lastOrNull()?.let(::phaseSec) ?: 0L
        return PomodoroView(PomoKind.Done, false, "DONE", total, total, 0L, 1f, null, s.taskTitle)
    }
    val pausedAt = s.pausedAt
    if (pausedAt != null) {
        val phase = s.phases.firstOrNull() ?: return idleView(sessionIdle(s, idle))
        return timedView(PomoKind.Paused, "PAUSE", phase, s.remainingSecAtPause ?: ceilSec(phase.endsAt - pausedAt), s.taskTitle)
    }
    val phase = s.currentPhase(nowMs) ?: return idleView(sessionIdle(s, idle))
    val kind = if (phase.kind == "FOCUS") PomoKind.Focus else PomoKind.Break
    val label = cycleLabel(if (kind == PomoKind.Focus) "FOCUS" else "BREAK", phase.index, s.focusTotal)
    return timedView(kind, label, phase, ceilSec(phase.endsAt - nowMs), s.taskTitle)
}

internal data class PomodoroButtons(
    val stopEnabled: Boolean,
    val primaryIcon: String,
    val primaryCommand: String?,
    val primaryDeepLink: String?,
    val primaryLabel: String,
)

internal fun pomodoroButtons(view: PomodoroView): PomodoroButtons = when (view.kind) {
    PomoKind.Idle -> PomodoroButtons(false, "w_i_play", "start", null, "시작")
    PomoKind.Focus, PomoKind.Break -> PomodoroButtons(true, "w_i_pause", "pause", null, "일시정지")
    PomoKind.Paused -> PomodoroButtons(true, "w_i_play", "resume", null, "다시 시작")
    PomoKind.Done -> PomodoroButtons(true, "w_i_play", null, DEEPLINK_POMODORO, "뽀모도로 열기")
}

internal fun pickerDescription(view: PomodoroView): String = "$PICK_LABEL ${view.taskTitle ?: NO_TASK}, 앱에서 고르기"

/** 윗줄은 도트 그림이라 읽을 글자가 없다 */
internal fun pomoModeDescription(view: PomodoroView): String = when (view.kind) {
    PomoKind.Paused -> "일시정지"
    PomoKind.Done -> "완료"
    else -> view.modeLabel.replaceFirst("FOCUS", "집중").replaceFirst("BREAK", "휴식")
}

private fun pad2(n: Long): String = n.toString().padStart(2, '0')

/** 같은 화면의 Chronometer(DateUtils.formatElapsedTime)와 같은 형식 — 한 시간부터 H:MM:SS */
internal fun timerText(sec: Long): String {
    val s = max(0L, sec)
    val hours = s / 3600
    val rest = "${pad2(s % 3600 / 60)}:${pad2(s % 60)}"
    return if (hours > 0) "$hours:$rest" else rest
}

/** Chronometer base는 0:00을 읽는 시각이다(elapsedRealtime 시간대) — 카운트다운은 페이즈 끝, 카운트업은 페이즈 시작 */
internal fun chronometerBase(targetMs: Long, nowMs: Long, elapsedRealtimeNow: Long): Long =
    elapsedRealtimeNow + (targetMs - nowMs)

class PomodoroWidget : GlanceAppWidget() {
    // TodayTasksWidget과 동일한 이유 — Glance가 보장하는 무효화 경로는 상태 변경 → update()뿐.
    override val stateDefinition: GlanceStateDefinition<Preferences> = PreferencesGlanceStateDefinition

    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        // 세션 시작 시 SharedPreferences의 최신 스냅샷을 Glance 상태로 동기화해둔다(TodayTasksWidget과
        // 동일한 이유 — 앱 업데이트 직후처럼 이 GlanceId에 상태가 한 번도 쓰인 적 없을 수 있다).
        val latest = WidgetStore.read(context, WidgetStore.KEY_POMODORO)
        val themeJson = WidgetStore.read(context, WidgetStore.KEY_THEME)
        updateAppWidgetState(context, id) { prefs ->
            if (latest == null) prefs.remove(WidgetStore.POMODORO_STATE_KEY) else prefs[WidgetStore.POMODORO_STATE_KEY] = latest
            if (themeJson == null) prefs.remove(WidgetStore.THEME_STATE_KEY) else prefs[WidgetStore.THEME_STATE_KEY] = themeJson
        }
        provideContent {
            // 재구성마다 Glance 상태를 읽는다 — SharedPreferences 직접 읽기(구 방식)는 활성 세션
            // 생존 중 스테일해질 수 있다(실기기 확정 버그). 뽀모도로 키는 로그아웃에서 지워지므로
            // 첫 그림 보완(todaySnapshotForRender)을 쓰지 않는다.
            val state = currentState<Preferences>()
            val json = state[WidgetStore.POMODORO_STATE_KEY]
            // mode="system"일 때만 쓰이는 기기 다크 여부 — 히어로 위젯과 동일한 판정(위젯 호스트는
            // 앱 컨텍스트를 상속하므로 런처 프로세스가 아니라 이 앱 리소스 설정을 본다).
            val systemDark = (LocalContext.current.resources.configuration.uiMode and
                Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
            val theme = WidgetTheme.resolve(
                themeJsonForRender(state[WidgetStore.THEME_STATE_KEY], themeJson),
                systemDark,
            )
            val nowMs = System.currentTimeMillis()
            val view = pomodoroView(PomodoroSnapshot.from(json), PomodoroIdle.from(json), nowMs)
            val effective = effectiveWidgetSize(LocalSize.current, readResizeRatio(LocalAppWidgetOptions.current))
            PomodoroContent(view, theme, nowMs, effective)
        }
    }
}

@Composable
internal fun PomodoroContent(view: PomodoroView, theme: WTheme, nowMs: Long, effective: DpSize) {
    val resources = LocalContext.current.resources
    val metrics = resources.displayMetrics
    fun lineDp(sp: Float) = pomoLineDp(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics) / metrics.density)
    val labelLineDp = lineDp(POMO_PICK_LABEL_SP)
    val titleLineDp = lineDp(POMO_PICK_TITLE_SP)
    val fontScale = resources.configuration.fontScale
    val plan = pomodoroPlanFor(effective, fontScale, labelLineDp, titleLineDp)
    val layout = plan.layout
    if (layout == PomodoroLayout.ResizeRequired) {
        WidgetResizeNotice(theme, actionStartActivity(deepLinkIntent(DEEPLINK_POMODORO)))
        return
    }
    // 비트맵 폭은 실효 폭에서 잰다 — 보고 폭으로 재면 삼성에서 넘친다
    val innerWidthDp = effective.width.value - POMO_PAD_H.value * 2
    val p = theme.palette
    NotchedPanel(p.card, null, GlanceModifier.fillMaxSize()) {
        Column(modifier = GlanceModifier.fillMaxSize().padding(bottom = POMO_PAD_BOTTOM)) {
            PomoTopBar(view, theme, innerWidthDp)
            Spacer(GlanceModifier.defaultWeight())
            if (layout != PomodoroLayout.WideShort) {
                val pickBoxHeight = if (plan.pickLabel) {
                    pomoPickBoxHeight(fontScale, plan.titleLines, labelLineDp, titleLineDp)
                } else {
                    pomoPickBoxNoLabelDp(titleLineDp).dp
                }
                PomoPicker(view, p, plan.titleLines, plan.pickLabel, pickBoxHeight)
                Spacer(GlanceModifier.defaultWeight())
            }
            if (layout == PomodoroLayout.Wide || layout == PomodoroLayout.WideShort) {
                PomoWideRow(view, theme, nowMs, innerWidthDp)
            } else {
                if (layout == PomodoroLayout.Tall) {
                    PomoTime(view, p, nowMs)
                    Spacer(GlanceModifier.defaultWeight())
                }
                PomoBar(
                    view, theme, nowMs, innerWidthDp,
                    GlanceModifier.fillMaxWidth()
                        .padding(start = POMO_PAD_H, top = POMO_BAR_TOP, end = POMO_PAD_H, bottom = POMO_BAR_BOTTOM),
                )
                Spacer(GlanceModifier.defaultWeight())
                PomoButtonRow(view, theme, pomoSideButtonWidth(layout))
            }
        }
    }
}

/** 판 좌우 끝까지 닿는 줄 — 휴식이면 띠를 깐다(고대비에서 판 전체를 칠하면 ▶·재생바가 바탕에 묻힌다) */
@Composable
private fun PomoTopBar(view: PomodoroView, theme: WTheme, innerWidthDp: Float) {
    val p = theme.palette
    val titleColor = if (view.breakBand) theme.pomo.restText else p.fg
    val modeColor = if (view.breakBand) theme.pomo.restText else p.accentText
    val modeMaxWidthDp = innerWidthDp - dotPhraseWidthDp(POMODORO_PHRASE, TITLE_DP, widgetDensity()) - TOP_GAP.value
    val description = pomoModeDescription(view)
    Box(modifier = GlanceModifier.fillMaxWidth().height(POMO_TOP_H).semantics { contentDescription = description }) {
        if (view.breakBand) TopBand(theme.pomo.rest)
        Row(
            modifier = GlanceModifier.fillMaxSize().padding(horizontal = POMO_PAD_H),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            DotPhrase(POMODORO_PHRASE, TITLE_DP, titleColor)
            Spacer(GlanceModifier.defaultWeight())
            DotRun(view.modeLabel, MODE_DP, modeColor, maxWidthDp = modeMaxWidthDp)
        }
    }
}

@Composable
private fun TopBand(color: Color) {
    Box(modifier = GlanceModifier.fillMaxSize().padding(horizontal = BAND_NOTCH)) {
        Box(modifier = GlanceModifier.fillMaxSize().background(color)) {}
    }
    Box(modifier = GlanceModifier.fillMaxSize().padding(top = BAND_NOTCH)) {
        Box(modifier = GlanceModifier.fillMaxSize().background(color)) {}
    }
}

/** 위젯은 목록을 펼칠 수 없어 칸 전체가 앱의 할 일 고르기 시트를 연다 */
@Composable
private fun PomoPicker(view: PomodoroView, p: WPalette, lines: Int, showLabel: Boolean, boxHeight: Dp) {
    val description = pickerDescription(view)
    Box(modifier = GlanceModifier.fillMaxWidth().padding(start = POMO_PAD_H, top = POMO_PICK_TOP, end = POMO_PAD_H)) {
        SteppedBox(
            frame = p.line,
            fill = p.card,
            height = boxHeight,
            thickness = POMO_PICK_FRAME,
            modifier = GlanceModifier
                .semantics { contentDescription = description }
                .clickable(actionStartActivity(deepLinkIntent(DEEPLINK_POMODORO_TASK))),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth().padding(
                    start = POMO_PICK_PAD_START, top = POMO_PICK_PAD_TOP, end = POMO_PICK_PAD_END, bottom = POMO_PICK_PAD_BOTTOM,
                ),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = GlanceModifier.defaultWeight()) {
                    if (showLabel) {
                        Text(PICK_LABEL, maxLines = 1, style = TextStyle(fontSize = POMO_PICK_LABEL_SP.sp, color = ColorProvider(p.sub)))
                        Spacer(GlanceModifier.height(POMO_PICK_LINE_GAP))
                    }
                    Text(
                        view.taskTitle ?: NO_TASK,
                        maxLines = lines,
                        style = TextStyle(
                            fontSize = POMO_PICK_TITLE_SP.sp, fontWeight = FontWeight.Bold,
                            color = ColorProvider(if (view.taskTitle != null) p.fg else p.sub),
                        ),
                    )
                }
                Spacer(GlanceModifier.width(PICK_GAP))
                DotImage("w_m_chevron", MARK_GRID, ICON_DP, p.sub)
            }
        }
    }
}

/** 초마다 스스로 바뀌는 글자는 Chronometer뿐이라 진행 중 시간은 시스템 글꼴이다 */
@Composable
private fun PomoTime(view: PomodoroView, p: WPalette, nowMs: Long) {
    val phase = view.phase
    Box(
        modifier = GlanceModifier.fillMaxWidth().height(TIME_BLOCK)
            .padding(start = POMO_PAD_H, top = POMO_TIME_TOP, end = POMO_PAD_H),
        contentAlignment = Alignment.Center,
    ) {
        if (view.running && phase != null) {
            PhaseChronometer(R.layout.widget_chronometer_big, R.id.widget_chronometer_big, phase.endsAt, nowMs, countDown = true, p.fg)
        } else {
            Text(
                timerText(view.remainingSec),
                maxLines = 1,
                style = TextStyle(
                    fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                    color = ColorProvider(if (view.kind == PomoKind.Paused) p.sub else p.fg),
                ),
            )
        }
    }
}

/** 재생바 이미지는 widthDp(실효 폭에서 잰 값)의 정수 px로 그린다 — 늘이면 손잡이 폭이 깨진다 */
@Composable
private fun PomoBar(view: PomodoroView, theme: WTheme, nowMs: Long, widthDp: Float, modifier: GlanceModifier) {
    val p = theme.palette
    val phase = view.phase
    Column(modifier = modifier) {
        BarImage(view.fraction, widthDp, track = p.line, fill = if (view.breakBand) theme.pomo.restLine else theme.pomo.focus)
        Row(modifier = GlanceModifier.fillMaxWidth().height(POMO_BAR_LABEL_H), verticalAlignment = Alignment.CenterVertically) {
            if (view.running && phase != null) {
                PhaseChronometer(R.layout.widget_chronometer_small, R.id.widget_chronometer_small, phase.startsAt, nowMs, countDown = false, p.sub)
            } else {
                BarLabel(timerText(view.elapsedSec), p.sub)
            }
            Spacer(GlanceModifier.defaultWeight())
            BarLabel(timerText(view.totalSec), p.sub)
        }
    }
}

@Composable
private fun BarLabel(text: String, color: Color) {
    Text(text, maxLines = 1, style = TextStyle(fontSize = 11.sp, color = ColorProvider(color)))
}

@Composable
private fun PhaseChronometer(layoutId: Int, viewId: Int, targetMs: Long, nowMs: Long, countDown: Boolean, color: Color) {
    val context = LocalContext.current
    val views = RemoteViews(context.packageName, layoutId).apply {
        setChronometerCountDown(viewId, countDown)
        setChronometer(viewId, chronometerBase(targetMs, nowMs, SystemClock.elapsedRealtime()), null, true)
        setTextColor(viewId, color.toArgb())
    }
    AndroidRemoteViews(remoteViews = views)
}

@Composable
private fun PomoButtonRow(view: PomodoroView, theme: WTheme, sideWidth: Dp) {
    Row(
        modifier = GlanceModifier.fillMaxWidth().height(POMO_BTN_H).padding(horizontal = POMO_PAD_H),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val buttons = pomodoroButtons(view)
        StopButton(buttons.stopEnabled, theme.palette, sideWidth)
        Spacer(GlanceModifier.defaultWeight())
        PlayButton(buttons, theme.pomo)
        Spacer(GlanceModifier.defaultWeight())
        SettingButton(theme.palette, sideWidth)
    }
}

@Composable
private fun PomoWideRow(view: PomodoroView, theme: WTheme, nowMs: Long, innerWidthDp: Float) {
    Row(
        modifier = GlanceModifier.fillMaxWidth().padding(start = POMO_PAD_H, top = POMO_WIDE_ROW_TOP, end = POMO_PAD_H),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val buttons = pomodoroButtons(view)
        PomoBar(view, theme, nowMs, pomoWideBarWidthDp(innerWidthDp), GlanceModifier.defaultWeight())
        Spacer(GlanceModifier.width(POMO_WIDE_BAR_GAP))
        StopButton(buttons.stopEnabled, theme.palette, POMO_SIDE_BTN_W_NARROW)
        Spacer(GlanceModifier.width(POMO_WIDE_BTN_GAP))
        PlayButton(buttons, theme.pomo)
        Spacer(GlanceModifier.width(POMO_WIDE_BTN_GAP))
        SettingButton(theme.palette, POMO_SIDE_BTN_W_NARROW)
    }
}

private fun commandAction(command: String): Action =
    actionRunCallback<PomodoroCommandAction>(actionParametersOf(PomodoroCommandAction.CommandParam to command))

/** 세션이 없으면 흐리게 두고 누를 수 없다 */
@Composable
private fun StopButton(enabled: Boolean, p: WPalette, width: Dp) {
    if (enabled) {
        IconCell("w_i_stop", p.fg, width, "그만하기", commandAction("reset"))
    } else {
        IconCell("w_i_stop", mixColor(p.fg, p.card, DISABLED_OPACITY), width, null, null)
    }
}

@Composable
private fun SettingButton(p: WPalette, width: Dp) {
    IconCell("w_i_setting", p.fg, width, "뽀모도로 설정", actionStartActivity(deepLinkIntent(DEEPLINK_POMODORO_SETTINGS)))
}

@Composable
private fun IconCell(icon: String, tint: Color, width: Dp, label: String?, action: Action?) {
    val cell = GlanceModifier.size(width, POMO_BTN_H)
    val modifier = if (label == null || action == null) cell else cell.semantics { contentDescription = label }.clickable(action)
    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        DotImage(icon, ICON_GRID, ICON_DP, tint)
    }
}

@Composable
private fun PlayButton(buttons: PomodoroButtons, pomo: WPomo) {
    val action = if (buttons.primaryCommand != null) {
        commandAction(buttons.primaryCommand)
    } else {
        actionStartActivity(deepLinkIntent(buttons.primaryDeepLink ?: DEEPLINK_POMODORO))
    }
    SteppedBox(
        frame = pomo.focus,
        fill = pomo.focus,
        size = DpSize(POMO_PLAY, POMO_PLAY),
        modifier = GlanceModifier.semantics { contentDescription = buttons.primaryLabel }.clickable(action),
    ) {
        DotImage(buttons.primaryIcon, ICON_GRID, ICON_DP, pomo.onFocus)
    }
}
