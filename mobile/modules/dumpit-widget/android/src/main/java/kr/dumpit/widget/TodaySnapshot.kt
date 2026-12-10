// 필드와 모으는 규칙(buildTodaySnapshot)은 mobile/src/widget/mirror.ts buildTodayMirror와 같다 — 골든 픽스처(src/test/resources/widget-fixtures)가 둘을 묶는다
package kr.dumpit.widget

import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

private const val TODAY_SNAPSHOT_VERSION = 2

// mobile/src/tasks/orbit.ts DEFAULT_START_HOUR·DEFAULT_END_HOUR와 같다
internal const val DEFAULT_START_HOUR = 9
internal const val DEFAULT_END_HOUR = 22

private const val WIDGET_UPCOMING_LIMIT = 5
private val HERO_SECTIONS = listOf("overdue", "today")
private val UPCOMING_SECTIONS = listOf("overdue", "today", "tomorrow", "next7Days", "later")

// mobile/src/tasks/constants.ts CATEGORIES의 value → catKey — 골든 스냅샷이 8종을 모두 실어 표류를 잡는다
private val CATEGORY_KEYS = mapOf(
    "WORK" to "work", "STUDY" to "study", "APPOINTMENT" to "appointment", "CHORE" to "chore",
    "ROUTINE" to "routine", "HEALTH" to "health", "HOBBY" to "hobby", "OTHER" to "other",
)

/** hero: 마감 지남·오늘 칸(추천이 없을 때 히어로 후보). next: 다음 줄 후보(마감순 앞 5개). */
data class WidgetTask(
    val taskId: String,
    val title: String,
    val deadline: WidgetDateTime?,
    val done: Boolean,
    val category: String,
    val hero: Boolean,
    val next: Boolean,
)

data class TodaySnapshot(
    val updatedAt: Long,
    val loggedIn: Boolean,
    val startHour: Int,
    val endHour: Int,
    val suggestedId: String?,
    val tasks: List<WidgetTask>,
) {
    /**
     * 30분 주기 onUpdate·재부팅 등으로 렌더될 때 미러가 오래됐으면 신선도 게이트가 서버에서 직접 갱신하도록 판정한다.
     * 만든 날과 그리는 날이 다르면 25분이 안 지났어도 오래된 것이다 — 서버 칸(마감 지남·오늘)과 추천이 전날 기준이다.
     */
    fun isStale(nowMs: Long, zone: TimeZone = TimeZone.getDefault()): Boolean =
        nowMs - updatedAt > 25 * 60_000L || wallClock(updatedAt, zone).epochDay != wallClock(nowMs, zone).epochDay

    companion object {
        fun from(json: String?): TodaySnapshot? = runCatching {
            val o = JSONObject(json ?: return null)
            if (o.optInt("v", 0) != TODAY_SNAPSHOT_VERSION) return null
            val arr = o.optJSONArray("tasks") ?: JSONArray()
            TodaySnapshot(
                updatedAt = o.optLong("updatedAt", 0L),
                loggedIn = o.optBoolean("loggedIn", true),
                startHour = o.optInt("startHour", DEFAULT_START_HOUR),
                endHour = o.optInt("endHour", DEFAULT_END_HOUR),
                suggestedId = if (o.isNull("suggestedId")) null else o.optString("suggestedId").ifEmpty { null },
                tasks = (0 until arr.length()).map { i ->
                    val t = arr.getJSONObject(i)
                    WidgetTask(
                        taskId = t.getString("taskId"),
                        title = t.getString("title"),
                        deadline = if (t.isNull("deadline")) null else parseDeadline(t.optString("deadline")),
                        done = t.optBoolean("done", false),
                        category = t.optString("category", "other"),
                        hero = t.optBoolean("hero", false),
                        next = t.optBoolean("next", false),
                    )
                },
            )
        }.getOrNull()
    }
}

fun TodaySnapshot.toJson(): String = JSONObject().apply {
    put("v", TODAY_SNAPSHOT_VERSION)
    put("updatedAt", updatedAt)
    put("loggedIn", loggedIn)
    put("startHour", startHour)
    put("endHour", endHour)
    // org.json은 put(key, null)이면 키를 지운다 — 필드를 남기려고 NULL을 넣는다
    put("suggestedId", suggestedId ?: JSONObject.NULL)
    put("tasks", JSONArray().apply {
        tasks.forEach { t ->
            put(JSONObject().apply {
                put("taskId", t.taskId)
                put("title", t.title)
                put("deadline", t.deadline?.let(::localDateTimeString) ?: JSONObject.NULL)
                put("done", t.done)
                put("category", t.category)
                put("hero", t.hero)
                put("next", t.next)
            })
        }
    })
}.toString()

/** deadline은 서버 원문(Jackson 배열은 "YYYY-MM-DDTHH:mm"으로 맞춘 것) — 못 읽는 값은 스냅샷을 만들 때 마감 없음이 된다 */
data class PlanningTask(val taskId: String, val title: String, val status: String, val deadline: String?, val category: String?)

