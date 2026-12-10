package kr.dumpit.widget

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetThemeTest {
    @Test
    fun `기본 팔레트는 앱 tokens와 같다`() {
        val light = palette(dark = false)
        assertEquals("#726553", hex(light.sub))
        assertEquals("#8C5A19", hex(light.warnText))
        assertEquals("#9E3E32", hex(light.dangerText))
        val dark = palette(dark = true)
        assertEquals("#9E94A9", hex(dark.sub))
        assertEquals("#EA9585", hex(dark.dangerText))
    }

    @Test
    fun `파생 토큰`() {
        val light = palette(dark = false)
        assertEquals("#3A2C21", hex(light.pxLine))
        assertEquals("#BFB198", hex(light.pxDot))
        assertEquals("#98382A", hex(light.accentDrop))
        val dark = palette(dark = true)
        assertEquals("#8F878D", hex(dark.pxLine))
        assertEquals("#51496E", hex(dark.pxDot))
        assertEquals("#9C6141", hex(dark.accentDrop))
        assertEquals("#C6BEB7", hex(palette(dark = true, highContrast = true).pxLine))
        assertEquals("#888E8C", hex(palette(dark = true, bgSkin = "ocean").pxLine))
    }

    @Test
    fun `mixColor는 앱 mixHex와 같다`() {
        assertEquals("#8F878D", hex(mixColor(color("#F2E9D8"), color("#2B2442"), 0.5f)))
        // 25 × 0.38 = 9.5인 채널 — JS는 0.62(double)로 계산해 10으로 올린다. Float를 그대로 넓히면 9가 된다
        assertEquals("#0A0A0A", hex(mixColor(color("#000000"), color("#191919"), 0.62f)))
    }

    @Test
    fun `고대비`() {
        val light = palette(dark = false, highContrast = true)
        assertEquals("#1A120C", hex(light.fg))
        assertEquals("#932B20", hex(light.accentFill))
        assertEquals("#932B20", hex(light.accentSoft))
        assertEquals(light.onAccent, light.onAccentSoft)
        val oceanLight = palette(dark = false, bgSkin = "ocean", highContrast = true)
        assertEquals("#1F555E", hex(oceanLight.accentText))
        assertEquals("#538B7D", hex(oceanLight.line))
        assertEquals("#85C9D6", hex(palette(dark = true, bgSkin = "ocean", highContrast = true).accentText))
    }

    @Test
    fun `뽀모도로 스킨 없음은 최종 팔레트를 따른다`() {
        val lightHc = WidgetTheme.resolve(dark = false, bgSkin = null, pomoSkin = null, highContrast = true)
        assertEquals("#932B20", hex(lightHc.pomo.focus))
        assertEquals("#932B20", hex(lightHc.pomo.rest))
        assertEquals(lightHc.palette.onAccent, lightHc.pomo.restText)

        for (combo in COMBOS) {
            val theme = combo.resolve()
            val p = theme.palette
            val expected = WPomo(
                focus = p.accentFill, onFocus = p.onAccent, rest = p.accentSoft,
                restText = p.onAccentSoft, restLine = p.accentText,
            )
            assertEquals("$combo", expected, theme.pomo)
        }
    }

    @Test
    fun `뽀모도로 스킨`() {
        val ocean = WidgetTheme.resolve(dark = false, bgSkin = null, pomoSkin = "ocean").pomo
        assertEquals("#2E7D8A", hex(ocean.focus))
        assertEquals("#F4FBF9", hex(ocean.onFocus))
        assertEquals("#DBE9EB", hex(ocean.rest))
        assertEquals("#286E79", hex(ocean.restText))

        for (pomoSkin in SKINS.filterNotNull()) for (combo in COMBOS) {
            val pomo = WidgetTheme.resolve(combo.dark, combo.bgSkin, pomoSkin, highContrast = combo.highContrast).pomo
            assertEquals("pomoSkin=$pomoSkin $combo", pomo.restText, pomo.restLine)
        }
    }

    @Test
    fun `json highContrast 읽기`() {
        val on = WidgetTheme.resolve("{\"mode\":\"dark\",\"highContrast\":true}", systemDark = false)
        assertTrue(on.dark)
        assertTrue(on.highContrast)
        assertEquals("#FFFFFF", hex(on.palette.fg))

        val absent = WidgetTheme.resolve("{\"mode\":\"dark\"}", systemDark = false)
        assertTrue(absent.dark)
        assertFalse(absent.highContrast)
    }

    @Test
    fun `무늬 타일은 무늬 있는 배경 스킨에만 있다`() {
        assertEquals("w_pattern_sprout_dark_tile", WidgetTheme.resolve(dark = true, bgSkin = "sprout", pomoSkin = null).patternRes)
        assertEquals("w_pattern_candy_light_tile", WidgetTheme.resolve(dark = false, bgSkin = "candy", pomoSkin = null).patternRes)
        assertNull(WidgetTheme.resolve(dark = false, bgSkin = "ocean", pomoSkin = null).patternRes)
        assertNull(WidgetTheme.resolve(dark = false, bgSkin = null, pomoSkin = null).patternRes)
    }

    @Test
    fun `위젯이 쓰는 쌍의 대비`() {
        val failures = mutableListOf<String>()
        for (combo in COMBOS) {
            val p = combo.resolve().palette
            val text = listOf(
                "fg/card" to (p.fg to p.card),
                "sub/bg" to (p.sub to p.bg),
                "sub/card" to (p.sub to p.card),
                "accentText/card" to (p.accentText to p.card),
                "accentText/bg" to (p.accentText to p.bg),
                "warnText/card" to (p.warnText to p.card),
                "warnText/bg" to (p.warnText to p.bg),
                "dangerText/card" to (p.dangerText to p.card),
            )
            for ((name, pair) in text) failures.checkContrast("$combo $name", pair, 4.5)
            val strokes = listOf(
                "pxLine/card" to (p.pxLine to p.card),
                "accentFill/card" to (p.accentFill to p.card),
            ) + if (combo.highContrast) listOf("line/card" to (p.line to p.card)) else emptyList()
            for ((name, pair) in strokes) failures.checkContrast("$combo $name", pair, 3.0)
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    @Test
    fun `뽀모도로 쌍의 대비`() {
        val failures = mutableListOf<String>()
        val themes = COMBOS.map { "$it" to it.resolve() } + SKINS.filterNotNull().flatMap { skin ->
            listOf(false, true).map { dark ->
                "pomoSkin=$skin dark=$dark" to WidgetTheme.resolve(dark = dark, bgSkin = null, pomoSkin = skin)
            }
        }
        for ((label, theme) in themes) {
            val pomo = theme.pomo
            val card = theme.palette.card
            failures.checkContrast("$label onFocus/focus", pomo.onFocus to pomo.focus, 4.5)
            failures.checkContrast("$label restText/rest", pomo.restText to pomo.rest, 4.5)
            failures.checkContrast("$label restLine/card", pomo.restLine to card, 3.0)
            failures.checkContrast("$label focus/card", pomo.focus to card, 3.0)
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    private data class Combo(val bgSkin: String?, val dark: Boolean, val highContrast: Boolean) {
        fun resolve(): WTheme = WidgetTheme.resolve(dark, bgSkin, pomoSkin = null, highContrast = highContrast)
    }

    private companion object {
        val SKINS = listOf(null, "ocean", "lavender", "rose", "sprout", "galaxy", "wood", "candy")
        val COMBOS = SKINS.flatMap { skin ->
            listOf(false, true).flatMap { dark -> listOf(false, true).map { hc -> Combo(skin, dark, hc) } }
        }

        fun palette(dark: Boolean, bgSkin: String? = null, highContrast: Boolean = false): WPalette =
            WidgetTheme.resolve(dark, bgSkin, pomoSkin = null, highContrast = highContrast).palette

        fun color(hex: String): Color = Color(0xFF000000 or hex.removePrefix("#").toLong(16))

        fun hex(color: Color): String = "#%06X".format(color.toArgb() and 0xFFFFFF)

        fun argb(color: Color): Long = color.toArgb().toLong() and 0xFFFFFFFFL

        fun MutableList<String>.checkContrast(label: String, pair: Pair<Color, Color>, minimum: Double) {
            val ratio = WidgetContrast.contrastRatio(argb(pair.first), argb(pair.second))
            if (ratio < minimum) add("$label ${hex(pair.first)} on ${hex(pair.second)} = ${"%.2f".format(ratio)} < $minimum")
        }
    }
}
