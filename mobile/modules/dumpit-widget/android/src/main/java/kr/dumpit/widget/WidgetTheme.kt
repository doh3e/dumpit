// 웹 skins.ts·tokens.ts 전사본 — 원본 변경 시 함께 갱신할 것 (PriorityCalculator와 같은 동기화 부채)

package kr.dumpit.widget

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import org.json.JSONObject
import kotlin.math.pow

data class WPalette(
    val bg: Color, val card: Color, val fg: Color, val sub: Color,
    val line: Color, val edge: Color, val chip: Color,
    val accent: Color, val onAccent: Color,
    // RN Palette 대표색 단계 전사(채움·진한 글자·옅은 바탕·그 위 글자) — 앱 뽀모도로·라벨 색과 같아야 한다
    val accentFill: Color, val accentText: Color, val accentSoft: Color, val onAccentSoft: Color,
    val shadowHero: Color, val shadowSm: Color, val warn: Color, val starlight: Color,
)
/** restLine = 휴식 진행 링(RN pomo.restLine). 스킨 미장착이면 accentText, 스킨이면 restText */
data class WPomo(val focus: Color, val rest: Color, val restText: Color, val restLine: Color, val ring: Color, val soft: Color)
data class WTheme(val palette: WPalette, val pomo: WPomo, val dark: Boolean,
                  val patternRes: String?, val planetSuffix: String)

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

    private val LIGHT = WPalette(
        bg = c("#F7EFDF"), card = c("#FFFDF6"), fg = c("#33271E"), sub = c("#8C7C66"),
        line = c("#E0D2B6"), edge = c("#3A2C21"), chip = c("#F0DFBB"),
        accent = c("#D95F52"), onAccent = c("#FFFBF0"),
        accentFill = c("#D13F30"), accentText = c("#B53528"), accentSoft = c("#F8DFD6"), onAccentSoft = c("#B53528"),
        shadowHero = c("#EBC0AC"), shadowSm = c("#DCC5A0"), warn = c("#D98E2B"), starlight = c("#E9B44C"),
    )
    private val DARK = WPalette(
        bg = c("#1F1B2E"), card = c("#2B2442"), fg = c("#F2E9D8"), sub = c("#9D93A8"),
        line = c("#413966"), edge = c("#141021"), chip = c("#3A3156"),
        accent = c("#F09355"), onAccent = c("#241E14"),
        accentFill = c("#F09355"), accentText = c("#F29F68"), accentSoft = c("#563C46"), onAccentSoft = c("#F29F68"),
        shadowHero = c("#141021"), shadowSm = c("#141021"), warn = c("#E9B44C"), starlight = c("#E9B44C"),
    )
    // BG_SKINS 전사: 스킨이 덮는 필드만 override (fg·sub·warn·starlight는 기본 유지 — skins.ts 상단 주석과 동일 규칙)
    private data class BgOverride(
        val bg: String, val card: String, val chip: String, val line: String, val edge: String,
        val accent: String, val onAccent: String,
        val accentFill: String, val accentText: String, val accentSoft: String, val onAccentSoft: String,
        val shadowHero: String, val shadowSm: String, val hasPattern: Boolean,
    )
    private val BG_SKINS: Map<String, Pair<BgOverride, BgOverride>> = mapOf( // (light, dark)
        "ocean" to Pair(
            BgOverride("#E4EFEC", "#FCFEFD", "#D3E6E1", "#B7D4CD", "#28423C", "#2E7D8A", "#F4FBF9", "#2E7D8A", "#286E79", "#DBE9EB", "#286E79", "#A9CEC5", "#C6DDD7", false),
            BgOverride("#152430", "#1E3240", "#28414F", "#375366", "#0B141C", "#5FB8C9", "#0F1D26", "#5FB8C9", "#81C7D5", "#2C4F5E", "#81C7D5", "#0B141C", "#0B141C", false)),
        "lavender" to Pair(
            BgOverride("#EEEAF4", "#FDFCFF", "#E2DAEC", "#CBBEDC", "#372C48", "#8A63C4", "#FBF9FF", "#875FC3", "#794DBB", "#EAE3F5", "#794DBB", "#CDBEE2", "#D8CCE8", false),
            BgOverride("#251D3A", "#32294E", "#40355F", "#4F4373", "#151022", "#B79CE8", "#1D1630", "#B79CE8", "#C6B1ED", "#4F4270", "#C6B1ED", "#151022", "#151022", false)),
        "rose" to Pair(
            BgOverride("#F5E9EA", "#FEFCFC", "#EDD8DB", "#DDBCC2", "#43282E", "#C25B6E", "#FFF7F8", "#BD4D62", "#AA3F53", "#F4E0E3", "#AA3F53", "#E3C2C8", "#E9CFD4", false),
            BgOverride("#2A1B20", "#3A282E", "#48333A", "#5C424B", "#170D10", "#E8899B", "#251318", "#E8899B", "#EDA3B1", "#603D46", "#EDA3B1", "#170D10", "#170D10", false)),
        "sprout" to Pair(
            BgOverride("#EAF2E3", "#FBFEF7", "#DCEBCE", "#C2DBAA", "#2F4224", "#5C8A3C", "#F7FCF0", "#547F37", "#4A7031", "#E0EAD8", "#4A7031", "#BFD8A6", "#CFE2BA", true),
            BgOverride("#1B2617", "#26351F", "#31452A", "#40573A", "#0E150B", "#8FBF6F", "#131C0E", "#8FBF6F", "#A5CC8B", "#3D5331", "#A5CC8B", "#0E150B", "#0E150B", true)),
        "galaxy" to Pair(
            BgOverride("#E9EAF6", "#FDFDFF", "#DBDDF0", "#C2C5E4", "#2E3050", "#6D74C9", "#F8F9FF", "#636BC5", "#545CC0", "#E4E6F6", "#545CC0", "#C6C9E8", "#D2D5EC", true),
            BgOverride("#151329", "#201D3D", "#2B2750", "#3D3866", "#0A0918", "#8F97E8", "#12102A", "#8F97E8", "#9CA3EB", "#383863", "#9CA3EB", "#0A0918", "#0A0918", true)),
        "wood" to Pair(
            BgOverride("#F1E5D2", "#FDF8EE", "#E7D5B8", "#D6BE97", "#3E2E1C", "#A8763E", "#FFF9EC", "#976A38", "#815A2F", "#EDE1D1", "#815A2F", "#D9C29B", "#E3D2B2", true),
            BgOverride("#241B10", "#2F2517", "#3B2F1E", "#4E3F2A", "#120C06", "#C99B5C", "#1D150A", "#C99B5C", "#D1A973", "#513F26", "#D1A973", "#120C06", "#120C06", true)),
        "candy" to Pair(
            BgOverride("#F7E7EE", "#FEFAFC", "#F2D7E2", "#E5BCCE", "#46243A", "#E05C8A", "#FFF6FA", "#D62A66", "#B72357", "#F8D9E4", "#B72357", "#EBC4D4", "#F0D2DE", true),
            BgOverride("#2A1722", "#3A2230", "#482C3D", "#5E3B50", "#160A11", "#F08CAE", "#2A1220", "#F08CAE", "#F29EBB", "#62394C", "#F29EBB", "#160A11", "#160A11", true)),
    )
    // POMO_SKINS 전사 (focus, rest, restText, soft, ring?) — ring 생략 시 해당 scheme 기본 line
    private data class PomoOverride(val focus: String, val rest: String, val restText: String, val soft: String, val ring: String?)
    private val POMO_SKINS: Map<String, Pair<PomoOverride, PomoOverride>> = mapOf(
        "ocean" to Pair(PomoOverride("#2E7D8A", "#DBE9EB", "#286E79", "#E4EFEC", null), PomoOverride("#5FB8C9", "#2C4F5E", "#81C7D5", "#1E3240", null)),
        "lavender" to Pair(PomoOverride("#875FC3", "#EAE3F5", "#794DBB", "#EEEAF4", null), PomoOverride("#B79CE8", "#4F4270", "#C6B1ED", "#32294E", null)),
        "rose" to Pair(PomoOverride("#BD4D62", "#F4E0E3", "#AA3F53", "#F5E9EA", null), PomoOverride("#E8899B", "#603D46", "#EDA3B1", "#3A282E", null)),
        "sprout" to Pair(PomoOverride("#547F37", "#E0EAD8", "#4A7031", "#EAF2E3", null), PomoOverride("#8FBF6F", "#3D5331", "#A5CC8B", "#1B2617", null)),
        "galaxy" to Pair(PomoOverride("#636BC5", "#E4E6F6", "#545CC0", "#E9EAF6", null), PomoOverride("#8F97E8", "#383863", "#9CA3EB", "#151329", null)),
        "wood" to Pair(PomoOverride("#976A38", "#EDE1D1", "#815A2F", "#F1E5D2", null), PomoOverride("#C99B5C", "#513F26", "#D1A973", "#241B10", null)),
        "candy" to Pair(PomoOverride("#D62A66", "#F8D9E4", "#B72357", "#FBE4EE", "#F0C4D8"), PomoOverride("#F08CAE", "#62394C", "#F29EBB", "#402832", "#5A3A48")),
    )

    fun resolve(json: String?, systemDark: Boolean): WTheme {
        val o = runCatching { JSONObject(json ?: "{}") }.getOrDefault(JSONObject())
        val mode = o.optString("mode", "light")
        val dark = if (mode == "system") systemDark else mode == "dark"
        val bgSkin = o.optString("bgSkin").takeIf { it.isNotEmpty() && it != "null" }
        val pomoSkin = o.optString("pomoSkin").takeIf { it.isNotEmpty() && it != "null" }
        val planet = o.optString("planet").takeIf { it.isNotEmpty() && it != "null" } ?: "default"
        return resolve(dark, bgSkin, pomoSkin, planet)
    }

    // org.json은 JVM 단위 테스트에서 mock이 없어 테스트는 JSON 파싱을 건너뛴 이 경로로 들어온다
    internal fun resolve(dark: Boolean, bgSkin: String?, pomoSkin: String?, planet: String = "default"): WTheme {
        val base = if (dark) DARK else LIGHT
        val ov = bgSkin?.let { BG_SKINS[it] }?.let { if (dark) it.second else it.first }
        val rawPalette = if (ov == null) base else base.copy(
            bg = c(ov.bg), card = c(ov.card), chip = c(ov.chip), line = c(ov.line), edge = c(ov.edge),
            accent = c(ov.accent), onAccent = c(ov.onAccent),
            accentFill = c(ov.accentFill), accentText = c(ov.accentText),
            accentSoft = c(ov.accentSoft), onAccentSoft = c(ov.onAccentSoft),
            shadowHero = c(ov.shadowHero), shadowSm = c(ov.shadowSm),
        )
        val palette = rawPalette.copy(
            sub = readableWidgetText(readableWidgetText(rawPalette.sub, rawPalette.bg), rawPalette.chip),
            warn = readableWidgetText(rawPalette.warn, rawPalette.bg),
        )
        val po = pomoSkin?.let { POMO_SKINS[it] }?.let { if (dark) it.second else it.first }
        // 스킨이 없으면 현재 테마 색을 따른다(RN composeTheme과 같은 규칙, ring·soft만 고정 기본값)
        val pomo = if (po == null)
            WPomo(palette.accentFill, palette.accentSoft, palette.onAccentSoft, palette.accentText,
                ring = c(if (dark) "#413966" else "#E0D2B6"), soft = c(if (dark) "#1F1B2E" else "#F7EFDF"))
        else WPomo(c(po.focus), c(po.rest), c(po.restText), c(po.restText), po.ring?.let(::c) ?: palette.line, c(po.soft))

        val patternRes = if (ov?.hasPattern == true) "w_pattern_${bgSkin}_${if (dark) "dark" else "light"}" else null
        return WTheme(palette, pomo, dark, patternRes, planet)
    }
}
