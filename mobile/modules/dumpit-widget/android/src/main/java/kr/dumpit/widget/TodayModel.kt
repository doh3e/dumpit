// 규칙 원본은 mobile/src/tasks/heroModel.ts·taskTabs.ts — 바꾸면 함께 고친다. 기대값 픽스처(widget-fixtures/today_model.expected.json)가 둘을 묶는다
package kr.dumpit.widget

enum class TodayState { Task, Done, Empty }

/** today: 마감이 그리는 날과 같은 일(마감순) — 궤도선 점. hotId: Task 상태의 히어로 id. */
data class TodayView(
    val state: TodayState,
    val hero: WidgetTask?,
    val dueText: String?,
    val overdue: Boolean,
    val nextText: String,
    val today: List<WidgetTask>,
    val hotId: String?,
)

// 앱 sortByDeadline과 같이 안정 정렬이고 마감 없는 일은 끝이다 — 같은 마감은 스냅샷 순서를 지킨다
private fun List<WidgetTask>.byDeadline(): List<WidgetTask> =
    sortedWith(compareBy(nullsLast<WidgetDateTime>()) { it.deadline })

internal fun resolveToday(snapshot: TodaySnapshot, focusTaskId: String?, now: WidgetDateTime): TodayView {
    val tasks = snapshot.tasks
    val today = tasks.filter { it.deadline?.epochDay == now.epochDay }.byDeadline()
    val allDone = today.isNotEmpty() && today.all { it.done }

    fun openTask(id: String?) = id?.let { tasks.firstOrNull { t -> t.taskId == it && !t.done } }
    val focus = openTask(focusTaskId)
    // 스냅샷에 없는 추천(취소 등)은 추천 없음으로 보고 대신 규칙으로 넘어간다
    val suggested = openTask(snapshot.suggestedId)
    val fallback = tasks.filter { it.hero && !it.done }.byDeadline().firstOrNull()
    val hero = focus ?: suggested ?: fallback

    val state = when {
        allDone && focus == null -> TodayState.Done
        hero != null -> TodayState.Task
        else -> TodayState.Empty
    }
    val hotId = if (state == TodayState.Task) hero?.taskId else null
    val deadline = hero?.deadline
    val next = tasks.filter { it.next && !it.done && it.deadline != null && it.taskId != hotId }.byDeadline().firstOrNull()

    return TodayView(
        state = state,
        hero = hero,
        dueText = deadline?.let { heroDueText(it, now) },
        overdue = deadline != null && deadline < now,
        nextText = next?.let { "다음은 ${formatDueLabel(it.deadline, now)} ${it.title}" } ?: "남은 할 일이 없어요",
        today = today,
        hotId = hotId,
    )
}

/** 히어로 아래 줄 — 히어로를 뺀 오늘의 열린 일. 마감 지남(deadline < now)은 넣지 않는다(서버 bucketOf와 같은 경계). */
internal fun todayRows(view: TodayView, count: Int, now: WidgetDateTime): List<WidgetTask> =
    view.today.filter { t ->
        val d = t.deadline
        !t.done && t.taskId != view.hotId && d != null && d >= now
    }.take(count)
