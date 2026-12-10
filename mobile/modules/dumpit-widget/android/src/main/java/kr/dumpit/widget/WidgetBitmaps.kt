package kr.dumpit.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Rect
import android.util.Log
import android.util.LruCache
import kotlin.math.max

/**
 * 1배 원본을 정수배 최근접으로 키운 비트맵. 캐시한 비트맵은 여러 RemoteViews가 나눠 쓰므로
 * 만든 뒤에는 고치지 않는다.
 */
internal object WidgetBitmaps {
    private const val TAG = "DumpitWidget"

    private val cache = object : LruCache<String, Bitmap>(2 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
    }

    fun phrase(context: Context, res: String, k: Int, color: Int): Bitmap = image(context, res, k, color)

    fun image(context: Context, res: String, k: Int, tint: Int?): Bitmap = cached("i|$res|$k|$tint") {
        val source = decode(context, res) ?: return@cached blank()
        val out = Bitmap.createBitmap(source.width * k, source.height * k, Bitmap.Config.ARGB_8888)
        Canvas(out).drawBitmap(source, null, Rect(0, 0, out.width, out.height), scalePaint(tint))
        out
    }

    fun dgmRun(context: Context, text: String, k: Int, color: Int): Bitmap = cached("d|$text|$k|$color") {
        val unknown = text.filter { it != ' ' && it !in WidgetAssets.DGM_ADVANCE }
        if (unknown.isNotEmpty()) Log.w(TAG, "둥근모 낱자 PNG 없음: $unknown")
        val parts = dgmParts(text)
        val out = Bitmap.createBitmap(
            max(1, parts.sumOf { it.advancePx } * k), WidgetAssets.DGM_CELL_H * k, Bitmap.Config.ARGB_8888,
        )
        val canvas = Canvas(out)
        val paint = scalePaint(color)
        var x = 0
        for (part in parts) {
            part.res?.let { decode(context, it) }?.let { glyph ->
                canvas.drawBitmap(glyph, null, Rect(x * k, 0, (x + glyph.width) * k, glyph.height * k), paint)
            }
            x += part.advancePx
        }
        out
    }

    /** 1배 무늬는 2칸 칠·2칸 빔, 높이 2칸이다. unitPx = 한 칸의 px */
    fun dottedLine(widthPx: Int, unitPx: Int, color: Int): Bitmap = cached("l|$widthPx|$unitPx|$color") {
        val dot = unitPx * 2
        val out = Bitmap.createBitmap(max(1, widthPx), dot, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = solidPaint(color)
        repeat(dotCount(widthPx, dot, dot)) { i ->
            val left = i * dot * 2
            canvas.drawRect(Rect(left, 0, left + dot, dot), paint)
        }
        out
    }

    fun bar(geometry: BarGeometry, track: Int, fill: Int): Bitmap = cached("b|$geometry|$track|$fill") {
        val g = geometry
        val out = Bitmap.createBitmap(max(1, g.widthPx), max(1, g.heightPx), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val trackBottom = g.trackTopPx + g.trackHeightPx
        val fillPaint = solidPaint(fill)
        canvas.drawRect(Rect(0, g.trackTopPx, g.widthPx, trackBottom), solidPaint(track))
        canvas.drawRect(Rect(0, g.trackTopPx, g.fillWidthPx, trackBottom), fillPaint)
        canvas.drawRect(Rect(g.knobLeftPx, 0, g.knobLeftPx + g.knobWidthPx, g.heightPx), fillPaint)
        out
    }

    private inline fun cached(key: String, make: () -> Bitmap): Bitmap =
        cache.get(key) ?: make().also { cache.put(key, it) }

    private fun decode(context: Context, res: String): Bitmap? {
        val id = context.resources.getIdentifier(res, "drawable", context.packageName)
        val bitmap = if (id == 0) null else {
            BitmapFactory.decodeResource(context.resources, id, BitmapFactory.Options().apply { inScaled = false })
        }
        if (bitmap == null) Log.w(TAG, "위젯 도트 리소스 없음: $res")
        return bitmap
    }

    private fun blank(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

    // new Paint()는 기기에 따라 FILTER_BITMAP_FLAG가 켜진 채 나온다 — 끄지 않으면 확대가 흐려진다
    private fun scalePaint(tint: Int?) = Paint().apply {
        isAntiAlias = false
        isFilterBitmap = false
        if (tint != null) colorFilter = PorterDuffColorFilter(tint, PorterDuff.Mode.SRC_IN)
    }

    private fun solidPaint(color: Int) = Paint().apply {
        isAntiAlias = false
        style = Paint.Style.FILL
        this.color = color
    }
}
