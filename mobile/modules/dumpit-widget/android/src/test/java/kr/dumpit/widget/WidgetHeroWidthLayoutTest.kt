package kr.dumpit.widget

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.SizeMode
import org.junit.Assert.assertEquals
import org.junit.Test

class WidgetHeroWidthLayoutTest {
    private val TODAY_PROVIDER_MIN_SIZE = DpSize(250.dp, 170.dp)

    @Test
    fun `실제 크기에서 총 20dp 양쪽 여백을 제외한다`() {
        assertEquals(383.dp, widgetSafeContentWidth(423.dp))
        assertEquals(210.dp, widgetSafeContentWidth(250.dp))
        assertEquals(140.dp, widgetSafeContentWidth(180.dp))
        assertEquals(0.dp, widgetSafeContentWidth(30.dp))
    }

    @Test
    fun `오늘 위젯 provider 최소 크기는 시안 4×2이고 줄 없는 기본 배치다`() {
        assertProvider("today_tasks", TODAY_PROVIDER_MIN_SIZE, 4, 2)
        assertEquals(TodayLayout.Regular(0), todayLayoutFor(TODAY_PROVIDER_MIN_SIZE))
    }

    @Test
    fun `뽀모도로 provider 최소 크기는 시안 3×3 세로 배치이고 넓은 변형 높이까지 줄일 수 있다`() {
        assertProvider("pomodoro", POMO_MOCK_TALL, 3, 3, minResizeHeight = POMO_MOCK_WIDE.height)
        assertEquals(PomodoroLayout.Tall, pomodoroLayoutFor(POMO_MOCK_TALL))
        assertEquals(PomodoroLayout.Wide, pomodoroLayoutFor(POMO_MOCK_WIDE))
    }

    @Test
    fun `두 위젯은 호스트의 실제 크기를 사용한다`() {
        assertEquals(SizeMode.Exact, TodayTasksWidget().sizeMode)
        assertEquals(SizeMode.Exact, PomodoroWidget().sizeMode)
    }

    private fun assertProvider(name: String, minSize: DpSize, columns: Int, rows: Int, minResizeHeight: Dp = minSize.height) {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        val provider = factory.newDocumentBuilder().parse(resourceFile("src/main/res/xml/${name}_widget_info.xml")).documentElement
        fun attr(name: String) = provider.getAttributeNS("http://schemas.android.com/apk/res/android", name)
        assertEquals("${minSize.width.value.toInt()}dp", attr("minWidth"))
        assertEquals(attr("minWidth"), attr("minResizeWidth"))
        assertEquals("${minSize.height.value.toInt()}dp", attr("minHeight"))
        assertEquals("${minResizeHeight.value.toInt()}dp", attr("minResizeHeight"))
        assertEquals(columns.toString(), attr("targetCellWidth"))
        assertEquals(rows.toString(), attr("targetCellHeight"))
    }

    private fun resourceFile(relative: String): File =
        sequenceOf("", "../modules/dumpit-widget/android/", "modules/dumpit-widget/android/", "mobile/modules/dumpit-widget/android/")
            .map { File(it + relative) }.first(File::isFile)
}
