package kr.dumpit.widget

import android.graphics.Bitmap
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.background
import androidx.glance.layout.*
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.unit.ColorProvider
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle

internal val WIDGET_TOUCH_SIZE = 48.dp

@Composable
fun drawableId(name: String): Int {
    val context = LocalContext.current
    return context.resources.getIdentifier(name, "drawable", context.packageName)
}

@Composable
internal fun WidgetResizeNotice(theme: WTheme, onClick: Action) {
    NotchedPanel(
        color = theme.palette.bg,
        patternRes = null,
        modifier = GlanceModifier.fillMaxSize()
            .semantics { contentDescription = "위젯 크기를 키워주세요. 앱 열기" }.clickable(onClick),
    ) {
        Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("위젯 크기를 키워주세요", maxLines = 2,
                style = TextStyle(fontSize = 12.sp, color = ColorProvider(theme.palette.fg), textAlign = TextAlign.Center))
        }
    }
}

/** 십자 두 층이 모서리 inset×inset 칸을 비워 계단 모서리를 만든다 */
@Composable
private fun NotchedCross(color: Color, inset: Dp) {
    Box(modifier = GlanceModifier.fillMaxSize().padding(horizontal = inset)) {
        Box(modifier = GlanceModifier.fillMaxSize().background(color)) {}
    }
    Box(modifier = GlanceModifier.fillMaxSize().padding(vertical = inset)) {
        Box(modifier = GlanceModifier.fillMaxSize().background(color)) {}
    }
}

private val NOTCH = 2.dp

@Composable
internal fun NotchedPanel(
    color: Color,
    patternRes: String?,
    modifier: GlanceModifier = GlanceModifier,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val patternId = patternRes?.let { drawableId(it) } ?: 0
    Box(modifier = modifier) {
        NotchedCross(color, NOTCH)
        if (patternId != 0) {
            val pattern = RemoteViews(context.packageName, R.layout.widget_pattern).apply {
                setImageViewResource(R.id.widget_pattern, patternId)
            }
            Box(modifier = GlanceModifier.fillMaxSize().padding(NOTCH)) {
                AndroidRemoteViews(remoteViews = pattern, modifier = GlanceModifier.fillMaxSize())
            }
        }
        content()
    }
}

/**
 * 크기를 꼭 받는다 — 층이 fillMaxSize라, 높이·폭을 비우면 Glance normalizeSizes가 상자를 fillMaxHeight·fillMaxWidth로
 * 올려 내용 크기가 아니라 남은 높이·폭을 다 차지한다. size는 틀(2×thickness)을 포함한다
 */
@Composable
internal fun SteppedBox(
    frame: Color,
    fill: Color,
    size: DpSize,
    modifier: GlanceModifier = GlanceModifier,
    thickness: Dp = 2.dp,
    content: @Composable () -> Unit,
) = SteppedLayers(frame, fill, modifier.size(size.width, size.height), thickness, content)

/** 가득 폭 × height — height는 틀을 포함한다 */
@Composable
internal fun SteppedBox(
    frame: Color,
    fill: Color,
    height: Dp,
    modifier: GlanceModifier = GlanceModifier,
    thickness: Dp = 2.dp,
    content: @Composable () -> Unit,
) = SteppedLayers(frame, fill, modifier.fillMaxWidth().height(height), thickness, content)

@Composable
private fun SteppedLayers(frame: Color, fill: Color, modifier: GlanceModifier, thickness: Dp, content: @Composable () -> Unit) {
    Box(modifier = modifier) {
        NotchedCross(frame, thickness)
        Box(modifier = GlanceModifier.fillMaxSize().padding(thickness)) {
            Box(modifier = GlanceModifier.fillMaxSize().background(fill), contentAlignment = Alignment.Center) {
                content()
            }
        }
    }
}

@Composable
internal fun widgetDensity(): Float = LocalContext.current.resources.displayMetrics.density

// 내림 — 반올림하면 부르는 쪽이 준 폭을 1px 넘어 잘릴 수 있다
private fun widthPx(widthDp: Float, density: Float): Int = (widthDp * density).toInt()

/** 비트맵 px 그대로의 크기라 Fit이 늘이지 않는다 */
@Composable
internal fun ExactBitmap(bitmap: Bitmap, density: Float, modifier: GlanceModifier) {
    Image(
        provider = ImageProvider(bitmap),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = modifier.size(pxToDp(bitmap.width, density), pxToDp(bitmap.height, density)),
    )
}

/** maxWidthDp를 넘으면 들어갈 때까지 정수배를 줄인다(fitScale) */
@Composable
internal fun DotPhrase(
    res: String,
    targetDp: Float,
    color: Color,
    modifier: GlanceModifier = GlanceModifier,
    maxWidthDp: Float = Float.POSITIVE_INFINITY,
) {
    val context = LocalContext.current
    val density = widgetDensity()
    val gridWidth = WidgetAssets.PHRASES[res]?.first ?: 0
    val k = fitScale(crispScale(targetDp, WidgetAssets.GALMURI_EM, density), gridWidth, maxWidthDp * density)
    ExactBitmap(WidgetBitmaps.phrase(context, res, k, color.toArgb()), density, modifier)
}

@Composable
internal fun DotRun(
    text: String,
    targetDp: Float,
    color: Color,
    modifier: GlanceModifier = GlanceModifier,
    maxWidthDp: Float = Float.POSITIVE_INFINITY,
) {
    val context = LocalContext.current
    val density = widgetDensity()
    val k = fitScale(crispScale(targetDp, WidgetAssets.DGM_EM, density), dgmWidthPx(text), maxWidthDp * density)
    ExactBitmap(WidgetBitmaps.dgmRun(context, text, k, color.toArgb()), density, modifier)
}

/** 정사각 격자 그림 — maxSizeDp를 넘으면 들 때까지 정수배를 줄인다(fitScale) */
@Composable
internal fun DotImage(
    res: String,
    gridPx: Int,
    baseDp: Float,
    tint: Color?,
    modifier: GlanceModifier = GlanceModifier,
    maxSizeDp: Float = Float.POSITIVE_INFINITY,
) {
    val context = LocalContext.current
    val density = widgetDensity()
    val k = fitScale(crispScale(baseDp, gridPx, density), gridPx, maxSizeDp * density)
    ExactBitmap(WidgetBitmaps.image(context, res, k, tint?.toArgb()), density, modifier)
}

/** widthDp는 실효 위젯 폭(effectiveWidgetSize)에서 구한다 — fillMaxWidth로 늘이면 도트 간격이 깨진다 */
@Composable
internal fun DotLine(color: Color, widthDp: Float, modifier: GlanceModifier = GlanceModifier) {
    val density = widgetDensity()
    ExactBitmap(WidgetBitmaps.dottedLine(widthPx(widthDp, density), dotLineUnitPx(density), color.toArgb()), density, modifier)
}

@Composable
internal fun BarImage(fraction: Float, widthDp: Float, track: Color, fill: Color, modifier: GlanceModifier = GlanceModifier) {
    val density = widgetDensity()
    val geometry = barGeometry(widthPx(widthDp, density), density, fraction)
    ExactBitmap(WidgetBitmaps.bar(geometry, track.toArgb(), fill.toArgb()), density, modifier)
}
