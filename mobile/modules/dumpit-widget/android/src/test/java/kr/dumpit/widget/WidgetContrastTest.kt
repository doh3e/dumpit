package kr.dumpit.widget

import org.junit.Assert.assertEquals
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
}
