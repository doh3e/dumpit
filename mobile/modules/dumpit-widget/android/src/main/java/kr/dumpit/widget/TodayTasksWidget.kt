package kr.dumpit.widget

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.util.TypedValue
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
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
import androidx.glance.layout.fillMaxHeight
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
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.floor
import kotlin.math.max

const val DEEPLINK_HOME = "dumpit:///"
const val DEEPLINK_POMODORO = "dumpit:///pomodoro"

// 시안 today_widget()·.tw CSS(build_widgets_v1.py) — 모두 dp
internal val TODAY_PAD_H = 12.dp
internal val TODAY_PAD_V = 8.dp
internal val TODAY_PAD_V_SHORT = 4.dp
internal val TODAY_HERO_H = 85.dp
internal val ORBIT_H = 66.dp
internal val ORBIT_H_COMPACT = 42.dp
internal val ROWS_GAP = 6.dp
internal val ROW_H = 40.dp

private val TODAY_MIN_W = 200.dp
private val SHORT_MIN_H = TODAY_PAD_V_SHORT * 2 + TODAY_HERO_H + ORBIT_H_COMPACT
private val REGULAR_MIN_H = TODAY_PAD_V * 2 + TODAY_HERO_H + ORBIT_H
private const val MAX_ROWS = 3

// 히어로 틀은 2dp 십자라 시안 .pxf의 margin 2 자리에 들어간다. 큰 체크·줄 체크 틀도 같다(시안 box-shadow 틀)
private val HERO_FRAME = 2.dp
private val HERO_PAD_START = 12.dp
private val HERO_PAD_END = 10.dp
private val HERO_PAD_V = 8.dp
private val HERO_GAP = 10.dp
private val HERO_LINE_GAP = 2.dp
private val BIG_CHECK_BOX = 40.dp
private val BIG_CHECK_DROP_W = 36.dp
private val BIG_CHECK_DROP_H = 4.dp
private val BIG_CHECK_LABEL_GAP = 6.dp
private val BIG_CHECK_LABEL_H = 15.dp

// 85 히어로의 틀·여백 안 높이 — 큰 체크 열(시안 65)과 완주 그림이 이 안에 든다
private val HERO_CONTENT_H = TODAY_HERO_H - HERO_FRAME * 2 - HERO_PAD_V * 2

private val ROW_PAD_H = 2.dp
private val ROW_GAP = 8.dp
private val ROW_CHECK_BOX = 20.dp

private const val HERO_NOW_DP = 12f
private const val HERO_PHRASE_DP = 15f
private const val HERO_NEXT_SP = 12f
private const val COMPLETE_RES = "w_p_complete"
private const val COMPLETE_DP = 12f
private const val FINISH_RES = "w_a_finish"
private const val FINISH_GRID = 32
private const val FINISH_DP = 64f

// Glance에는 알파가 없다 — 시안 opacity를 카드색과 미리 섞는다
private const val CHECK_MARK_OPACITY = 0.16f
private const val DISABLED_OPACITY = 0.35f

internal sealed interface TodayLayout {
    data object ResizeRequired : TodayLayout
    data object Short : TodayLayout
    data class Regular(val rows: Int) : TodayLayout
}

/** effective는 실효 크기(effectiveWidgetSize)다 */
internal fun todayLayoutFor(effective: DpSize): TodayLayout = when {
    effective.width < TODAY_MIN_W || effective.height < SHORT_MIN_H -> TodayLayout.ResizeRequired
    effective.height < REGULAR_MIN_H -> TodayLayout.Short
    else -> TodayLayout.Regular(
        floor((effective.height - REGULAR_MIN_H - ROWS_GAP) / ROW_H).toInt().coerceIn(0, MAX_ROWS),
    )
}

/** 완주 그림 한 변 — 기본 정수배가 85 히어로 내용 높이를 넘는 밀도(2.25·2.75 등)에서는 들 때까지 정수배를 줄인다 */
internal fun finishImageSizeDp(density: Float): Float = dotImageSizeDp(FINISH_GRID, FINISH_DP, density, HERO_CONTENT_H.value)

