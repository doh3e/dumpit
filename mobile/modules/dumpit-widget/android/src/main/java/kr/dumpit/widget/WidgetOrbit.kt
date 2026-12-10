// 규칙 원본은 mobile/src/tasks/orbit.ts(activeHours·orbitPos·orbitLabelGap·layoutOrbitDots·planetCoversLabel)와
// components/home/OrbitLine.tsx(점 색·hot 판정) — 바꾸면 함께 고친다. 기대값 픽스처(widget-fixtures/today_model.expected.json)가 둘을 묶는다.
// clusterOrbitDots는 옮기지 않는다: 위젯 궤도선은 점마다 누르는 영역이 없는 그림 한 장이다.
package kr.dumpit.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.util.Log
import androidx.compose.ui.graphics.toArgb
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

// 시안 .orb(build_widgets_v1.py orbit()) — 모두 dp, 위끝 기준
private const val ORB_HEIGHT_DP = 66f

// compact는 위 "지금" 줄 12와 아래 시각 줄 12를 깎는다 — 남은 것은 모두 12 위로 올라간다
private const val ORB_COMPACT_HEIGHT_DP = 42f
private const val ORB_COMPACT_CUT_DP = 12f
private const val ORB_RAIL_INSET_DP = 2f
private const val ORB_PLANET_TOP_DP = 12f
private const val ORB_END_TOP_DP = 29f
private const val ORB_DOT_TOP_DP = 40f
private const val ORB_RAIL_TOP_DP = 45f
private const val ORB_TIME_TOP_DP = 54f
private const val ORB_DOT_DP = 12f
private const val ORB_TIME_FONT_DP = 11f
private const val ORB_NOW_FONT_DP = 12f
private const val ORB_PLANET_GRID = 32
private const val ORB_NOW_RES = "w_p_orbit_now"

private const val LABEL_MIN_GAP_PCT = 7.0
private const val LABEL_SPACE_DP = 4.0

// 앱 chromeTextWidth("00:00", 11) — 둥근모 ASCII 반각 0.5em × 5
private const val TIME_TEXT_DP = 27.5

/** 앱 설정은 자정 넘김(start > end)도 저장하지만 궤도선은 하루 한 줄이라 9~22로 대신한다 */
internal fun activeHours(start: Int?, end: Int?): Pair<Int, Int> =
    if (start != null && end != null && start >= 0 && end <= 24 && end > start) start to end
    else DEFAULT_START_HOUR to DEFAULT_END_HOUR

// 앱과 같은 판정을 내려면 Double로 센다 — Float 뺄셈은 간격 비교(7%·글자 간격)의 경계를 뒤집는다
private fun orbitPct(at: WidgetDateTime, start: Int, end: Int): Double {
    val (s, e) = activeHours(start, end)
    val pct = (at.hour + at.minute / 60.0 - s) / (e - s) * 100
    return floor(pct.coerceIn(0.0, 100.0) * 10 + 0.5) / 10
}

internal fun orbitPos(at: WidgetDateTime, start: Int, end: Int): Float = orbitPct(at, start, end).toFloat()

private fun labelGapPct(widthDp: Double): Double {
    val needed = if (widthDp > 0) (TIME_TEXT_DP + LABEL_SPACE_DP) / widthDp * 100 else 0.0
    return max(LABEL_MIN_GAP_PCT, needed)
}

internal fun orbitLabelGapPct(widthDp: Float): Float = labelGapPct(widthDp.toDouble()).toFloat()

enum class OrbitDotKind { Open, Done, Hot }

/** x·labelX는 비트맵 px 가운데다 */
data class OrbitDot(val x: Int, val time: String, val labelX: Int, val labelHidden: Boolean, val kind: OrbitDotKind)

/**
 * 비트맵 px. unitPx는 줄 두께·점선 칸·점 안쪽 테두리(2dp)다.
 * 양 끝 글자는 비트맵 양 끝에 붙는다(왼끝 = 줄 −2dp = 0, 오른끝 = 줄 끝 +2dp = widthPx).
 */
