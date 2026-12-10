// 규칙 원본은 mobile/src/tasks/dates.ts formatDueLabel·taskTabs.ts rowDueText — 바꾸면 함께 고친다. 기대값 픽스처(widget-fixtures/today_model.expected.json)가 둘을 묶는다
package kr.dumpit.widget

import java.util.GregorianCalendar
import java.util.TimeZone

// minSdk 24에 core library desugaring이 없어 java.time(API 26+)을 쓰지 않는다 — 날짜 계산은 정수로 한다
private const val WEEKDAYS = "일월화수목금토"

/** 기기 로컬 벽시계 시각(분 단위). 앱이 마감을 오프셋 없는 로컬 시각으로 읽는 것과 같다. */
data class WidgetDateTime(val year: Int, val month: Int, val day: Int, val hour: Int, val minute: Int) :
    Comparable<WidgetDateTime> {
    val epochDay: Int get() = epochDayOf(year, month, day)

    /** 0 = 일요일 … 6 = 토요일. 1970-01-01은 목요일이다. */
    val weekday: Int get() = Math.floorMod(epochDay + 4, 7)

    override fun compareTo(other: WidgetDateTime): Int =
        compareValuesBy(this, other, { it.year }, { it.month }, { it.day }, { it.hour }, { it.minute })
}

/** 1970-01-01부터의 일수 — Howard Hinnant days_from_civil */
internal fun epochDayOf(year: Int, month: Int, day: Int): Int {
    val y = if (month <= 2) year - 1 else year
    val era = Math.floorDiv(y, 400)
    val yoe = y - era * 400
    val doy = (153 * ((month + 9) % 12) + 2) / 5 + day - 1
    val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    return era * 146_097 + doe - 719_468
}

private fun isLeapYear(year: Int) = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)

private fun daysInMonth(year: Int, month: Int): Int = when (month) {
    2 -> if (isLeapYear(year)) 29 else 28
    4, 6, 9, 11 -> 30
    else -> 31
}

private val DEADLINE = Regex("""(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?""")

/** 스냅샷 마감("YYYY-MM-DDTHH:mm", 초·소수 초 허용, 초는 버린다) — 없는 날짜·시각이면 마감 없음 */
internal fun parseDeadline(s: String?): WidgetDateTime? {
    val m = DEADLINE.matchEntire(s ?: return null) ?: return null
    val (year, month, day, hour, minute) = m.groupValues.subList(1, 6).map(String::toInt)
    val second = m.groupValues[6].ifEmpty { "0" }.toInt()
    if (month !in 1..12 || day !in 1..daysInMonth(year, month)) return null
    if (hour !in 0..23 || minute !in 0..59 || second !in 0..59) return null
    return WidgetDateTime(year, month, day, hour, minute)
}

/**
 * epochMs의 벽시계 시각 — 기본값은 기기 시간대.
 * Calendar.getInstance()는 로캘에 따라 불기·일본 연호 달력을 돌려줄 수 있어 서기 연도가 보장되는 GregorianCalendar를 쓴다.
 */
internal fun wallClock(epochMs: Long, zone: TimeZone = TimeZone.getDefault()): WidgetDateTime {
    val c = GregorianCalendar(zone).apply { timeInMillis = epochMs }
    return WidgetDateTime(
        c.get(GregorianCalendar.YEAR),
        c.get(GregorianCalendar.MONTH) + 1,
        c.get(GregorianCalendar.DAY_OF_MONTH),
        c.get(GregorianCalendar.HOUR_OF_DAY),
        c.get(GregorianCalendar.MINUTE),
    )
}

// String.format은 기기 로캘에 따라 숫자가 아라비아 숫자가 아닐 수 있다 — 둥근모 낱자는 ASCII 숫자뿐이다
private fun pad2(n: Int): String = n.toString().padStart(2, '0')

internal fun hhmm(at: WidgetDateTime): String = "${pad2(at.hour)}:${pad2(at.minute)}"

/** 스냅샷 마감 형식 "YYYY-MM-DDTHH:mm" — 앱 toLocalDateTimeString과 같다 */
internal fun localDateTimeString(at: WidgetDateTime): String =
    "${at.year.toString().padStart(4, '0')}-${pad2(at.month)}-${pad2(at.day)}T${hhmm(at)}"

internal fun formatDueLabel(at: WidgetDateTime?, now: WidgetDateTime): String {
    if (at == null) return "언젠가"
    return when (at.epochDay - now.epochDay) {
        0 -> "오늘 ${hhmm(at)}"
        1 -> "내일 ${hhmm(at)}"
        else -> "${at.month}/${at.day}(${WEEKDAYS[at.weekday]}) ${hhmm(at)}"
    }
}

/** 히어로 마감 글자 — 앱 rowDueText의 열린 일 경로 */
internal fun heroDueText(at: WidgetDateTime, now: WidgetDateTime): String =
    if (at.epochDay == now.epochDay) hhmm(at) else formatDueLabel(at, now)
