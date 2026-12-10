// 값 원본은 mobile/src/theme/tokens.ts·skins.ts·compose.ts — widgetThemeSync.test.ts가 검사

package kr.dumpit.widget

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import org.json.JSONObject
import kotlin.math.pow
import kotlin.math.roundToInt

data class WPalette(
    val bg: Color, val card: Color, val fg: Color, val sub: Color,
    val line: Color, val edge: Color, val chip: Color,
    val onAccent: Color, val accentFill: Color, val accentText: Color, val accentSoft: Color, val onAccentSoft: Color,
    val warn: Color, val warnText: Color, val dangerText: Color,
    val pxLine: Color, val pxDot: Color, val accentDrop: Color,
)

/** restLine = 휴식 진행 선. 스킨이 없으면 accentText, 스킨이면 restText(앱 composeTheme과 같다) */
data class WPomo(val focus: Color, val onFocus: Color, val rest: Color, val restText: Color, val restLine: Color)

data class WTheme(
    val palette: WPalette, val pomo: WPomo, val dark: Boolean, val highContrast: Boolean,
    val patternRes: String?, val planetSuffix: String,
)

/** Android 색상 API 없이 단위 검사 가능한 sRGB 대비 계산. */
object WidgetContrast {
    private const val OPAQUE_BLACK = 0xFF000000L
    private const val OPAQUE_WHITE = 0xFFFFFFFFL

    fun contrastRatio(foreground: Long, background: Long): Double {
        val lighter = maxOf(luminance(foreground), luminance(background))
        val darker = minOf(luminance(foreground), luminance(background))
        return (lighter + 0.05) / (darker + 0.05)
    }

    fun ensureMinimumContrast(foreground: Long, background: Long, minimum: Double = 4.5): Long {
        if (contrastRatio(foreground, background) >= minimum) return foreground
        val target = if (contrastRatio(OPAQUE_BLACK, background) >= contrastRatio(OPAQUE_WHITE, background)) OPAQUE_BLACK else OPAQUE_WHITE
        for (step in 1..100) {
            val candidate = blend(foreground, target, step / 100.0)
            if (contrastRatio(candidate, background) >= minimum) return candidate
        }
        return target
    }

    fun secondaryButtonBorder(border: Long, background: Long): Long =
        ensureMinimumContrast(border, background, 3.0)

