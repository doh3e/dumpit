package kr.dumpit.widget

import android.os.Bundle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** 앱 crispDp·웹 crispPx와 같은 식 — 원본 격자의 정수배만 쓴다 */
internal fun crispScale(baseDp: Float, gridPx: Int, density: Float): Int =
    max(1, (baseDp * density / gridPx).roundToInt())

/** 정수배를 지킨 채 폭이 maxWidthPx를 넘지 않을 때까지 k를 줄인다 — 비트맵 글자는 …로 자를 수 없어 넘치면 잘린다 */
internal fun fitScale(k: Int, gridWidthPx: Int, maxWidthPx: Float): Int =
    if (gridWidthPx <= 0 || maxWidthPx.isInfinite()) k
    else max(1, min(k, floor(maxWidthPx / gridWidthPx).toInt()))

/** DotPhrase가 maxWidth 없이 그리는 폭 */
internal fun dotPhraseWidthDp(res: String, targetDp: Float, density: Float): Float =
    (WidgetAssets.PHRASES[res]?.first ?: 0) * crispScale(targetDp, WidgetAssets.GALMURI_EM, density) / density

/** DotPhrase가 그리는 높이 — maxWidthDp는 DotPhrase와 같은 값을 넘긴다(넘치면 정수배가 줄어 높이도 준다) */
internal fun dotPhraseHeightDp(
    res: String,
    targetDp: Float,
    density: Float,
    maxWidthDp: Float = Float.POSITIVE_INFINITY,
): Float {
    val (gridWidth, gridHeight) = WidgetAssets.PHRASES[res] ?: return 0f
    return gridHeight * fitScale(crispScale(targetDp, WidgetAssets.GALMURI_EM, density), gridWidth, maxWidthDp * density) / density
}

/** DotImage가 그리는 한 변 — maxSizeDp는 DotImage와 같은 값을 넘긴다(넘치면 들 때까지 정수배를 줄인다) */
internal fun dotImageSizeDp(gridPx: Int, baseDp: Float, density: Float, maxSizeDp: Float = Float.POSITIVE_INFINITY): Float =
    gridPx * fitScale(crispScale(baseDp, gridPx, density), gridPx, maxSizeDp * density) / density

internal fun pxToDp(px: Int, density: Float): Dp = (px / density).dp

/** 삼성 One UI는 보고한 크기보다 작게 그리고 그 비율을 hsResizeRatio로 알린다 */
internal fun effectiveWidgetSize(reported: DpSize, resizeRatio: Float?): DpSize =
    if (resizeRatio != null && resizeRatio > 0f && resizeRatio < 1f) {
        DpSize(reported.width * resizeRatio, reported.height * resizeRatio)
    } else {
        reported
    }

internal fun insideRoundedRect(x: Float, y: Float, width: Float, height: Float, radius: Float): Boolean {
    if (x < 0f || y < 0f || x > width || y > height) return false
    val r = minOf(radius, width / 2f, height / 2f)
    val dx = x - x.coerceIn(r, width - r)
    val dy = y - y.coerceIn(r, height - r)
    return dx * dx + dy * dy <= r * r
}

internal data class GlyphPart(val res: String?, val advancePx: Int)

private const val DGM_FALLBACK_ADVANCE = 8

/** 공백·모르는 글자는 res = null. 모르는 글자 경고는 그리는 쪽(WidgetBitmaps)이 남긴다 */
internal fun dgmParts(text: String): List<GlyphPart> = text.map { ch ->
    val advance = WidgetAssets.DGM_ADVANCE[ch]
    if (ch == ' ' || advance == null) {
        GlyphPart(null, advance ?: DGM_FALLBACK_ADVANCE)
    } else {
        GlyphPart("w_g_${ch.code.toString(16)}", advance)
    }
}

internal fun dgmWidthPx(text: String): Int = dgmParts(text).sumOf { it.advancePx }

internal data class BarGeometry(
    val heightPx: Int,
    val trackTopPx: Int,
    val trackHeightPx: Int,
    val fillWidthPx: Int,
    val knobLeftPx: Int,
    val knobWidthPx: Int,
    val widthPx: Int,
)

private const val BAR_HEIGHT_DP = 12f
private const val BAR_KNOB_WIDTH_DP = 8f
private const val BAR_TRACK_TOP_DP = 4f
private const val BAR_TRACK_HEIGHT_DP = 4f

internal fun barGeometry(widthPx: Int, density: Float, fraction: Float): BarGeometry {
    fun px(dp: Float) = (dp * density).roundToInt()
    val knobWidth = px(BAR_KNOB_WIDTH_DP)
    val fill = (widthPx * (if (fraction.isNaN()) 0f else fraction.coerceIn(0f, 1f))).roundToInt()
    return BarGeometry(
        heightPx = px(BAR_HEIGHT_DP),
        trackTopPx = px(BAR_TRACK_TOP_DP),
        trackHeightPx = px(BAR_TRACK_HEIGHT_DP),
        fillWidthPx = fill,
        knobLeftPx = (fill - knobWidth / 2).coerceIn(0, max(0, widthPx - knobWidth)),
        knobWidthPx = knobWidth,
        widthPx = widthPx,
    )
}

/** 앱 PixelDots와 같은 식 */
internal fun dotCount(widthPx: Int, dotPx: Int, gapPx: Int): Int =
    max(0, (widthPx + gapPx) / (dotPx + gapPx))

private const val DOT_LINE_DP = 2f

/** 시안 점선은 점·간격·높이가 모두 2dp다 */
internal fun dotLineUnitPx(density: Float): Int = crispScale(DOT_LINE_DP, 1, density)

private const val HS_RESIZE_RATIO = "hsResizeRatio"

/** 값이 Float로도 Double로도 들어온다 — getFloat만 쓰면 Double일 때 기본값이 나온다 */
internal fun readResizeRatio(options: Bundle): Float? {
    @Suppress("DEPRECATION")
    return when (val value = options.get(HS_RESIZE_RATIO)) {
        is Float -> value
        is Double -> value.toFloat()
        else -> null
    }
}