/**
 * 완주 + 다음 줄 히어로 높이(틀 포함) — 글자 열(지금 할 일·완주 두 줄·다음 줄)과 완주 그림 중 높은 쪽이고 TODAY_HERO_H보다 낮지 않다.
 * nextLineDp는 TypedValue로 잰 다음 줄 글자 크기의 줄 높이다. HeroText 완주 분기와 같은 구성이어야 한다(바꾸면 함께 고친다)
 */
internal fun heroDoneNextHeightDp(innerWidthDp: Float, density: Float, nextLineDp: Float): Float {
    val finishDp = finishImageSizeDp(density)
    val maxWidthDp = heroTextMaxWidthDp(innerWidthDp, finishDp)
    fun phrase(res: String, targetDp: Float) = dotPhraseHeightDp(res, targetDp, density, maxWidthDp)
    val column = phrase("w_p_now", HERO_NOW_DP) + phrase("w_p_alldone_1", HERO_PHRASE_DP) +
        phrase("w_p_alldone_2", HERO_PHRASE_DP) + nextLineDp + HERO_LINE_GAP.value * 3
    val chrome = (HERO_FRAME * 2 + HERO_PAD_V * 2).value
    return max(TODAY_HERO_H.value, chrome + max(column, finishDp))
}

/** 다음 줄은 커진 히어로 아래에 궤도선(ORBIT_H)이 온전히 남을 때만 보인다 — 시안 4×2(170)에는 들지 않는다 */
internal fun showDoneNextLine(effective: DpSize, heroDoneNextHeightDp: Float): Boolean =
    effective.height.value >= (TODAY_PAD_V * 2 + ORBIT_H).value + heroDoneNextHeightDp

internal sealed interface TodayPresentation {
    data object Login : TodayPresentation
    data class Ready(val view: TodayView) : TodayPresentation
}

internal fun todayPresentation(snapshot: TodaySnapshot?, view: TodayView?): TodayPresentation =
    if (snapshot == null || !snapshot.loggedIn || view == null) TodayPresentation.Login else TodayPresentation.Ready(view)

/** 완주 화면에도 지난 일이 히어로 후보로 남을 수 있다 — 마감 줄은 할 일 상태에서만 */
internal fun heroDueLine(view: TodayView): String? {
    val due = view.dueText?.takeIf { view.state == TodayState.Task } ?: return null
    return if (view.overdue) "$due 마감 지남" else "$due 마감"
}

internal fun heroNextLine(view: TodayView?, showDoneNext: Boolean): String? = when (view?.state) {
    TodayState.Empty -> view?.nextText
    TodayState.Done -> view?.nextText?.takeIf { showDoneNext }
    else -> null
}

/** 고정 문구는 w_p_* PNG와 같은 글이다 */
internal fun heroDescription(view: TodayView?, nextLine: String?): String {
    val heading = when (view?.state) {
        null -> "로그인이 필요해요"
        TodayState.Task -> view?.hero?.title.orEmpty()
        TodayState.Done -> "오늘 할 일을 완주했어요"
        TodayState.Empty -> "지금 할 일이 없어요"
    }
    return listOfNotNull("지금 할 일", heading, view?.let(::heroDueLine), nextLine).joinToString(", ")
}

/** 궤도선 행성은 32칸 정지 그림이다 */
internal fun orbitPlanetRes(planet: String): String =
    "w_planet_${planet.takeIf { it in WidgetAssets.PLANETS } ?: "default"}"

/** 시안 .hck 폭 48 — 완료하기 글자가 정수배로 더 넓게 그려지는 밀도(2.5·2.625 등)에서는 글자 폭 */
internal fun bigCheckWidthDp(density: Float): Float =
    maxOf(WIDGET_TOUCH_SIZE.value, dotPhraseWidthDp(COMPLETE_RES, COMPLETE_DP, density))

// 시안 체크 열 65 = 틀 40 + 받침 4 + 사이 6 + 글자 15. 정수배 글자가 15보다 높게 그려지는 밀도(1.5·2.5·2.625 등)에서는
// 사이를 줄여 열 높이를 지킨다 — 열이 높아지면 TODAY_HERO_H를 넘어 궤도선 아래가 잘린다
internal fun bigCheckLabelGapDp(density: Float): Float {
    val overflow = max(0f, dotPhraseHeightDp(COMPLETE_RES, COMPLETE_DP, density) - BIG_CHECK_LABEL_H.value)
    return max(0f, BIG_CHECK_LABEL_GAP.value - overflow)
}