    private fun luminance(color: Long): Double {
        fun channel(shift: Int): Double {
            val srgb = ((color shr shift) and 0xFF).toDouble() / 255.0
            return if (srgb <= 0.04045) srgb / 12.92 else ((srgb + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }

    private fun blend(from: Long, to: Long, amount: Double): Long {
        fun channel(shift: Int): Long {
            val start = (from shr shift) and 0xFF
            val end = (to shr shift) and 0xFF
            return (start + ((end - start) * amount)).toLong() shl shift
        }
        return OPAQUE_BLACK or channel(16) or channel(8) or channel(0)
    }
}

fun readableWidgetText(foreground: Color, background: Color): Color = Color(
    WidgetContrast.ensureMinimumContrast(
        foreground.toArgb().toLong() and 0xFFFFFFFFL,
        background.toArgb().toLong() and 0xFFFFFFFFL,
    ).toInt(),
)

fun readableWidgetBorder(border: Color, background: Color): Color = Color(
    WidgetContrast.secondaryButtonBorder(
        border.toArgb().toLong() and 0xFFFFFFFFL,
        background.toArgb().toLong() and 0xFFFFFFFFL,
    ).toInt(),
)

/** mobile/src/theme/mix.ts mixHex와 같은 식 — 채널마다 round(a×t + b×(1−t)), 0.5는 올림 */
internal fun mixColor(a: Color, b: Color, t: Float): Color {
    // JS는 소수 그대로의 double로 계산한다. Float를 넓히면(0.62f → 0.6200000047…) 정확히 .5인 채널의 반올림이 앱과 갈린다
    val weight = t.toString().toDouble()
    val x = a.toArgb()
    val y = b.toArgb()
    fun channel(shift: Int): Int =
        (((x shr shift) and 0xFF) * weight + ((y shr shift) and 0xFF) * (1 - weight)).roundToInt() shl shift
    return Color(0xFF shl 24 or channel(16) or channel(8) or channel(0))
}

/**
 * Glance 1.1.1은 세션을 만들 때 DataStore 상태를 먼저 캡처한다. 따라서 provideGlance 안에서
 * 저장소를 동기화해도 첫 composition의 currentState에는 그 값이 아직 없을 수 있다. 첫 렌더만
 * 세션 시작 시 읽은 값을 보완값으로 쓰고, update()로 다시 읽은 상태는 항상 우선한다.
 */
internal fun themeJsonForRender(currentStateJson: String?, startupJson: String?): String? =
    currentStateJson ?: startupJson

object WidgetTheme {
    // android.graphics.Color.parseColor는 JVM 단위 테스트에서 mock이 없어 실패한다 — #RRGGBB만 직접 파싱
    private fun c(hex: String) = Color(0xFF000000 or hex.removePrefix("#").toLong(16))

    private class Schemed<T>(val light: T, val dark: T) {
        fun of(dark: Boolean): T = if (dark) this.dark else light
    }

    /** null = 덮지 않음 */
    private data class Tokens(
        val bg: String? = null, val card: String? = null, val fg: String? = null, val sub: String? = null,
        val line: String? = null, val edge: String? = null, val chip: String? = null,
        val onAccent: String? = null, val accentFill: String? = null, val accentText: String? = null,
        val accentSoft: String? = null, val onAccentSoft: String? = null,
        val warn: String? = null, val warnText: String? = null, val dangerText: String? = null,
    ) {
        fun over(top: Tokens?): Tokens = if (top == null) this else Tokens(
            bg = top.bg ?: bg, card = top.card ?: card, fg = top.fg ?: fg, sub = top.sub ?: sub,
            line = top.line ?: line, edge = top.edge ?: edge, chip = top.chip ?: chip,
            onAccent = top.onAccent ?: onAccent, accentFill = top.accentFill ?: accentFill,
            accentText = top.accentText ?: accentText, accentSoft = top.accentSoft ?: accentSoft,
            onAccentSoft = top.onAccentSoft ?: onAccentSoft,
            warn = top.warn ?: warn, warnText = top.warnText ?: warnText, dangerText = top.dangerText ?: dangerText,
        )
    }

    private data class PomoTokens(val focus: String, val onFocus: String, val rest: String, val restText: String)

    // 표는 `// sync:<표>:<키>:<light|dark>` 표지 바로 아래에 이름 붙인 hex 인자로 적고 첫 `)` 줄에서 끝낸다 —
    // widgetThemeSync.test.ts가 이 형식을 읽어 앱 원본과 비교한다
    private val BASE = Schemed(
        // sync:palette:base:light
        light = Tokens(
            bg = "#F7EFDF", card = "#FFFDF6", fg = "#33271E", sub = "#726553",
            line = "#E0D2B6", edge = "#3A2C21", chip = "#F0DFBB",
            onAccent = "#FFFBF0", accentFill = "#D13F30", accentText = "#B53528", accentSoft = "#F8DFD6", onAccentSoft = "#B53528",
            warn = "#D98E2B", warnText = "#8C5A19", dangerText = "#9E3E32",
        ),
        // sync:palette:base:dark
        dark = Tokens(
            bg = "#1F1B2E", card = "#2B2442", fg = "#F2E9D8", sub = "#9E94A9",
            line = "#413966", edge = "#141021", chip = "#3A3156",
            onAccent = "#241E14", accentFill = "#F09355", accentText = "#F29F68", accentSoft = "#563C46", onAccentSoft = "#F29F68",
            warn = "#E9B44C", warnText = "#E9B44C", dangerText = "#EA9585",
        ),
    )

    private val HIGH_CONTRAST = Schemed(
        // sync:hc:base:light
        light = Tokens(
            fg = "#1A120C", sub = "#53493C", line = "#987B40", edge = "#1A120C",
            accentText = "#932B20", accentFill = "#932B20", warnText = "#684313", dangerText = "#803229",
        ),
        // sync:hc:base:dark
        dark = Tokens(
            fg = "#FFFFFF", sub = "#C9C2D2", line = "#8479B4", edge = "#000000",
            accentText = "#F2A16B", accentFill = "#F2A16B",
        ),
    )

    private val SKIN_HIGH_CONTRAST: Map<String, Schemed<Tokens>> = mapOf(
        "ocean" to Schemed(
            // sync:skinhc:ocean:light
            light = Tokens(accentText = "#1F555E", accentFill = "#1F555E", line = "#538B7D"),
            // sync:skinhc:ocean:dark
            dark = Tokens(accentText = "#85C9D6", accentFill = "#85C9D6", line = "#638EAB"),
        ),
        "lavender" to Schemed(
            // sync:skinhc:lavender:light
            light = Tokens(accentText = "#5F3998", accentFill = "#5F3998", line = "#8B6FB1"),
            // sync:skinhc:lavender:dark
            dark = Tokens(accentText = "#C9B5EE", accentFill = "#C9B5EE", line = "#8B7DB3"),
        ),
        "rose" to Schemed(
            // sync:skinhc:rose:light
            light = Tokens(accentText = "#853241", accentFill = "#853241", line = "#B26875"),
            // sync:skinhc:rose:dark
            dark = Tokens(accentText = "#EEA7B4", accentFill = "#EEA7B4", line = "#A07A86"),
        ),
        "sprout" to Schemed(
            // sync:skinhc:sprout:light
            light = Tokens(accentText = "#3B5826", accentFill = "#3B5826", line = "#638D3C"),
            // sync:skinhc:sprout:dark
            dark = Tokens(accentText = "#A2CA88", accentFill = "#A2CA88", line = "#6D9462"),
        ),
        "galaxy" to Schemed(
            // sync:skinhc:galaxy:light
            light = Tokens(accentText = "#3B43A1", accentFill = "#3B43A1", line = "#7078C0"),
            // sync:skinhc:galaxy:dark
            dark = Tokens(accentText = "#A0A7EB", accentFill = "#A0A7EB", line = "#746EAF"),
        ),
        "wood" to Schemed(
            // sync:skinhc:wood:light
            light = Tokens(accentText = "#634524", accentFill = "#634524", line = "#94723A"),
            // sync:skinhc:wood:dark
            dark = Tokens(accentText = "#D2AB77", accentFill = "#D2AB77", line = "#93774F"),
        ),
        "candy" to Schemed(
            // sync:skinhc:candy:light
            light = Tokens(accentText = "#941C46", accentFill = "#941C46", line = "#C05C88"),
            // sync:skinhc:candy:dark
            dark = Tokens(accentText = "#F29EBB", accentFill = "#F29EBB", line = "#A36D8D"),
        ),
    )

    // 배경 스킨은 fg·sub·warn·warnText·dangerText를 덮지 않는다(skins.ts 상단 주석과 같은 규칙)
    private val BG_SKINS: Map<String, Schemed<Tokens>> = mapOf(
        "ocean" to Schemed(
            // sync:bg:ocean:light
            light = Tokens(
                bg = "#E4EFEC", card = "#FCFEFD", chip = "#D3E6E1", line = "#B7D4CD", edge = "#28423C",
                onAccent = "#F4FBF9", accentFill = "#2E7D8A", accentText = "#286E79", accentSoft = "#DBE9EB", onAccentSoft = "#286E79",
            ),
            // sync:bg:ocean:dark
            dark = Tokens(
                bg = "#152430", card = "#1E3240", chip = "#28414F", line = "#375366", edge = "#0B141C",
                onAccent = "#0F1D26", accentFill = "#5FB8C9", accentText = "#81C7D5", accentSoft = "#2C4F5E", onAccentSoft = "#81C7D5",
            ),
        ),
        "lavender" to Schemed(
            // sync:bg:lavender:light
            light = Tokens(
                bg = "#EEEAF4", card = "#FDFCFF", chip = "#E2DAEC", line = "#CBBEDC", edge = "#372C48",
                onAccent = "#FBF9FF", accentFill = "#875FC3", accentText = "#794DBB", accentSoft = "#EAE3F5", onAccentSoft = "#794DBB",
            ),
            // sync:bg:lavender:dark
            dark = Tokens(
                bg = "#251D3A", card = "#32294E", chip = "#40355F", line = "#4F4373", edge = "#151022",
                onAccent = "#1D1630", accentFill = "#B79CE8", accentText = "#C6B1ED", accentSoft = "#4F4270", onAccentSoft = "#C6B1ED",
            ),
        ),
        "rose" to Schemed(
            // sync:bg:rose:light
            light = Tokens(
                bg = "#F5E9EA", card = "#FEFCFC", chip = "#EDD8DB", line = "#DDBCC2", edge = "#43282E",
                onAccent = "#FFF7F8", accentFill = "#BD4D62", accentText = "#AA3F53", accentSoft = "#F4E0E3", onAccentSoft = "#AA3F53",
            ),
            // sync:bg:rose:dark
            dark = Tokens(
                bg = "#2A1B20", card = "#3A282E", chip = "#48333A", line = "#5C424B", edge = "#170D10",
                onAccent = "#251318", accentFill = "#E8899B", accentText = "#EDA3B1", accentSoft = "#603D46", onAccentSoft = "#EDA3B1",
            ),
        ),
        "sprout" to Schemed(
            // sync:bg:sprout:light
            light = Tokens(
                bg = "#EAF2E3", card = "#FBFEF7", chip = "#DCEBCE", line = "#C2DBAA", edge = "#2F4224",
                onAccent = "#F7FCF0", accentFill = "#547F37", accentText = "#4A7031", accentSoft = "#E0EAD8", onAccentSoft = "#4A7031",
            ),
            // sync:bg:sprout:dark
            dark = Tokens(
                bg = "#1B2617", card = "#26351F", chip = "#31452A", line = "#40573A", edge = "#0E150B",
                onAccent = "#131C0E", accentFill = "#8FBF6F", accentText = "#A5CC8B", accentSoft = "#3D5331", onAccentSoft = "#A5CC8B",
            ),
        ),
        "galaxy" to Schemed(
            // sync:bg:galaxy:light
            light = Tokens(
                bg = "#E9EAF6", card = "#FDFDFF", chip = "#DBDDF0", line = "#C2C5E4", edge = "#2E3050",
                onAccent = "#F8F9FF", accentFill = "#636BC5", accentText = "#545CC0", accentSoft = "#E4E6F6", onAccentSoft = "#545CC0",
            ),
            // sync:bg:galaxy:dark
            dark = Tokens(
                bg = "#151329", card = "#201D3D", chip = "#2B2750", line = "#3D3866", edge = "#0A0918",
                onAccent = "#12102A", accentFill = "#8F97E8", accentText = "#9CA3EB", accentSoft = "#383863", onAccentSoft = "#9CA3EB",
            ),
        ),
        "wood" to Schemed(
            // sync:bg:wood:light
            light = Tokens(
                bg = "#F1E5D2", card = "#FDF8EE", chip = "#E7D5B8", line = "#D6BE97", edge = "#3E2E1C",
                onAccent = "#FFF9EC", accentFill = "#976A38", accentText = "#815A2F", accentSoft = "#EDE1D1", onAccentSoft = "#815A2F",
            ),
            // sync:bg:wood:dark
            dark = Tokens(
                bg = "#241B10", card = "#2F2517", chip = "#3B2F1E", line = "#4E3F2A", edge = "#120C06",
                onAccent = "#1D150A", accentFill = "#C99B5C", accentText = "#D1A973", accentSoft = "#513F26", onAccentSoft = "#D1A973",
            ),
        ),
        "candy" to Schemed(
            // sync:bg:candy:light
            light = Tokens(
                bg = "#F7E7EE", card = "#FEFAFC", chip = "#F2D7E2", line = "#E5BCCE", edge = "#46243A",
                onAccent = "#FFF6FA", accentFill = "#D62A66", accentText = "#B72357", accentSoft = "#F8D9E4", onAccentSoft = "#B72357",
            ),
            // sync:bg:candy:dark
            dark = Tokens(
                bg = "#2A1722", card = "#3A2230", chip = "#482C3D", line = "#5E3B50", edge = "#160A11",
                onAccent = "#2A1220", accentFill = "#F08CAE", accentText = "#F29EBB", accentSoft = "#62394C", onAccentSoft = "#F29EBB",
            ),
        ),
    )

    // skins.ts BG_SKINS 중 pattern이 있는 스킨
    private val PATTERN_SKINS = setOf("sprout", "galaxy", "wood", "candy")

    private val POMO_SKINS: Map<String, Schemed<PomoTokens>> = mapOf(
        "ocean" to Schemed(
            // sync:pomo:ocean:light
            light = PomoTokens(focus = "#2E7D8A", onFocus = "#F4FBF9", rest = "#DBE9EB", restText = "#286E79"),
            // sync:pomo:ocean:dark
            dark = PomoTokens(focus = "#5FB8C9", onFocus = "#0F1D26", rest = "#2C4F5E", restText = "#81C7D5"),
        ),
        "lavender" to Schemed(
            // sync:pomo:lavender:light
            light = PomoTokens(focus = "#875FC3", onFocus = "#FBF9FF", rest = "#EAE3F5", restText = "#794DBB"),
            // sync:pomo:lavender:dark
            dark = PomoTokens(focus = "#B79CE8", onFocus = "#1D1630", rest = "#4F4270", restText = "#C6B1ED"),
        ),
        "rose" to Schemed(
            // sync:pomo:rose:light
            light = PomoTokens(focus = "#BD4D62", onFocus = "#FFF7F8", rest = "#F4E0E3", restText = "#AA3F53"),
            // sync:pomo:rose:dark
            dark = PomoTokens(focus = "#E8899B", onFocus = "#251318", rest = "#603D46", restText = "#EDA3B1"),
        ),
        "sprout" to Schemed(
            // sync:pomo:sprout:light
            light = PomoTokens(focus = "#547F37", onFocus = "#F7FCF0", rest = "#E0EAD8", restText = "#4A7031"),
            // sync:pomo:sprout:dark
            dark = PomoTokens(focus = "#8FBF6F", onFocus = "#131C0E", rest = "#3D5331", restText = "#A5CC8B"),
        ),
        "galaxy" to Schemed(
            // sync:pomo:galaxy:light
            light = PomoTokens(focus = "#636BC5", onFocus = "#F8F9FF", rest = "#E4E6F6", restText = "#545CC0"),
            // sync:pomo:galaxy:dark
            dark = PomoTokens(focus = "#8F97E8", onFocus = "#12102A", rest = "#383863", restText = "#9CA3EB"),
        ),
        "wood" to Schemed(
            // sync:pomo:wood:light
            light = PomoTokens(focus = "#976A38", onFocus = "#FFF9EC", rest = "#EDE1D1", restText = "#815A2F"),
            // sync:pomo:wood:dark
            dark = PomoTokens(focus = "#C99B5C", onFocus = "#1D150A", rest = "#513F26", restText = "#D1A973"),
        ),
        "candy" to Schemed(
            // sync:pomo:candy:light
            light = PomoTokens(focus = "#D62A66", onFocus = "#FFF6FA", rest = "#F8D9E4", restText = "#B72357"),
            // sync:pomo:candy:dark
            dark = PomoTokens(focus = "#F08CAE", onFocus = "#2A1220", rest = "#62394C", restText = "#F29EBB"),
        ),
    )

    // compose.ts PX_LINE_CREAM — 다크 고대비 fg(#FFFFFF)가 아니라 기본 다크 fg 크림이다
    private val PX_LINE_CREAM = c("#F2E9D8")

    fun resolve(json: String?, systemDark: Boolean): WTheme {
        val o = runCatching { JSONObject(json ?: "{}") }.getOrDefault(JSONObject())
        val mode = o.optString("mode", "light")
        val dark = if (mode == "system") systemDark else mode == "dark"
        val bgSkin = o.optString("bgSkin").takeIf { it.isNotEmpty() && it != "null" }
        val pomoSkin = o.optString("pomoSkin").takeIf { it.isNotEmpty() && it != "null" }
        val planet = o.optString("planet").takeIf { it.isNotEmpty() && it != "null" } ?: "default"
        return resolve(dark, bgSkin, pomoSkin, planet, o.optBoolean("highContrast", false))
    }

    /** 합성 순서는 composeTheme과 같다: 기본 → 배경 스킨 → (고대비 → 스킨 고대비) → 파생 토큰 */
    internal fun resolve(
        dark: Boolean, bgSkin: String?, pomoSkin: String?,
        planet: String = "default", highContrast: Boolean = false,
    ): WTheme {
        val skin = bgSkin?.takeIf { it in BG_SKINS }
        val withBg = BASE.of(dark).over(skin?.let { BG_SKINS.getValue(it).of(dark) })
        val tokens = if (!highContrast) withBg else {
            val hc = withBg.over(HIGH_CONTRAST.of(dark)).over(skin?.let { SKIN_HIGH_CONTRAST.getValue(it).of(dark) })
            // 고대비에서는 옅은 바탕을 쓰지 않는다(웹 --accent-soft:var(--accent-fill))
            hc.copy(accentSoft = hc.accentFill, onAccentSoft = hc.onAccent)
        }
        val palette = paletteOf(tokens, dark, highContrast)

        val po = pomoSkin?.let { POMO_SKINS[it] }?.of(dark)
        val pomo = if (po == null) {
            WPomo(
                focus = palette.accentFill, onFocus = palette.onAccent, rest = palette.accentSoft,
                restText = palette.onAccentSoft, restLine = palette.accentText,
            )
        } else {
            WPomo(focus = c(po.focus), onFocus = c(po.onFocus), rest = c(po.rest), restText = c(po.restText), restLine = c(po.restText))
        }

        val patternRes = if (skin in PATTERN_SKINS) "w_pattern_${skin}_${if (dark) "dark" else "light"}_tile" else null
        return WTheme(palette, pomo, dark, highContrast, patternRes, planet)
    }

    private fun paletteOf(t: Tokens, dark: Boolean, highContrast: Boolean): WPalette {
        fun col(hex: String?) = c(checkNotNull(hex))
        val card = col(t.card)
        val line = col(t.line)
        val edge = col(t.edge)
        val accentFill = col(t.accentFill)
        val pxLine = if (!dark) edge else mixColor(PX_LINE_CREAM, card, if (highContrast) 0.78f else 0.5f)
        return WPalette(
            bg = col(t.bg), card = card, fg = col(t.fg), sub = col(t.sub),
            line = line, edge = edge, chip = col(t.chip),
            onAccent = col(t.onAccent), accentFill = accentFill, accentText = col(t.accentText),
            accentSoft = col(t.accentSoft), onAccentSoft = col(t.onAccentSoft),
            warn = col(t.warn), warnText = col(t.warnText), dangerText = col(t.dangerText),
            pxLine = pxLine,
            pxDot = mixColor(line, pxLine, 0.8f),
            accentDrop = mixColor(accentFill, edge, 0.62f),
        )
    }
}
