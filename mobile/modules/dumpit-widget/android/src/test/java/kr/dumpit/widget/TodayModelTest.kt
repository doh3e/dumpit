package kr.dumpit.widget

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone

class TodayModelTest {
    private val now = WidgetDateTime(2026, 12, 9, 14, 0)

    private fun t(
        id: Int, deadline: String? = null, done: Boolean = false, title: String = "일$id",
        hero: Boolean = false, next: Boolean = false,
    ) = WidgetTask(id.toString(), title, parseDeadline(deadline), done, "other", hero, next)

    private fun snap(tasks: List<WidgetTask> = emptyList(), suggestedId: String? = null) =
        TodaySnapshot(0L, true, 9, 22, suggestedId, tasks)

    private fun ids(list: List<WidgetTask>) = list.map { it.taskId }

    @Test
    fun `제안 태스크는 task 상태와 HH-MM`() {
        val s = t(1, "2026-12-09T18:30", hero = true, next = true)
        val v = resolveToday(snap(listOf(s), suggestedId = "1"), null, now)
        assertEquals(TodayState.Task, v.state)
        assertEquals("18:30", v.dueText)
        assertFalse(v.overdue)
        assertEquals("1", v.hero?.taskId)
        assertEquals("1", v.hotId)
    }

    @Test
    fun `마감이 없으면 dueText null`() {
        assertNull(resolveToday(snap(listOf(t(1)), suggestedId = "1"), null, now).dueText)
    }

    @Test
    fun `마감 지남이면 overdue, 내일이면 내일 HH-MM`() {
        val past = resolveToday(snap(listOf(t(1, "2026-12-09T09:00")), suggestedId = "1"), null, now)
        assertTrue(past.overdue)
        assertEquals("09:00", past.dueText)
        val tomorrow = resolveToday(snap(listOf(t(2, "2026-12-10T09:00")), suggestedId = "2"), null, now)
        assertFalse(tomorrow.overdue)
        assertEquals("내일 09:00", tomorrow.dueText)
    }

    @Test
    fun `낙관 갱신으로 제안이 done이면 완주`() {
        val v = resolveToday(snap(listOf(t(1, "2026-12-09T18:00", done = true)), suggestedId = "1"), null, now)
        assertEquals(TodayState.Done, v.state)
        assertNull(v.hero)
        assertNull(v.hotId)
    }

    @Test
    fun `제안이 done이고 오늘 묶음이 없으면 empty`() {
        val v = resolveToday(snap(listOf(t(1, "2026-12-12T18:00", done = true)), suggestedId = "1"), null, now)
        assertEquals(TodayState.Empty, v.state)
    }

    @Test
    fun `오늘 모두 done이면 done이고 다음 줄은 내일 일`() {
        val done = t(1, "2026-12-09T10:00", done = true)
        val next = t(2, "2026-12-10T09:00", title = "내일 일", next = true)
        val v = resolveToday(snap(listOf(done, next)), null, now)
        assertEquals(TodayState.Done, v.state)
        assertEquals("다음은 내일 09:00 내일 일", v.nextText)
    }

    @Test
    fun `집중 태스크가 있으면 완주여도 task`() {
        val done = t(1, "2026-12-09T10:00", done = true)
        val focus = t(2, "2026-12-09T11:00")
        val v = resolveToday(snap(listOf(done, focus)), "2", now)
        assertEquals(TodayState.Task, v.state)
        assertEquals("2", v.hero?.taskId)

        val someday = t(3)
        val allDone = resolveToday(snap(listOf(done, someday)), "3", now)
        assertEquals(TodayState.Task, allDone.state)
        assertEquals("3", allDone.hotId)
    }

    @Test
    fun `끝난 집중 태스크는 무시`() {
        val done = t(1, "2026-12-09T10:00", done = true)
        assertEquals(TodayState.Done, resolveToday(snap(listOf(done)), "1", now).state)
    }

    @Test
    fun `집중이 제안보다 앞선다`() {
        val s = t(1, "2026-12-09T18:00")
        val f = t(2, "2026-12-09T20:00")
        assertEquals("2", resolveToday(snap(listOf(s, f), suggestedId = "1"), "2", now).hero?.taskId)
    }

    @Test
    fun `제안이 없으면 마감 지남·오늘 중 가장 이른 열린 일`() {
        val a = t(1, "2026-12-09T20:00", hero = true)
        val b = t(2, "2026-12-08T09:00", hero = true)
        val done = t(3, "2026-12-07T09:00", done = true, hero = true)
        val later = t(4, "2026-12-06T09:00", next = true)
        val v = resolveToday(snap(listOf(a, done, later, b)), null, now)
        assertEquals(TodayState.Task, v.state)
        assertTrue(v.overdue)
        assertEquals("2", v.hero?.taskId)
    }

