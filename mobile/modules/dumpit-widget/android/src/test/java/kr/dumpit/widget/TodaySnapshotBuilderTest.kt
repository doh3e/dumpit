package kr.dumpit.widget

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TodaySnapshotBuilderTest {
    private val fixtureNow = WidgetDateTime(2026, 12, 10, 14, 20)

    private fun fixture(name: String): String =
        requireNotNull(javaClass.classLoader?.getResource("widget-fixtures/$name")).readText()

    private fun fixtureSnapshot(focusTaskId: String? = "t-focus"): TodaySnapshot =
        buildTodaySnapshot(planningFrom(JSONObject(fixture("planning.json"))), focusTaskId, 9, 22, fixtureNow, 0L)

    /** org.json 값을 Kotlin Map·List로 — 키 순서와 무관하게 구조를 비교한다 */
    private fun plain(value: Any?): Any? = when (value) {
        is JSONObject -> value.keys().asSequence().associateWith { plain(value.get(it)) }
        is JSONArray -> (0 until value.length()).map { plain(value.get(it)) }
        JSONObject.NULL -> null
        else -> value
    }

    private fun structure(json: String): Any? = plain(JSONObject(json).put("updatedAt", 0))

    private fun task(
        id: String, deadline: String?, status: String = "TODO", category: String? = "WORK",
    ) = PlanningTask(id, "일 $id", status, deadline, category)

    private fun ids(snapshot: TodaySnapshot) = snapshot.tasks.map { it.taskId }

    @Test
    fun `planning 픽스처로 만든 스냅샷이 골든과 같다`() {
        assertEquals(structure(fixture("today_snapshot_v2.golden.json")), structure(fixtureSnapshot().toJson()))
    }

    @Test
    fun `CANCELLED 제외 — 오늘 칸·집중 어디서도 넣지 않는다`() {
        assertFalse("t-cancel" in ids(fixtureSnapshot()))
        assertFalse("t-cancel" in ids(fixtureSnapshot(focusTaskId = "t-cancel")))
    }

    @Test
    fun `이상한 마감은 null이고 예외가 없다`() {
        val bad = fixtureSnapshot().tasks.first { it.taskId == "t-bad" }
        assertNull(bad.deadline)
        assertTrue(bad.hero)
        assertFalse(bad.next)

        val odd = listOf("12345", "{}", "[2026]", """["a","b","c","d","e"]""", "\"garbage\"", "[2026,2,30,10,0]", "\"2026-12-10\"")
        val tasks = odd.mapIndexed { i, d -> """{"taskId":"o$i","title":"이상한 $i","status":"TODO","category":"WORK","deadline":$d}""" }
        val json = """{"tasks":[${tasks.joinToString(",")}],"sections":{"today":[${tasks.joinToString(",")}]}}"""
        val snapshot = buildTodaySnapshot(planningFrom(JSONObject(json)), null, 9, 22, fixtureNow, 0L)
        assertEquals(odd.indices.map { "o$it" }, ids(snapshot))
        snapshot.tasks.forEach { assertNull(it.taskId, it.deadline) }
    }

    @Test
    fun `배열 마감 정규화`() {
        val lunch = planningFrom(JSONObject(fixture("planning.json"))).tasks.first { it.taskId == "t-lunch" }
        assertEquals("2026-12-10T12:30", lunch.deadline)
        assertEquals(WidgetDateTime(2026, 12, 10, 12, 30), fixtureSnapshot().tasks.first { it.taskId == "t-lunch" }.deadline)

        val withSeconds = """{"tasks":[{"taskId":"s","title":"초","status":"TODO","deadline":[2026,12,10,9,5,30,500]}]}"""
        assertEquals("2026-12-10T09:05", planningFrom(JSONObject(withSeconds)).tasks.single().deadline)
    }

    @Test
    fun `추천은 data_tasks 최신본을 따르고 suggestedId는 추천 원본 id다`() {
        val original = task("t-s", "2026-12-10T17:00", status = "IN_PROGRESS")
        val input = PlanningInput(emptyMap(), listOf(original.copy(status = "DONE")), original)
        val snapshot = buildTodaySnapshot(input, null, 9, 22, fixtureNow, 0L)
        assertEquals("t-s", snapshot.suggestedId)
        assertTrue(snapshot.tasks.single().done)
    }

    @Test
    fun `다음 일은 열린 일의 마감순 앞 5개만 next다`() {
        val upcoming = (1..6).map { task("u$it", "2026-12-11T${(10 + it).toString().padStart(2, '0')}:00") }
        val input = PlanningInput(
            mapOf("tomorrow" to upcoming.reversed() + task("done", "2026-12-11T08:00", status = "DONE")),
            emptyList(),
            null,
        )
        val snapshot = buildTodaySnapshot(input, null, 9, 22, fixtureNow, 0L)
        assertEquals(listOf("u1", "u2", "u3", "u4", "u5"), ids(snapshot))
        assertTrue(snapshot.tasks.all { it.next && !it.hero })
    }

    @Test
    fun `분류는 catKey, 모르면 other`() {
        val input = PlanningInput(
            mapOf("today" to listOf(task("a", null, category = "APPOINTMENT"), task("b", null, category = "UNKNOWN"), task("c", null, category = null))),
            emptyList(),
            null,
        )
        val snapshot = buildTodaySnapshot(input, null, 9, 22, fixtureNow, 0L)
        assertEquals(listOf("appointment", "other", "other"), snapshot.tasks.map { it.category })
    }

    @Test
    fun `toJson은 v 2이고 활동시간·updatedAt을 싣고 from으로 되읽힌다`() {
        val snapshot = buildTodaySnapshot(planningFrom(JSONObject(fixture("planning.json"))), "t-focus", 7, 23, fixtureNow, 1234L)
        val json = JSONObject(snapshot.toJson())
        assertEquals(2, json.getInt("v"))
        assertEquals(1234L, json.getLong("updatedAt"))
        assertEquals(7, json.getInt("startHour"))
        assertEquals(23, json.getInt("endHour"))
        assertEquals(snapshot, TodaySnapshot.from(snapshot.toJson()))
    }

    @Test
    fun `빈 planning은 할 일·추천 없는 스냅샷이다`() {
        val snapshot = buildTodaySnapshot(planningFrom(JSONObject("{}")), "t-focus", 9, 22, fixtureNow, 0L)
        assertEquals(TodaySnapshot(0L, true, 9, 22, null, emptyList()), snapshot)
    }

    @Test
    fun `markDoneJson은 그 일만 done으로 바꾼다`() {
        val golden = fixture("today_snapshot_v2.golden.json")
        val marked = requireNotNull(markDoneJson(golden, "t-slide"))
        val expected = JSONObject(golden)
        val tasks = expected.getJSONArray("tasks")
        (0 until tasks.length()).map { tasks.getJSONObject(it) }.first { it.getString("taskId") == "t-slide" }.put("done", true)
        assertEquals(structure(expected.toString()), structure(marked))
    }

    @Test
    fun `markDoneJson — 없는 id는 내용 그대로, 깨졌거나 없으면 null`() {
        val golden = fixture("today_snapshot_v2.golden.json")
        assertEquals(structure(golden), structure(requireNotNull(markDoneJson(golden, "t-none"))))
        assertNull(markDoneJson("{oops", "t-slide"))
        assertNull(markDoneJson(null, "t-slide"))
        assertNull(markDoneJson("""{"updatedAt":1,"loggedIn":true,"hero":null,"queue":[]}""", "t-slide"))
    }

    @Test
    fun `집중 할 일을 위젯에서 끝내면 히어로는 추천으로 넘어간다`() {
        val marked = requireNotNull(TodaySnapshot.from(markDoneJson(fixture("today_snapshot_v2.golden.json"), "t-focus")))
        val view = resolveToday(marked, "t-focus", fixtureNow)
        assertEquals(TodayState.Task, view.state)
        assertEquals("t-slide", view.hero?.taskId)
    }

    @Test
    fun `loggedOutJson은 v 2·loggedIn 거짓·tasks 빈 배열`() {
        val json = JSONObject(loggedOutJson(5_000L))
        assertEquals(2, json.getInt("v"))
        assertEquals(5_000L, json.getLong("updatedAt"))
        assertFalse(json.getBoolean("loggedIn"))
        assertEquals(0, json.getJSONArray("tasks").length())
        assertTrue(json.isNull("suggestedId"))
        assertEquals(TodaySnapshot(5_000L, false, 9, 22, null, emptyList()), TodaySnapshot.from(json.toString()))
    }
}
