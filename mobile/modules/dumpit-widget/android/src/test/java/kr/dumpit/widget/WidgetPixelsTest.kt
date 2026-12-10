package kr.dumpit.widget

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class WidgetPixelsTest {
    @Test
    fun `crispScale은 기준dp×density÷격자를 반올림하고 1 아래로 내려가지 않는다`() {
        assertEquals(3, crispScale(24f, 24, 2.625f))
        assertEquals(2, crispScale(11f, 16, 2.625f))
        assertEquals(1, crispScale(11f, 16, 2.0f))
        assertEquals(4, crispScale(12f, 12, 3.5f))
        assertEquals(5, crispScale(64f, 32, 2.625f))
        assertEquals(1, crispScale(1f, 24, 1.0f))
    }

    @Test
    fun `fitScale은 정수배를 지킨 채 폭 안에 들 때까지만 줄이고 1 아래로 내리지 않는다`() {
        assertEquals(3, fitScale(4, 111, 426f))
        assertEquals(3, fitScale(3, 111, 426f))
        assertEquals(4, fitScale(4, 111, 444f))
        assertEquals(1, fitScale(4, 111, 50f))
        assertEquals(4, fitScale(4, 111, Float.POSITIVE_INFINITY))
        assertEquals(2, fitScale(2, 0, 10f))
    }

    @Test
    fun `도트 문구와 그림의 dp 크기는 고른 정수배로 잰다`() {
        assertEquals(48f * 3 / 2.625f, dotPhraseWidthDp("w_p_complete", 12f, 2.625f), 0.001f)
        assertEquals(111f * 4 / 3f, dotPhraseWidthDp("w_p_empty", 15f, 3f), 0.001f)
        assertEquals(0f, dotPhraseWidthDp("w_p_없음", 12f, 3f), 0f)
        assertEquals(16f, dotPhraseHeightDp("w_p_complete", 12f, 2.625f), 0.001f)
        assertEquals(14f * 2 / 1.5f, dotPhraseHeightDp("w_p_complete", 12f, 1.5f), 0.001f)
        assertEquals(32f * 5 / 2.625f, dotImageSizeDp(32, 64f, 2.625f), 0.001f)
        assertEquals(64f, dotImageSizeDp(32, 64f, 3f), 0.001f)
    }

    @Test
    fun `pxToDp는 비트맵 px를 density로 나눈다`() {
        assertEquals(16f, pxToDp(42, 2.625f).value, 0.0001f)
    }

    @Test
    fun `effectiveWidgetSize는 0과 1 사이 비율만 곱한다`() {
        val reported = DpSize(423.dp, 179.dp)
        val samsung = effectiveWidgetSize(reported, 0.8f)
        assertEquals(338.4f, samsung.width.value, 0.001f)
        assertEquals(143.2f, samsung.height.value, 0.001f)
        assertEquals(reported, effectiveWidgetSize(reported, null))
        assertEquals(reported, effectiveWidgetSize(reported, 1.2f))
        assertEquals(reported, effectiveWidgetSize(reported, 0f))
        assertEquals(reported, effectiveWidgetSize(reported, 1f))
    }

    @Test
    fun `히어로 틀 바깥 모서리는 런처 둥근 잘림 안에 든다`() {
        for (r in listOf(16f, 24f, 28f)) {
            assertTrue("r=$r", insideRoundedRect(12f, 8f, 250f, 170f, r))
            assertTrue("r=$r 맞은편", insideRoundedRect(250f - 12f, 170f - 8f, 250f, 170f, r))
        }
        assertTrue(insideRoundedRect(12f, 4f, 250f, 170f, 24f))
        assertFalse(insideRoundedRect(2f, 2f, 250f, 170f, 16f))
        assertFalse(insideRoundedRect(-1f, 85f, 250f, 170f, 16f))
    }

    @Test
    fun `dgmWidthPx는 둥근모 전진폭을 더한다`() {
        assertEquals(8 * 5 + 8 + 16 * 2, dgmWidthPx("17:00 마감"))
        assertEquals(80, dgmWidthPx("17:00 마감"))
        assertEquals(24, dgmWidthPx("9시"))
        assertEquals(16, dgmWidthPx("1★"))
        assertEquals(0, dgmWidthPx(""))
    }

    @Test
    fun `dgmParts는 낱자 리소스를 고르고 공백과 모르는 글자는 리소스 없이 8칸 전진한다`() {
        assertEquals(
            listOf(
                GlyphPart("w_g_31", 8),
                GlyphPart(null, 8),
                GlyphPart("w_g_b9c8", 16),
                GlyphPart(null, 8),
                GlyphPart("w_g_3a", 8),
            ),
            dgmParts("1 마★:"),
        )
    }

    @Test
    fun `dgmParts가 고르는 낱자 리소스는 모두 PNG가 있다`() {
        val text = WidgetAssets.DGM_ADVANCE.keys.joinToString("")
        val names = dgmParts(text).mapNotNull { it.res }
        assertEquals(WidgetAssets.DGM_ADVANCE.size - 1, names.size)
        names.forEach { name ->
            assertTrue(name, resourceFile("src/main/res/drawable-nodpi/$name.png") != null)
        }
    }

    // 위젯 그림은 이름으로 찾는다(getIdentifier) — R8 리소스 축소가 지우지 않게 keep 규칙이 w_ 접두사 전부를 붙잡는다
    @Test
    fun `R8 keep 규칙은 w_ 그림을 모두 붙잡고 drawable-nodpi 파일은 모두 w_로 시작한다`() {
        val keep = requireNotNull(resourceFile("src/main/res/raw/keep_dumpit_widget.xml"))
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(keep).documentElement
        assertTrue(root.getAttribute("tools:keep").split(',').map(String::trim).contains("@drawable/w_*"))

        val nodpi = requireNotNull(resourceFile("src/main/res/drawable-nodpi/w_g_30.png")).parentFile
        val files = nodpi.listFiles().orEmpty().filter(File::isFile)
        assertTrue(files.isNotEmpty())
        assertEquals(emptyList<String>(), files.map(File::getName).filterNot { it.startsWith("w_") })
    }

    @Test
    fun `barGeometry는 손잡이 가운데를 채움 끝에 두고 막대 안으로 묶는다`() {
        assertEquals(BarGeometry(12, 4, 4, 113, 109, 8, 226), barGeometry(226, 1f, 0.5f))
        assertEquals(0, barGeometry(226, 1f, 0f).knobLeftPx)
        assertEquals(0, barGeometry(226, 1f, 0f).fillWidthPx)
        assertEquals(218, barGeometry(226, 1f, 1f).knobLeftPx)
        assertEquals(218, barGeometry(226, 1f, 1.5f).knobLeftPx)
        assertEquals(226, barGeometry(226, 1f, 1.5f).fillWidthPx)
        assertEquals(0, barGeometry(226, 1f, Float.NaN).fillWidthPx)
    }

    @Test
    fun `barGeometry의 dp는 density를 곱해 반올림한다`() {
        val g = barGeometry(600, 2.625f, 0.5f)
        assertEquals(32, g.heightPx)
        assertEquals(11, g.trackTopPx)
        assertEquals(11, g.trackHeightPx)
        assertEquals(21, g.knobWidthPx)
        assertEquals(300 - 21 / 2, g.knobLeftPx)
    }

    @Test
    fun `dotCount는 앱 PixelDots와 같은 식이다`() {
        assertEquals(82, dotCount(328, 2, 2))
        assertEquals(0, dotCount(0, 2, 2))
        assertEquals(1, dotCount(2, 2, 2))
    }

    @Test
    fun `점선 한 칸은 시안 2dp에 가장 가까운 정수 px다`() {
        assertEquals(3, dotLineUnitPx(1.5f))
        assertEquals(5, dotLineUnitPx(2.625f))
        assertEquals(6, dotLineUnitPx(3f))
        assertEquals(2, dotLineUnitPx(1f))
    }

    private fun resourceFile(relative: String): File? =
        sequenceOf("", "../modules/dumpit-widget/android/", "modules/dumpit-widget/android/", "mobile/modules/dumpit-widget/android/")
            .map { File(it + relative) }.firstOrNull(File::isFile)
}