/** suggested: nowSuggestion.task 원본 */
data class PlanningInput(val sections: Map<String, List<PlanningTask>>, val tasks: List<PlanningTask>, val suggested: PlanningTask?)

// isNull은 키 없음과 JSON null을 함께 거른다 — optString은 JSON null을 "null" 글자로 돌려주는 구현이 있다
private fun JSONObject.stringOrNull(key: String): String? = if (isNull(key)) null else optString(key)

// Jackson이 LocalDateTime을 [y, m, d, h, mi(, s, ns)]로 보낼 때가 있다. 초 이하는 스냅샷이 분 단위라 버린다
private fun arrayDeadline(a: JSONArray): String? {
    if (a.length() < 3) return null
    val (year, month, day, hour, minute) = (0 until 5).map { i ->
        if (i >= a.length()) 0 else (a.opt(i) as? Number)?.toInt() ?: return null
    }
    return localDateTimeString(WidgetDateTime(year, month, day, hour, minute))
}

private fun planningTaskFrom(t: JSONObject): PlanningTask? {
    val taskId = t.stringOrNull("taskId")?.ifEmpty { null } ?: return null
    val deadline = when (val d = t.opt("deadline")) {
        is String -> d
        is JSONArray -> arrayDeadline(d)
        else -> null
    }
    return PlanningTask(taskId, t.stringOrNull("title") ?: "", t.stringOrNull("status") ?: "", deadline, t.stringOrNull("category"))
}

private fun planningTasks(arr: JSONArray?): List<PlanningTask> =
    if (arr == null) emptyList() else (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let(::planningTaskFrom) }

/** GET /dashboard/planning 응답 */
internal fun planningFrom(o: JSONObject): PlanningInput {
    val sections = o.optJSONObject("sections")
    return PlanningInput(
        sections = sections?.keys()?.asSequence()?.associateWith { planningTasks(sections.optJSONArray(it)) } ?: emptyMap(),
        tasks = planningTasks(o.optJSONArray("tasks")),
        suggested = o.optJSONObject("nowSuggestion")?.optJSONObject("task")?.let(::planningTaskFrom),
    )
}

private fun PlanningTask.isOpen() = status != "DONE" && status != "CANCELLED"

internal fun buildTodaySnapshot(
    input: PlanningInput,
    focusTaskId: String?,
    startHour: Int,
    endHour: Int,
    now: WidgetDateTime,
    updatedAt: Long,
): TodaySnapshot {
    val collected = LinkedHashMap<String, WidgetTask>()
    // 같은 id는 처음 것만 남기고, 뒤에서 다시 나오면 next만 OR한다
    fun add(task: PlanningTask?, hero: Boolean, next: Boolean = false) {
        if (task == null || task.status == "CANCELLED") return
        val seen = collected[task.taskId]
        if (seen != null) {
            if (next && !seen.next) collected[task.taskId] = seen.copy(next = true)
            return
        }
        collected[task.taskId] = WidgetTask(
            taskId = task.taskId,
            title = task.title,
            deadline = parseDeadline(task.deadline),
            done = task.status == "DONE",
            category = CATEGORY_KEYS[task.category] ?: "other",
            hero = hero,
            next = next,
        )
    }

    HERO_SECTIONS.forEach { key -> input.sections[key].orEmpty().forEach { add(it, hero = true) } }
    input.tasks.filter { parseDeadline(it.deadline)?.epochDay == now.epochDay }.forEach { add(it, hero = false) }
    val suggested = input.suggested
    // 앱의 낙관 갱신은 planning.tasks에만 반영되므로 추천 원본 대신 같은 id의 최신본을 쓴다
    add(suggested?.let { s -> input.tasks.firstOrNull { it.taskId == s.taskId } ?: s }, hero = false)
    if (focusTaskId != null) add(input.tasks.firstOrNull { it.taskId == focusTaskId }, hero = false)
    // 앞 5개를 고른 뒤에 같은 id를 합친다 — 칸 사이 중복도 5개에 센다(JS slice 뒤 add와 같다)
    UPCOMING_SECTIONS.flatMap { input.sections[it].orEmpty() }
        .mapNotNull { t -> if (t.isOpen()) parseDeadline(t.deadline)?.let { t to it } else null }
        .sortedBy { it.second }
        .take(WIDGET_UPCOMING_LIMIT)
        .forEach { add(it.first, hero = false, next = true) }

    return TodaySnapshot(updatedAt, true, startHour, endHour, suggested?.taskId, collected.values.toList())
}

/** 위젯 체크의 낙관 반영 — 그 일만 끝낸 것으로 바꾼다. 스냅샷이 없거나 v2가 아니거나 깨졌으면 null(낙관 생략). */
internal fun markDoneJson(json: String?, taskId: String): String? {
    val snapshot = TodaySnapshot.from(json) ?: return null
    return snapshot.copy(tasks = snapshot.tasks.map { if (it.taskId == taskId) it.copy(done = true) else it }).toJson()
}

internal fun loggedOutJson(nowMs: Long): String =
    TodaySnapshot(nowMs, false, DEFAULT_START_HOUR, DEFAULT_END_HOUR, null, emptyList()).toJson()
