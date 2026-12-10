package kr.dumpit.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale
import java.util.TimeZone

class WidgetDatesTest {
    private val now = WidgetDateTime(2026, 12, 10, 14, 20)
    private fun at(month: Int, day: Int, hour: Int, minute: Int) = WidgetDateTime(2026, month, day, hour, minute)
    private fun day(year: Int, month: Int, day: Int) = WidgetDateTime(year, month, day, 9, 0)

    @Test
    fun `parseDeadline은 분·초·소수 초를 읽고 못 읽으면 null`() {
        val five = at(12, 10, 17, 0)
        assertEquals(five, parseDeadline("2026-12-10T17:00"))
        assertEquals(five, parseDeadline("2026-12-10T17:00:00"))
        assertEquals(five, parseDeadline("2026-12-10T17:00:00.123"))
        assertNull(parseDeadline("2026-13-40T99:99"))
        assertNull(parseDeadline(""))
        assertNull(parseDeadline(null))
    }

    @Test
    fun `parseDeadline은 없는 날짜·시각과 다른 형식을 거른다`() {
        assertEquals(WidgetDateTime(2028, 2, 29, 10, 0), parseDeadline("2028-02-29T10:00"))
        assertNull(parseDeadline("2026-02-29T10:00"))
        assertNull(parseDeadline("2100-02-29T10:00"))
        assertNull(parseDeadline("2026-04-31T10:00"))
        assertNull(parseDeadline("2026-12-10T24:00"))
        assertNull(parseDeadline("2026-12-10T17:60"))
        assertNull(parseDeadline("2026-12-10T17:00:60"))
        assertNull(parseDeadline("2026-12-10 17:00"))
        assertNull(parseDeadline(" 2026-12-10T17:00"))
        assertNull(parseDeadline("2026-12-10"))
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
        val newYear = WidgetDateTime(2027, 1, 1, 0, 10)
        assertEquals("내일 00:10", formatDueLabel(newYear, at(12, 31, 23, 59)))
    }

    @Test
    fun `날짜 차이는 달·해 경계와 윤일을 넘는다`() {
        assertEquals("내일 09:00", formatDueLabel(day(2026, 12, 1), at(11, 30, 10, 0)))
        assertEquals("내일 09:00", formatDueLabel(day(2026, 3, 1), day(2026, 2, 28)))
        assertEquals("내일 09:00", formatDueLabel(day(2028, 2, 29), day(2028, 2, 28)))
        assertEquals("내일 09:00", formatDueLabel(day(2028, 3, 1), day(2028, 2, 29)))
        assertEquals("내일 09:00", formatDueLabel(day(2100, 3, 1), day(2100, 2, 28)))
        assertEquals("3/1(수) 09:00", formatDueLabel(day(2000, 3, 1), day(2000, 2, 28)))
        assertEquals("12/11(금) 09:00", formatDueLabel(day(2026, 12, 11), day(2026, 11, 10)))
        assertEquals("12/10(수) 09:00", formatDueLabel(day(2025, 12, 10), now))
        assertEquals(366, day(2029, 1, 1).epochDay - day(2028, 1, 1).epochDay)
        assertEquals(365, day(2027, 1, 1).epochDay - day(2026, 1, 1).epochDay)
    }

    @Test
    fun `요일은 알려진 날짜와 같다`() {
        val known = listOf(
            day(1970, 1, 1) to "목", day(1969, 12, 31) to "수", day(2000, 2, 29) to "화",
            day(2028, 2, 29) to "화", day(2026, 1, 1) to "목", day(2026, 12, 9) to "수",
            day(2026, 12, 13) to "일", day(2026, 12, 19) to "토",
        )
        for ((d, name) in known) assertEquals("$d", name, "일월화수목금토"[d.weekday].toString())
    }

    @Test
    fun `epochDay는 1970-01-01이 0이고 1900~2100 모든 날에서 하루씩 는다`() {
        assertEquals(0, epochDayOf(1970, 1, 1))
        assertEquals(20797, epochDayOf(2026, 12, 10))
        var expected = epochDayOf(1900, 1, 1)
        for (year in 1900..2100) for (month in 1..12) {
            val leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
            val days = when (month) {
                2 -> if (leap) 29 else 28
                4, 6, 9, 11 -> 30
                else -> 31
            }
            for (d in 1..days) assertEquals("$year-$month-$d", expected++, epochDayOf(year, month, d))
        }
    }

    @Test
    fun `wallClock은 주어진 시간대의 벽시계다`() {
        val utc = TimeZone.getTimeZone("UTC")
        val seoul = TimeZone.getTimeZone("Asia/Seoul")
        assertEquals(WidgetDateTime(2026, 12, 10, 5, 20), wallClock(1_796_880_000_000L, utc))
        assertEquals(WidgetDateTime(2026, 12, 10, 14, 20), wallClock(1_796_880_000_000L, seoul))
        assertEquals(WidgetDateTime(2027, 1, 1, 0, 30), wallClock(1_798_731_000_000L, seoul))
    }

    @Test
    fun `wallClock은 기기 로캘이 불기 달력이어도 서기 연도다`() {
        val saved = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("th-TH"))
            assertEquals(2026, wallClock(1_796_880_000_000L, TimeZone.getTimeZone("UTC")).year)
        } finally {
            Locale.setDefault(saved)
        }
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
            formatDueLabel(WidgetDateTime(2027, 1, 1, 0, 10), at(12, 31, 23, 59)),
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