internal fun bigCheckColumnHeightDp(density: Float): Float =
    BIG_CHECK_BOX.value + BIG_CHECK_DROP_H.value + bigCheckLabelGapDp(density) +
        dotPhraseHeightDp(COMPLETE_RES, COMPLETE_DP, density)

/**
 * 첫 composition 보완은 themeJsonForRender와 같은 이유다. 오늘 키는 로그아웃해도 지우지 않고 로그아웃 스냅샷으로
 * 덮으므로(clearWidgetMirrors) 보완값이 옛 로그인 화면을 되살리지 않는다. 뽀모도로 키는 로그아웃에서 지워지므로
 * 같은 보완을 쓰면 끝난 집중이 히어로로 돌아온다 — 쓰지 않는다.
 */
internal fun todaySnapshotForRender(currentStateJson: String?, startupJson: String?): TodaySnapshot? =
    TodaySnapshot.from(currentStateJson ?: startupJson)

/** 줄이 그리는 시각 글자(hhmm)와 같은 형식으로 읽는다 */
internal fun rowOpenDescription(task: WidgetTask): String =
    task.deadline?.let { "${task.title}, ${hhmm(it)} 마감, 열기" } ?: "${task.title} 열기"

/** rightColumnDp가 0이면 오른쪽 열과 사이 간격이 없다(로그인) */
internal fun heroTextMaxWidthDp(innerWidthDp: Float, rightColumnDp: Float): Float {
    val chrome = HERO_FRAME * 2 + HERO_PAD_START + HERO_PAD_END
    val side = if (rightColumnDp > 0f) HERO_GAP.value + rightColumnDp else 0f
    return innerWidthDp - chrome.value - side
}

