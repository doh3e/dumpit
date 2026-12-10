// 규칙 원본은 mobile/src/tasks/dates.ts formatDueLabel·taskTabs.ts rowDueText — 바꾸면 함께 고친다
package kr.dumpit.widget

import java.time.LocalDateTime
import java.time.format.DateTimeParseException

private const val WEEKDAYS = "일월화수목금토"

/** 스냅샷 마감("YYYY-MM-DDTHH:mm", 초·소수 초 허용) — 못 읽으면 마감 없음 */
internal fun parseDeadline(s: String?): LocalDateTime? {
    if (s.isNullOrEmpty()) return null
    return try {
        LocalDateTime.parse(s)
    } catch (e: DateTimeParseException) {
        null
    }
}

// String.format은 기기 로캘에 따라 숫자가 아라비아 숫자가 아닐 수 있다 — 둥근모 낱자는 ASCII 숫자뿐이다
private fun pad2(n: Int): String = n.toString().padStart(2, '0')

internal fun hhmm(at: LocalDateTime): String = "${pad2(at.hour)}:${pad2(at.minute)}"

internal fun formatDueLabel(at: LocalDateTime?, now: LocalDateTime): String {
    if (at == null) return "언젠가"
    val day = at.toLocalDate()
    val today = now.toLocalDate()
    return when (day) {
        today -> "오늘 ${hhmm(at)}"
        today.plusDays(1) -> "내일 ${hhmm(at)}"
        else -> "${at.monthValue}/${at.dayOfMonth}(${WEEKDAYS[at.dayOfWeek.value % 7]}) ${hhmm(at)}"
    }
}

/** 히어로 마감 글자 — 앱 rowDueText의 열린 일 경로 */
internal fun heroDueText(at: LocalDateTime, now: LocalDateTime): String =
    if (at.toLocalDate() == now.toLocalDate()) hhmm(at) else formatDueLabel(at, now)