data class OrbitLayout(
    val widthPx: Int,
    val heightPx: Int,
    val railY: Int,
    val railLeft: Int,
    val railRight: Int,
    val goneRight: Int,
    val dots: List<OrbitDot>,
    val planetLeft: Int,
    val planetTop: Int,
    val planetSizePx: Int,
    val nowLabelX: Int?,
    val startLabel: String,
    val endLabel: String,
    val startLabelHidden: Boolean,
    val endLabelHidden: Boolean,
    val k: Int,
    val nowK: Int,
    val unitPx: Int,
    val dotSizePx: Int,
    val dotTop: Int,
    val endLabelTop: Int,
    val timeLabelTop: Int,
)

private fun orbitHourLabel(hour: Int): String = "${hour}시"

// 글자 상자 왼끝 = 가운데 − ⌈폭/2⌉. 가운데를 이 식으로 묶으면 홀수 폭도 비트맵 밖으로 나가지 않는다
private fun labelHalf(textWidth: Int) = (textWidth + 1) / 2

private fun labelLeft(center: Int, textWidth: Int) = center - labelHalf(textWidth)

private fun clampLabelCenter(x: Int, textWidth: Int, widthPx: Int): Int {
    val half = labelHalf(textWidth)
    return x.coerceIn(half, max(half, widthPx - textWidth + half))
}

/** 앱 planetCoversLabel을 px 상자로 */
private fun planetCoversLabel(planetLeft: Int, planetSize: Int, labelLeft: Int, labelWidth: Int): Boolean =
    labelWidth > 0 && planetLeft < labelLeft + labelWidth && planetLeft + planetSize > labelLeft

/**
 * innerWidthDp는 판 안쪽 폭(실효 위젯 폭 − 24)이다 — 보고 폭으로 재면 삼성에서 비트맵이 늘어난다. 줄은 좌우 2dp를 들인다.
 * compact는 높이 42dp이고 "지금"·시각 글자를 그리지 않는다.
 */
