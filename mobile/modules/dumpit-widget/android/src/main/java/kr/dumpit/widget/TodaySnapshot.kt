// 필드는 mobile/src/widget/mirror.ts buildTodayMirror(v2)와 같아야 한다 — 골든 픽스처(src/test/resources/widget-fixtures)가 둘을 묶는다
package kr.dumpit.widget

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime

private const val TODAY_SNAPSHOT_VERSION = 2

/** hero: 마감 지남·오늘 칸(추천이 없을 때 히어로 후보). next: 다음 줄 후보(마감순 앞 5개). */
data class WidgetTask(
    val taskId: String,
    val title: String,
    val deadline: LocalDateTime?,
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
    /** 30분 주기 onUpdate·재부팅 등으로 렌더될 때 미러가 오래됐으면 신선도 게이트가 서버에서 직접 갱신하도록 판정한다. */
    fun isStale(nowMs: Long): Boolean = nowMs - updatedAt > 25 * 60_000L

    companion object {
        fun from(json: String?): TodaySnapshot? = runCatching {
            val o = JSONObject(json ?: return null)
            if (o.optInt("v", 0) != TODAY_SNAPSHOT_VERSION) return null
            val arr = o.optJSONArray("tasks") ?: JSONArray()
            TodaySnapshot(
                updatedAt = o.optLong("updatedAt", 0L),
                loggedIn = o.optBoolean("loggedIn", true),
                startHour = o.optInt("startHour", 9),
                endHour = o.optInt("endHour", 22),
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