// setPackage로 우리 앱에 고정한다 — dumpit 스킴은 검증되지 않은 커스텀 스킴이라, 암시적
// 인텐트로 두면 같은 스킴을 선언한 다른 앱이 위젯 탭의 후보로 끼어들 수 있다.
@Composable
fun deepLinkIntent(url: String): Intent =
    Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(LocalContext.current.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

class TodayTasksWidget : GlanceAppWidget() {
    // Glance가 보장하는 무효화 경로는 "위젯 상태(stateDefinition) 변경 → update()" 조합뿐이다 —
    // 활성 세션에서 update()/updateAll()만으로는(외부 데이터만 바뀐 경우) 재구성이 안 되는
    // 확정 버그가 있어, SharedPreferences 스냅샷을 이 상태로 이관한다(WidgetStore.pushTodayState
    // 등이 기록).
    override val stateDefinition: GlanceStateDefinition<Preferences> = PreferencesGlanceStateDefinition

    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        // 세션 시작 시 1회: 주기 onUpdate(30분)·재부팅 등으로 렌더될 때 미러가 오래됐거나 v2가 아니면
        // 서버에서 직접 갱신. 앱발 미러 직후(updatedAt 신선)는 건너뛰어 불필요한 네트워크를 막는다.
        // 신선도 판정은 SharedPreferences(비컴포즈 문맥) 읽기로 한다.
        val initial = TodaySnapshot.from(WidgetStore.read(context, WidgetStore.KEY_TODAY))
        if (initial == null || initial.isStale(System.currentTimeMillis())) {
            withContext(Dispatchers.IO) { WidgetApi.refreshToday(context) }
        }
        // 세션 시작 시 SharedPreferences의 최신 스냅샷을 Glance 상태로 동기화해둔다 — 앱 업데이트
        // 직후처럼 이 GlanceId에 한 번도 상태가 쓰인 적 없을 수 있고(신선도 게이트를 안 탄 경우도
        // 포함), 매 provideGlance마다 맞춰야 한다. Glance 1.1.1 세션은 이 쓰기보다 먼저 상태를
        // 캡처하므로 첫 composition은 아래 themeJson 보완값을 사용하고, 이후 update()는 currentState를 쓴다.
        // 테마·뽀모도로도 같은 이유로 함께 동기화한다(테마는 색·무늬·행성, 뽀모도로는 집중 중인 할 일을 히어로로).
        val latest = WidgetStore.read(context, WidgetStore.KEY_TODAY)
        val themeJson = WidgetStore.read(context, WidgetStore.KEY_THEME)
        val pomodoroJson = WidgetStore.read(context, WidgetStore.KEY_POMODORO)
        updateAppWidgetState(context, id) { prefs ->
            if (latest == null) prefs.remove(WidgetStore.TODAY_STATE_KEY) else prefs[WidgetStore.TODAY_STATE_KEY] = latest
            if (themeJson == null) prefs.remove(WidgetStore.THEME_STATE_KEY) else prefs[WidgetStore.THEME_STATE_KEY] = themeJson
            if (pomodoroJson == null) prefs.remove(WidgetStore.POMODORO_STATE_KEY) else prefs[WidgetStore.POMODORO_STATE_KEY] = pomodoroJson
        }
        provideContent {
            // 재구성마다 Glance 상태를 읽는다 — SharedPreferences 직접 읽기(구 방식)는 활성 세션
            // 생존 중 스테일해질 수 있다(실기기 확정 버그). remember로 감싸지 말 것 — 감싸면 다시
            // 스테일해진다.
            val state = currentState<Preferences>()
            val snapshot = todaySnapshotForRender(state[WidgetStore.TODAY_STATE_KEY], latest)
            // mode="system"일 때만 쓰이는 기기 다크 여부 — 런처 프로세스가 아니라 이 앱 리소스
            // 설정을 본다(위젯 호스트는 앱 컨텍스트를 상속한다).
            val systemDark = (LocalContext.current.resources.configuration.uiMode and
                Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
            val theme = WidgetTheme.resolve(
                themeJsonForRender(state[WidgetStore.THEME_STATE_KEY], themeJson),
                systemDark,
            )
            // 집중·오늘 묶음·궤도선 위치는 그리는 시각으로 정한다. 마감 시각에는 다시 그리지 않으므로
            // 미러·새로고침·주기 갱신 전까지 이 시각에 머문다.
            val nowMs = System.currentTimeMillis()
            val now = wallClock(nowMs)
            val focusTaskId = focusTaskIdOf(PomodoroSnapshot.from(state[WidgetStore.POMODORO_STATE_KEY]), nowMs)
            val view = snapshot?.takeIf { it.loggedIn }?.let { resolveToday(it, focusTaskId, now) }
            val effective = effectiveWidgetSize(LocalSize.current, readResizeRatio(LocalAppWidgetOptions.current))
            TodayContent(todayPresentation(snapshot, view), snapshot, theme, now, effective)
        }
    }
}

@Composable
internal fun TodayContent(
    presentation: TodayPresentation,
    snapshot: TodaySnapshot?,
    theme: WTheme,
    now: WidgetDateTime,
    effective: DpSize,
) {
    val home = actionStartActivity(deepLinkIntent(DEEPLINK_HOME))
    val layout = todayLayoutFor(effective)
    if (layout == TodayLayout.ResizeRequired) {
        WidgetResizeNotice(theme, home)
    } else {
        val short = layout == TodayLayout.Short
        // 비트맵 폭은 실효 폭에서 잰다 — 보고 폭으로 재면 삼성에서 넘친다
        val innerWidthDp = effective.width.value - TODAY_PAD_H.value * 2
        val p = theme.palette
        NotchedPanel(p.bg, theme.patternRes, GlanceModifier.fillMaxSize()) {
            Column(
                modifier = GlanceModifier.fillMaxSize()
                    .padding(horizontal = TODAY_PAD_H, vertical = if (short) TODAY_PAD_V_SHORT else TODAY_PAD_V),
                verticalAlignment = if (presentation is TodayPresentation.Ready) Alignment.Top else Alignment.CenterVertically,
            ) {
                when (presentation) {
                    TodayPresentation.Login -> TodayHero(null, showDoneNext = false, innerWidthDp, TODAY_HERO_H, p, home)
                    is TodayPresentation.Ready -> {
                        val view = presentation.view
                        val metrics = LocalContext.current.resources.displayMetrics
                        val nextLineDp = pomoLineDp(
                            TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, HERO_NEXT_SP, metrics) / metrics.density,
                        )
                        val doneNextHeightDp = heroDoneNextHeightDp(innerWidthDp, metrics.density, nextLineDp)
                        val showDoneNext = showDoneNextLine(effective, doneNextHeightDp)
                        val heroHeight = if (view.state == TodayState.Done && showDoneNext) doneNextHeightDp.dp else TODAY_HERO_H
                        TodayHero(view, showDoneNext, innerWidthDp, heroHeight, p, home)
                        // 새로고침 칸은 히어로와 줄을 뺀 남는 높이 전부다 — compact 궤도선(42)만으로는 48에 모자란다(삼성 4×2 Short)
                        Box(
                            modifier = GlanceModifier.defaultWeight().fillMaxWidth()
                                .semantics { contentDescription = "오늘 할 일 새로고침" }
                                .clickable(actionRunCallback<RefreshTodayAction>()),
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            TodayOrbit(
                                view,
                                snapshot?.startHour ?: DEFAULT_START_HOUR,
                                snapshot?.endHour ?: DEFAULT_END_HOUR,
                                now, theme, innerWidthDp, compact = short,
                            )
                        }
                        val rows = (layout as? TodayLayout.Regular)?.let { todayRows(view, it.rows, now) }.orEmpty()
                        if (rows.isNotEmpty()) TodayRows(rows, innerWidthDp, p, home)
                    }
                }
            }
        }
    }
}