internal fun layoutOrbit(
    today: List<WidgetTask>,
    hotId: String?,
    now: WidgetDateTime,
    startHour: Int,
    endHour: Int,
    innerWidthDp: Float,
    density: Float,
    compact: Boolean,
): OrbitLayout {
    val (start, end) = activeHours(startHour, endHour)
    val cut = if (compact) ORB_COMPACT_CUT_DP else 0f
    fun px(dp: Float) = (dp * density).roundToInt()

    // 폭·높이는 내림 — 반올림하면 위젯이 준 칸을 1px 넘어 잘린다
    val widthPx = max(1, (innerWidthDp * density).toInt())
    val heightPx = max(1, ((if (compact) ORB_COMPACT_HEIGHT_DP else ORB_HEIGHT_DP) * density).toInt())
    val unit = dotLineUnitPx(density)
    val railLeft = px(ORB_RAIL_INSET_DP).coerceAtMost(widthPx / 2)
    val railRight = widthPx - railLeft
    val railWidth = railRight - railLeft
    fun xAt(pct: Double) = railLeft + (pct / 100 * railWidth).roundToInt()

    val k = crispScale(ORB_TIME_FONT_DP, WidgetAssets.DGM_EM, density)
    val nowK = crispScale(ORB_NOW_FONT_DP, WidgetAssets.GALMURI_EM, density)
    val gap = labelGapPct(innerWidthDp - 2.0 * ORB_RAIL_INSET_DP)

    // 앱 layoutOrbitDots: 위치순(같으면 시각, 그다음 넣은 순서 — sortedWith는 안정 정렬), 마지막으로 보인 글자와 gap 미만이면 숨김.
    // 위젯은 앱 간격을 넘어도 px로 겹치면 뒤 글자를 숨긴다. 겹치는 경우는 둘이다:
    // 비트맵 안으로 묶여 안쪽으로 밀린 줄 끝 글자, 그리고 k가 올림되는 밀도(2.25·2.5 등)에서 앱 간격(27.5+4dp)보다 넓게 그린 글자 —
    // 뒤의 경우는 줄 가운데서도 앱보다 글자가 적게 보인다
    var lastShownPct = Double.NEGATIVE_INFINITY
    var lastShownRight = Int.MIN_VALUE
    val dots = today
        .mapNotNull { t -> t.deadline?.takeIf { it.epochDay == now.epochDay }?.let { Triple(t, it, orbitPct(it, start, end)) } }
        .sortedWith(compareBy({ it.third }, { it.second }))
        .map { (task, deadline, pct) ->
            val x = xAt(pct)
            val time = hhmm(deadline)
            val textWidth = dgmWidthPx(time) * k
            val labelX = clampLabelCenter(x, textWidth, widthPx)
            val left = labelLeft(labelX, textWidth)
            val hidden = compact || pct - lastShownPct < gap || left < lastShownRight
            if (!hidden) {
                lastShownPct = pct
                lastShownRight = left + textWidth
            }
            val kind = when {
                task.done -> OrbitDotKind.Done
                task.taskId == hotId -> OrbitDotKind.Hot
                else -> OrbitDotKind.Open
            }
            OrbitDot(x, time, labelX, hidden, kind)
        }

    // 앱은 행성이 틀 밖으로 나가도 보이지만 비트맵 밖은 잘린다 — 활동시간 밖(줄 끝)에서도 행성 전체가 보이게 안으로 묶는다
    val nowX = xAt(orbitPct(now, start, end))
    val planetSize = ORB_PLANET_GRID * crispScale(ORB_PLANET_GRID.toFloat(), ORB_PLANET_GRID, density)
    val planetLeft = (nowX - planetSize / 2).coerceIn(0, max(0, widthPx - planetSize))
    val nowWidth = WidgetAssets.PHRASES.getValue(ORB_NOW_RES).first * nowK

    val startLabel = orbitHourLabel(start)
    val endLabel = orbitHourLabel(end)
    val startWidth = dgmWidthPx(startLabel) * k
    val endWidth = dgmWidthPx(endLabel) * k

    return OrbitLayout(
        widthPx = widthPx,
        heightPx = heightPx,
        railY = px(ORB_RAIL_TOP_DP - cut),
        railLeft = railLeft,
        railRight = railRight,
        goneRight = nowX,
        dots = dots,
        planetLeft = planetLeft,
        planetTop = px(ORB_PLANET_TOP_DP - cut),
        planetSizePx = planetSize,
        nowLabelX = if (compact) null else clampLabelCenter(planetLeft + planetSize / 2, nowWidth, widthPx),
        startLabel = startLabel,
        endLabel = endLabel,
        startLabelHidden = planetCoversLabel(planetLeft, planetSize, 0, startWidth),
        endLabelHidden = planetCoversLabel(planetLeft, planetSize, widthPx - endWidth, endWidth),
        k = k,
        nowK = nowK,
        unitPx = unit,
        dotSizePx = px(ORB_DOT_DP),
        dotTop = px(ORB_DOT_TOP_DP - cut),
        endLabelTop = px(ORB_END_TOP_DP - cut),
        timeLabelTop = px(ORB_TIME_TOP_DP - cut).coerceAtMost(heightPx - WidgetAssets.DGM_CELL_H * k),
    )
}

data class OrbitColors(
    val rail: Int,
    val gone: Int,
    val card: Int,
    val pxLine: Int,
    val doneFill: Int,
    val hotFill: Int,
    val hotLine: Int,
    val label: Int,
    val hotLabel: Int,
    val nowLabel: Int,
) {
    companion object {
        fun from(p: WPalette) = OrbitColors(
            rail = p.sub.toArgb(),
            gone = p.accentFill.toArgb(),
            card = p.card.toArgb(),
            pxLine = p.pxLine.toArgb(),
            doneFill = p.accentFill.toArgb(),
            hotFill = p.warn.toArgb(),
            hotLine = p.warnText.toArgb(),
            label = p.sub.toArgb(),
            hotLabel = p.warnText.toArgb(),
            nowLabel = p.accentText.toArgb(),
        )
    }
}