    @Test
    fun `남은 일이 오늘·지남에 없으면 empty, 다음 줄은 내일 이후 일`() {
        val next = t(5, "2026-12-11T10:00", title = "모레 일", next = true)
        val v = resolveToday(snap(listOf(next)), null, now)
        assertEquals(TodayState.Empty, v.state)
        assertEquals("다음은 12/11(금) 10:00 모레 일", v.nextText)
    }

    @Test
    fun `task 상태의 다음 줄은 히어로를 뺀다`() {
        val a = t(1, "2026-12-09T15:00", hero = true, next = true)
        val b = t(2, "2026-12-09T16:00", title = "두번째", hero = true, next = true)
        val v = resolveToday(snap(listOf(a, b), suggestedId = "1"), null, now)
        assertEquals("다음은 오늘 16:00 두번째", v.nextText)
    }

    @Test
    fun `아무것도 없으면 empty와 남은 일 없음`() {
        val v = resolveToday(snap(), null, now)
        assertEquals(TodayState.Empty, v.state)
        assertNull(v.hero)
        assertNull(v.dueText)
        assertEquals("남은 할 일이 없어요", v.nextText)
        assertEquals(emptyList<WidgetTask>(), v.today)
    }

    @Test
    fun `스냅샷에 없는 집중 id는 무시한다`() {
        val golden = goldenSnapshot()
        val missing = resolveToday(golden, "t-missing", fixtureNow)
        assertEquals("t-slide", missing.hotId)
        assertEquals(resolveToday(golden, null, fixtureNow), missing)
    }

    @Test
    fun `자정을 넘겨 그리면 오늘 묶음이 바뀐다`() {
        val afterMidnight = WidgetDateTime(2026, 12, 11, 0, 5)
        val v = resolveToday(goldenSnapshot(), null, afterMidnight)
        assertEquals(listOf("t-tmr"), ids(v.today))
        assertEquals(listOf("t-tmr"), ids(todayRows(v, 2, afterMidnight)))
        assertEquals("12/10(목) 17:00", v.dueText)
        assertTrue(v.overdue)
    }

    @Test
    fun `줄은 히어로를 뺀 오늘 열린 일, 마감 지남 제외`() {
        val passed = t(1, "2026-12-09T10:00", hero = true)
        val hot = t(2, "2026-12-09T15:00", hero = true)
        val a = t(3, "2026-12-09T16:00", hero = true)
        val done = t(4, "2026-12-09T17:00", done = true)
        val b = t(5, "2026-12-09T18:00", hero = true)
        val c = t(6, "2026-12-09T20:00", hero = true)
        val atNow = t(7, "2026-12-09T14:00", hero = true)
        val tomorrow = t(8, "2026-12-10T09:00", next = true)
        val v = resolveToday(snap(listOf(c, b, done, a, hot, passed, tomorrow, atNow), suggestedId = "2"), null, now)
        assertEquals(listOf("1", "7", "2", "3", "4", "5", "6"), ids(v.today))
        assertEquals(listOf("7", "3"), ids(todayRows(v, 2, now)))
        assertEquals(listOf("7", "3", "5", "6"), ids(todayRows(v, 10, now)))
    }

    @Test
    fun `추천 id가 스냅샷에 없으면 추천 없음으로 보고 대신 규칙을 따른다`() {
        val cancelled = goldenSnapshot().copy(suggestedId = "t-cancel")
        val v = resolveToday(cancelled, null, fixtureNow)
        assertEquals(TodayState.Task, v.state)
        assertEquals("t-late", v.hotId)
        assertEquals("12/9(수) 18:00", v.dueText)
        assertTrue(v.overdue)
        assertEquals("다음은 오늘 17:00 발표 자료 만들기", v.nextText)
    }

    @Test
    fun `같은 마감은 목록 순서를 지킨다(JS sortByDeadline 안정 정렬)`() {
        val someday = t(9, hero = true)
        val first = t(5, "2026-12-09T18:00", title = "먼저", hero = true, next = true)
        val second = t(1, "2026-12-09T18:00", title = "나중", hero = true, next = true)
        val list = listOf(someday, first, second)

        val v = resolveToday(snap(list), null, now)
        assertEquals(listOf("5", "1"), ids(v.today))
        assertEquals("5", v.hotId)
        assertEquals("다음은 오늘 18:00 나중", v.nextText)

        val focused = resolveToday(snap(list), "9", now)
        assertEquals("다음은 오늘 18:00 먼저", focused.nextText)
        assertEquals(listOf("5", "1"), ids(todayRows(focused, 2, now)))
    }