@Composable
private fun TodayHero(view: TodayView?, showDoneNext: Boolean, innerWidthDp: Float, height: Dp, p: WPalette, home: Action) {
    val density = widgetDensity()
    val rightWidthDp = when {
        view == null -> 0f
        view.state == TodayState.Done -> finishImageSizeDp(density)
        else -> bigCheckWidthDp(density)
    }
    SteppedBox(frame = p.pxLine, fill = p.card, height = height) {
        Row(
            modifier = GlanceModifier.fillMaxWidth()
                .padding(start = HERO_PAD_START, top = HERO_PAD_V, end = HERO_PAD_END, bottom = HERO_PAD_V),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeroText(view, showDoneNext, heroTextMaxWidthDp(innerWidthDp, rightWidthDp), p, home, GlanceModifier.defaultWeight())
            if (view != null) {
                Spacer(GlanceModifier.width(HERO_GAP))
                if (view.state == TodayState.Done) {
                    DotImage(FINISH_RES, FINISH_GRID, FINISH_DP, null, maxSizeDp = HERO_CONTENT_H.value)
                } else {
                    BigCheck(view, rightWidthDp, p)
                }
            }
        }
    }
}

/** 도트 문구는 정수배라 남는 폭을 넘으면 잘린다 — maxWidthDp 안에 들 때까지 정수배를 줄인다 */
@Composable
private fun HeroText(
    view: TodayView?,
    showDoneNext: Boolean,
    maxWidthDp: Float,
    p: WPalette,
    home: Action,
    modifier: GlanceModifier,
) {
    val next = heroNextLine(view, showDoneNext)
    val due = view?.let(::heroDueLine)
    val description = heroDescription(view, next)
    Column(modifier = modifier.semantics { contentDescription = description }.clickable(home)) {
        DotPhrase("w_p_now", HERO_NOW_DP, p.accentText, maxWidthDp = maxWidthDp)
        Spacer(GlanceModifier.height(HERO_LINE_GAP))
        when (view?.state) {
            null -> DotPhrase("w_p_login", HERO_PHRASE_DP, p.sub, maxWidthDp = maxWidthDp)
            TodayState.Task -> {
                Text(
                    view?.hero?.title.orEmpty(), maxLines = 1,
                    style = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Bold, color = ColorProvider(p.fg)),
                )
                if (due != null) {
                    Spacer(GlanceModifier.height(HERO_LINE_GAP))
                    DotRun(due, 13f, if (view?.overdue == true) p.dangerText else p.warnText, maxWidthDp = maxWidthDp)
                }
            }
            TodayState.Done -> {
                DotPhrase("w_p_alldone_1", HERO_PHRASE_DP, p.fg, maxWidthDp = maxWidthDp)
                Spacer(GlanceModifier.height(HERO_LINE_GAP))
                DotPhrase("w_p_alldone_2", HERO_PHRASE_DP, p.fg, maxWidthDp = maxWidthDp)
            }
            TodayState.Empty -> DotPhrase("w_p_empty", HERO_PHRASE_DP, p.fg, maxWidthDp = maxWidthDp)
        }
        if (next != null) {
            Spacer(GlanceModifier.height(HERO_LINE_GAP))
            Text(next, maxLines = 1, style = TextStyle(fontSize = HERO_NEXT_SP.sp, color = ColorProvider(p.sub)))
        }
    }
}