/** 사각형과 정수배 비트맵만 정수 좌표에 찍는다. 매 렌더 새로 만들고 캐시하지 않는다(지금 위치가 분마다 바뀐다). */
object OrbitBitmap {
    private const val TAG = "DumpitWidget"
    private val warnedPlanets = ConcurrentHashMap.newKeySet<String>()

    /** planetRes는 32칸 1배 행성 PNG(w_planet_<이름>)다. 다른 크기면 그리지 않는다. */
    fun draw(context: Context, layout: OrbitLayout, colors: OrbitColors, planetRes: String): Bitmap {
        val l = layout
        val out = Bitmap.createBitmap(l.widthPx, l.heightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        // new Paint()는 기기에 따라 FILTER_BITMAP_FLAG가 켜진 채 나온다. 비트맵용은 색을 바꾸지 않는다 — 색 알파가 비트맵에 곱해진다
        val rectPaint = Paint().apply {
            isAntiAlias = false
            style = Paint.Style.FILL
        }
        val bitmapPaint = Paint().apply {
            isAntiAlias = false
            isFilterBitmap = false
        }
        fun fill(left: Int, top: Int, right: Int, bottom: Int, color: Int) {
            if (right <= left || bottom <= top) return
            rectPaint.color = color
            canvas.drawRect(Rect(left, top, right, bottom), rectPaint)
        }
        fun stamp(bitmap: Bitmap, left: Int, top: Int) =
            canvas.drawBitmap(bitmap, left.toFloat(), top.toFloat(), bitmapPaint)

        val u = l.unitPx
        if (l.railRight > l.railLeft) {
            stamp(WidgetBitmaps.dottedLine(l.railRight - l.railLeft, u, colors.rail), l.railLeft, l.railY)
        }
        fill(l.railLeft, l.railY, l.goneRight, l.railY + u, colors.gone)

        if (!l.startLabelHidden) stamp(WidgetBitmaps.dgmRun(context, l.startLabel, l.k, colors.label), 0, l.endLabelTop)
        if (!l.endLabelHidden) {
            val end = WidgetBitmaps.dgmRun(context, l.endLabel, l.k, colors.label)
            stamp(end, l.widthPx - end.width, l.endLabelTop)
        }

        val size = l.dotSizePx
        for (dot in l.dots) {
            val (edge, inner) = when (dot.kind) {
                OrbitDotKind.Done -> colors.doneFill to colors.doneFill
                OrbitDotKind.Hot -> colors.hotLine to colors.hotFill
                OrbitDotKind.Open -> colors.pxLine to colors.card
            }
            val left = dot.x - size / 2
            fill(left, l.dotTop, left + size, l.dotTop + size, edge)
            fill(left + u, l.dotTop + u, left + size - u, l.dotTop + size - u, inner)
        }
        for (dot in l.dots) {
            if (dot.labelHidden) continue
            val color = if (dot.kind == OrbitDotKind.Hot) colors.hotLabel else colors.label
            val text = WidgetBitmaps.dgmRun(context, dot.time, l.k, color)
            stamp(text, labelLeft(dot.labelX, text.width), l.timeLabelTop)
        }

        // 32칸이 아닌 원본을 정수배로 키우면 줄 전체를 덮는다 — 1배 원본 폭을 먼저 확인한다
        val sourceWidth = WidgetBitmaps.image(context, planetRes, 1, null).width
        if (sourceWidth == ORB_PLANET_GRID) {
            stamp(WidgetBitmaps.image(context, planetRes, l.planetSizePx / ORB_PLANET_GRID, null), l.planetLeft, l.planetTop)
        } else if (warnedPlanets.add(planetRes)) {
            Log.w(TAG, "궤도선 행성은 ${ORB_PLANET_GRID}칸 1배 PNG여야 한다: $planetRes (폭 $sourceWidth)")
        }
        l.nowLabelX?.let { center ->
            val now = WidgetBitmaps.phrase(context, ORB_NOW_RES, l.nowK, colors.nowLabel)
            stamp(now, labelLeft(center, now.width), 0)
        }
        return out
    }
}
