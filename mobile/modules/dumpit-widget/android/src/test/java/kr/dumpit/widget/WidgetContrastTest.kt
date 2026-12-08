package kr.dumpit.widget

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetContrastTest {
    @Test
    fun `상대 휘도는 WCAG의 sRGB 감마 2점4를 따른다`() {
        assertEquals(
            4.478089453577214,
            WidgetContrast.contrastRatio(0xFF777777L, 0xFFFFFFFFL),
            0.000001,
        )
    }

    @Test
    fun `낮은 대비의 보조색은 배경에서 4점5 대 1 이상이 된다`() {
        val original = 0xFF8C7C66L
        val background = 0xFFF7EFDFL
        val adjusted = WidgetContrast.ensureMinimumContrast(original, background)

        assertTrue(WidgetContrast.contrastRatio(original, background) < 4.5)
        assertEquals(0xFF796B58L, adjusted)
        assertTrue(WidgetContrast.contrastRatio(adjusted, background) >= 4.5)
    }

    @Test
    fun `낮은 대비의 버튼 글자는 액센트에서 4점5 대 1 이상이 된다`() {
        val accent = 0xFFD95F52L
        val adjusted = WidgetContrast.ensureMinimumContrast(0xFFFFFBF0L, accent)

        assertTrue(WidgetContrast.contrastRatio(adjusted, accent) >= 4.5)
    }

    @Test
    fun `이미 충분히 읽기 쉬운 글자색은 유지한다`() {
        val foreground = 0xFF33271EL
        val background = 0xFFFFFDF6L

        assertEquals(foreground, WidgetContrast.ensureMinimumContrast(foreground, background))
    }

    @Test
    fun `낮은 대비의 보조 버튼 경계는 카드에서 3 대 1 이상이 된다`() {
        val original = 0xFFE0D2B6L
        val background = 0xFFFFFDF6L
        val adjusted = WidgetContrast.secondaryButtonBorder(original, background)

        assertTrue(WidgetContrast.contrastRatio(original, background) < 3.0)
        assertTrue(WidgetContrast.contrastRatio(adjusted, background) >= 3.0)
    }

    @Test
    fun accentTextReadableOnBgForAllSkins() {
        for (skin in SKINS) for (dark in listOf(false, true)) {
            val p = WidgetTheme.resolve(dark = dark, bgSkin = skin, pomoSkin = null).palette
            val ratio = WidgetContrast.contrastRatio(argb(p.accentText), argb(p.bg))
            assertTrue("bgSkin=$skin dark=$dark ratio=$ratio", ratio >= 4.5)
        }
    }

    @Test
    fun pomoRestTextReadableOnRest() {
        for (skin in SKINS) for (dark in listOf(false, true)) {
            val pomo = WidgetTheme.resolve(dark = dark, bgSkin = null, pomoSkin = skin).pomo
            val ratio = WidgetContrast.contrastRatio(argb(pomo.restText), argb(pomo.rest))
            assertTrue("pomoSkin=$skin dark=$dark ratio=$ratio", ratio >= 4.5)
        }
    }

    @Test
    fun pomoWithoutSkinFollowsTheme() {
        for (skin in SKINS) for (dark in listOf(false, true)) {
            val theme = WidgetTheme.resolve(dark = dark, bgSkin = skin, pomoSkin = null)
            val p = theme.palette
            val pomo = theme.pomo
            val label = "bgSkin=$skin dark=$dark"
            assertEquals(label, p.accentFill, pomo.focus)
            assertEquals(label, p.accentSoft, pomo.rest)
            assertEquals(label, p.onAccentSoft, pomo.restText)
            assertEquals(label, p.accentText, pomo.restLine)
            val textRatio = WidgetContrast.contrastRatio(argb(pomo.restText), argb(pomo.rest))
            assertTrue("$label restText/rest=$textRatio", textRatio >= 4.5)
            // 진행 링은 pomo.soft 단색 배경 위에 그려진다
            for ((name, surface) in listOf("rest" to pomo.rest, "card" to p.card, "soft" to pomo.soft)) {
                val lineRatio = WidgetContrast.contrastRatio(argb(pomo.restLine), argb(surface))
                assertTrue("$label restLine/$name=$lineRatio", lineRatio >= 3.0)
            }
        }
    }

    @Test
    fun pomoWithoutSkinMatchesAppDefaultLight() {
        val pomo = WidgetTheme.resolve(dark = false, bgSkin = null, pomoSkin = null).pomo
        assertEquals(argb(Color(0xFFD13F30)), argb(pomo.focus))
        assertEquals(argb(Color(0xFFB53528)), argb(pomo.restLine))
    }

    @Test
    fun pomoSkinRestLineIsRestText() {
        for (pomoSkin in SKINS.filterNotNull()) for (bgSkin in SKINS) for (dark in listOf(false, true)) {
            val pomo = WidgetTheme.resolve(dark = dark, bgSkin = bgSkin, pomoSkin = pomoSkin).pomo
            assertEquals("pomoSkin=$pomoSkin bgSkin=$bgSkin dark=$dark", pomo.restText, pomo.restLine)
        }
    }

    private companion object {
        val SKINS = listOf(null, "ocean", "lavender", "rose", "sprout", "galaxy", "wood", "candy")

        fun argb(color: Color): Long = color.toArgb().toLong() and 0xFFFFFFFFL
    }
}