/** 빈 날은 앱처럼 흐리게 두고 누를 수 없다 */
@Composable
private fun BigCheck(view: TodayView, widthDp: Float, p: WPalette) {
    val task = view.hero?.takeIf { view.state == TodayState.Task }
    fun tone(color: Color) = if (task == null) mixColor(color, p.card, DISABLED_OPACITY) else color
    val column = GlanceModifier.width(widthDp.dp)
    val modifier = if (task == null) column else column
        .semantics { contentDescription = "${task.title} 완료" }
        .clickable(actionRunCallback<ToggleTaskAction>(actionParametersOf(ToggleTaskAction.TaskIdParam to task.taskId)))
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        SteppedBox(frame = tone(p.accentFill), fill = p.card, size = DpSize(BIG_CHECK_BOX, BIG_CHECK_BOX)) {
            DotImage("w_m_check", 12, 24f, tone(mixColor(p.accentFill, p.card, CHECK_MARK_OPACITY)))
        }
        Box(modifier = GlanceModifier.size(BIG_CHECK_DROP_W, BIG_CHECK_DROP_H).background(tone(p.accentDrop))) {}
        Spacer(GlanceModifier.height(bigCheckLabelGapDp(widgetDensity()).dp))
        DotPhrase(COMPLETE_RES, COMPLETE_DP, tone(p.accentText))
    }
}

@Composable
private fun TodayOrbit(
    view: TodayView,
    startHour: Int,
    endHour: Int,
    now: WidgetDateTime,
    theme: WTheme,
    innerWidthDp: Float,
    compact: Boolean,
) {
    val context = LocalContext.current
    val density = widgetDensity()
    val layout = layoutOrbit(view.today, view.hotId, now, startHour, endHour, innerWidthDp, density, compact)
    val bitmap = OrbitBitmap.draw(context, layout, OrbitColors.from(theme.palette), orbitPlanetRes(theme.planetSuffix))
    ExactBitmap(bitmap, density, GlanceModifier)
}

@Composable
private fun TodayRows(rows: List<WidgetTask>, innerWidthDp: Float, p: WPalette, home: Action) {
    Column(modifier = GlanceModifier.fillMaxWidth().padding(top = ROWS_GAP)) {
        rows.forEach { TodayRow(it, innerWidthDp, p, home) }
    }
}

/** 체크 칸은 48×40이다 — 줄 높이가 40이라 계획에서 정한 예외(시안 4×3 설명) */
@Composable
private fun TodayRow(task: WidgetTask, innerWidthDp: Float, p: WPalette, home: Action) {
    Box(modifier = GlanceModifier.fillMaxWidth().height(ROW_H)) {
        Row(
            modifier = GlanceModifier.fillMaxSize().padding(horizontal = ROW_PAD_H),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = GlanceModifier.size(WIDGET_TOUCH_SIZE, ROW_H)
                    .semantics { contentDescription = "${task.title} 완료" }
                    .clickable(actionRunCallback<ToggleTaskAction>(actionParametersOf(ToggleTaskAction.TaskIdParam to task.taskId))),
                contentAlignment = Alignment.Center,
            ) {
                SteppedBox(frame = p.pxLine, fill = p.card, size = DpSize(ROW_CHECK_BOX, ROW_CHECK_BOX)) {}
            }
            Spacer(GlanceModifier.width(ROW_GAP))
            DotImage("w_i_cat_${task.category}", 24, 24f, null)
            Spacer(GlanceModifier.width(ROW_GAP))
            Box(
                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                    .semantics { contentDescription = rowOpenDescription(task) }.clickable(home),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(task.title, maxLines = 1, style = TextStyle(fontSize = 14.sp, color = ColorProvider(p.fg)))
            }
            Spacer(GlanceModifier.width(ROW_GAP))
            task.deadline?.let { DotRun(hhmm(it), 12f, p.sub) }
        }
        // 시안 .trow::before — 줄 맨 위에 겹쳐 그린다
        DotLine(p.pxDot, innerWidthDp)
    }
}
