package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class WidgetDatesTest {
    private val now = LocalDateTime.of(2026, 12, 10, 14, 20)
    private fun at(month: Int, day: Int, hour: Int, minute: Int) = LocalDateTime.of(2026, month, day, hour, minute)

    @Test
    fun `parseDeadline은 분·초·소수 초를 읽고 못 읽으면 null`() {
        val five = at(12, 10, 17, 0)
        assertEquals(five, parseDeadline("2026-12-10T17:00"))
        assertEquals(five, parseDeadline("2026-12-10T17:00:00"))
        assertEquals(five, parseDeadline("2026-12-10T17:00:00.123")?.withNano(0))
        assertNull(parseDeadline("2026-13-40T99:99"))
        assertNull(parseDeadline(""))
        assertNull(parseDeadline(null))
    }

    @Test
    fun `formatDueLabel은 앱과 같은 오늘·내일·M-D(요일) 글자다`() {
        assertEquals("오늘 17:00", formatDueLabel(at(12, 10, 17, 0), now))
        assertEquals("내일 10:00", formatDueLabel(at(12, 11, 10, 0), now))
        assertEquals("12/9(수) 18:00", formatDueLabel(at(12, 9, 18, 0), now))
        assertEquals("언젠가", formatDueLabel(null, now))
    }

    @Test
    fun `formatDueLabel은 해를 넘겨도 다음 날이면 내일이다`() {
        val newYear = LocalDateTime.of(2027, 1, 1, 0, 10)
        assertEquals("내일 00:10", formatDueLabel(newYear, at(12, 31, 23, 59)))
    }

    @Test
    fun `heroDueText는 같은 날이면 HH-MM만, 아니면 formatDueLabel`() {
        assertEquals("17:00", heroDueText(at(12, 10, 17, 0), now))
        assertEquals("내일 10:00", heroDueText(at(12, 11, 10, 0), now))
    }

    @Test
    fun `만드는 모든 마감 글자는 둥근모 글자 집합 안이다`() {
        val labels = listOf(
            formatDueLabel(at(12, 10, 17, 0), now),
            formatDueLabel(at(12, 11, 10, 0), now),
            formatDueLabel(at(12, 9, 18, 0), now),
            formatDueLabel(LocalDateTime.of(2027, 1, 1, 0, 10), at(12, 31, 23, 59)),
            heroDueText(at(12, 10, 17, 0), now),
            heroDueText(at(12, 11, 10, 0), now),
            " 마감",
            " 마감 지남",
        ) + (0..6).map { formatDueLabel(at(12, 13 + it, 9, 5), now) }
        for (label in labels) {
            for (c in label) assertTrue("'$c' in '$label'", c in WidgetAssets.DGM_ADVANCE)
        }
    }
}