    @Test
    fun `골든 스냅샷을 읽고 그린다`() {
        val golden = goldenSnapshot()
        val v = resolveToday(golden, null, fixtureNow)
        assertEquals(TodayState.Task, v.state)
        assertEquals("t-slide", v.hero?.taskId)
        assertEquals("17:00", v.dueText)
        assertFalse(v.overdue)
        assertEquals(listOf("t-meet", "t-lunch", "t-slide", "t-gym", "t-book"), ids(v.today))
        assertEquals(listOf("t-gym", "t-book"), ids(todayRows(v, 2, fixtureNow)))
        assertEquals("다음은 12/9(수) 18:00 어제 보고서", v.nextText)
        assertEquals("t-slide", v.hotId)

        val focused = resolveToday(golden, "t-focus", fixtureNow)
        assertEquals("t-focus", focused.hero?.taskId)
        assertNull(focused.dueText)
        assertEquals("t-focus", focused.hotId)
    }

    @Test
    fun `골든 스냅샷의 필드를 그대로 읽는다`() {
        val golden = goldenSnapshot()
        assertEquals(TodaySnapshot(0L, true, 9, 22, "t-slide", golden.tasks), golden)
        assertEquals(9, golden.tasks.size)
        assertEquals(
            WidgetTask("t-lunch", "점심 약속 장소 예약", WidgetDateTime(2026, 12, 10, 12, 30), true, "appointment", false, false),
            golden.tasks.first { it.taskId == "t-lunch" },
        )
        assertNull(golden.tasks.first { it.taskId == "t-bad" }.deadline)
        assertTrue(golden.isStale(25 * 60_000L + 1))
        assertFalse(golden.isStale(25 * 60_000L))
    }

    @Test
    fun `자정을 넘기면 25분이 안 지났어도 오래된 스냅샷이다`() {
        val seoul = TimeZone.getTimeZone("Asia/Seoul")
        val utc = TimeZone.getTimeZone("UTC")
        val at2350 = 1_796_914_200_000L
        assertEquals(WidgetDateTime(2026, 12, 10, 23, 50), wallClock(at2350, seoul))
        val built = goldenSnapshot().copy(updatedAt = at2350)

        assertFalse(built.isStale(at2350 + 9 * 60_000L, seoul))
        assertTrue(built.isStale(at2350 + 15 * 60_000L, seoul))
        // 같은 순간도 시간대가 날짜를 넘지 않으면 25분 규칙만 본다
        assertFalse(built.isStale(at2350 + 15 * 60_000L, utc))
        assertTrue(built.isStale(at2350 + 25 * 60_000L + 1, utc))
    }

    @Test
    fun `v1 JSON·깨진 JSON → from null`() {
        val v1 = """{"updatedAt":1,"loggedIn":true,"allDone":false,"todayDone":0,"todayTotal":0,"hero":null,"queue":[]}"""
        assertNull(TodaySnapshot.from(v1))
        assertNull(TodaySnapshot.from("""{"v":3,"tasks":[]}"""))
        assertNull(TodaySnapshot.from("{oops"))
        assertNull(TodaySnapshot.from(null))
    }

    @Test
    fun `앱 heroModel로 만든 기대값 픽스처와 같다`() {
        val cases = JSONObject(fixture("today_model.expected.json")).getJSONArray("today")
        assertEquals(12, cases.length())
        val golden = goldenSnapshot()
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val now = requireNotNull(parseDeadline(c.getString("now")))
            val snapshot = if (c.getBoolean("suggested")) golden else golden.copy(suggestedId = null)
            val v = resolveToday(snapshot, c.stringOrNull("focusTaskId"), now)
            val where = c.toString()
            assertEquals(where, c.getString("state"), v.state.name.lowercase())
            assertEquals(where, c.stringOrNull("heroId"), v.hero?.taskId)
            assertEquals(where, c.stringOrNull("dueText"), v.dueText)
            assertEquals(where, c.getBoolean("overdue"), v.overdue)
            assertEquals(where, c.getString("nextText"), v.nextText)
            val todayIds = c.getJSONArray("todayIds")
            assertEquals(where, (0 until todayIds.length()).map(todayIds::getString), ids(v.today))
        }
    }

    private val fixtureNow = WidgetDateTime(2026, 12, 10, 14, 20)

    private fun JSONObject.stringOrNull(key: String): String? = if (isNull(key)) null else getString(key)

    private fun fixture(name: String): String =
        requireNotNull(javaClass.classLoader?.getResource("widget-fixtures/$name")).readText()

    private fun goldenSnapshot(): TodaySnapshot = requireNotNull(TodaySnapshot.from(fixture("today_snapshot_v2.golden.json")))
}
