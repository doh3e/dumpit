package kr.dumpit.widget

import androidx.compose.ui.graphics.toArgb
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.roundToInt

class WidgetOrbitTest {
    private val day = WidgetDateTime(2026, 12, 11, 0, 0)
    private fun at(h: Int, m: Int) = day.copy(hour = h, minute = m)
    private fun task(id: String, h: Int, m: Int, done: Boolean = false) =
        WidgetTask(id, id, at(h, m), done, "work", hero = false, next = false)

    private val mock = listOf(
        task("a", 10, 0, done = true),
        task("b", 12, 30, done = true),
        task("c", 17, 0),
        task("d", 19, 0),
        task("e", 21, 0),
    )

    private val dense = listOf(
        task("t1", 9, 0), task("t2", 10, 20), task("t3", 11, 0), task("t4", 11, 40), task("t5", 12, 30),
        task("t6", 13, 10), task("t7", 14, 0), task("t8", 15, 30), task("t9", 16, 10), task("t10", 17, 0),
        task("t11", 18, 20), task("t12", 19, 0), task("t13", 20, 30), task("t14", 21, 20), task("t15", 22, 0),
    )

    private fun layout(
        tasks: List<WidgetTask>,
        now: WidgetDateTime = at(14, 20),
        innerWidthDp: Float = 226f,
        density: Float = 2.625f,
        compact: Boolean = false,
        hotId: String? = "c",
        startHour: Int = 9,
        endHour: Int = 22,
    ) = layoutOrbit(tasks, hotId, now, startHour, endHour, innerWidthDp, density, compact)

    private fun timeWidth(l: OrbitLayout, dot: OrbitDot) = dgmWidthPx(dot.time) * l.k

    private fun fixture(name: String): String =
        requireNotNull(javaClass.classLoader?.getResource("widget-fixtures/$name")).readText()

    @Test
    fun `activeHours는 0 이상 시작 미만 끝 24 이하가 아니면 9시·22시`() {
        assertEquals(9 to 22, activeHours(22, 2))
        assertEquals(8 to 20, activeHours(8, 20))
        assertEquals(9 to 22, activeHours(null, null))
        assertEquals(0 to 24, activeHours(0, 24))
        assertEquals(9 to 22, activeHours(9, 9))
        assertEquals(9 to 22, activeHours(0, 25))
        assertEquals(9 to 22, activeHours(-1, 10))
        assertEquals(9 to 22, activeHours(8, null))
    }

    @Test
    fun `orbitPos는 활동시간 안 위치를 0~100 사이 소수 한 자리로 반올림한다`() {
        assertEquals(41.0f, orbitPos(at(14, 20), 9, 22), 0.0001f)
        assertEquals(0f, orbitPos(at(8, 0), 9, 22), 0.0001f)
        assertEquals(100f, orbitPos(at(23, 0), 9, 22), 0.0001f)
        assertEquals(7.7f, orbitPos(at(10, 0), 9, 22), 0.0001f)
        assertEquals(47.7f, orbitPos(at(15, 12), 9, 22), 0.0001f)
        assertEquals(orbitPos(at(15, 12), 9, 22), orbitPos(at(15, 12), 22, 2), 0.0001f)
    }

    @Test
    fun `orbitLabelGapPct는 좁은 폭에서만 7퍼센트를 넘긴다`() {
        assertEquals((27.5f + 4f) / 222f * 100f, orbitLabelGapPct(222f), 0.0001f)
        assertEquals(7f, orbitLabelGapPct(1000f), 0.0001f)
        assertEquals(7f, orbitLabelGapPct(0f), 0.0001f)
    }

    @Test
    fun `시안 다섯 점`() {
        val l = layout(mock)
        assertEquals(
            listOf(OrbitDotKind.Done, OrbitDotKind.Done, OrbitDotKind.Hot, OrbitDotKind.Open, OrbitDotKind.Open),
            l.dots.map { it.kind },
        )
        assertEquals(listOf("10:00", "12:30", "17:00", "19:00", "21:00"), l.dots.map { it.time })
        assertTrue(l.dots.none { it.labelHidden })
        assertFalse(l.startLabelHidden)
        assertFalse(l.endLabelHidden)

        val railWidth = l.railRight - l.railLeft
        assertEquals(l.railLeft + (0.41 * railWidth).roundToInt(), l.goneRight)
        listOf(7.7, 26.9, 61.5, 76.9, 92.3).zip(l.dots).forEach { (pct, dot) ->
            assertEquals(dot.time, l.railLeft + (pct / 100 * railWidth).roundToInt(), dot.x)
        }

        assertEquals((226 * 2.625f).toInt(), l.widthPx)
        assertEquals((66 * 2.625f).toInt(), l.heightPx)
        assertEquals((2 * 2.625f).roundToInt(), l.railLeft)
        assertEquals(l.widthPx - l.railLeft, l.railRight)
        assertEquals((45 * 2.625f).roundToInt(), l.railY)
        assertEquals(crispScale(11f, 16, 2.625f), l.k)
        assertEquals(32 * crispScale(32f, 32, 2.625f), l.planetSizePx)
        assertEquals((12 * 2.625f).roundToInt(), l.planetTop)
        assertEquals(l.goneRight - l.planetSizePx / 2, l.planetLeft)
        assertEquals(l.goneRight, l.nowLabelX)
    }

    @Test
    fun `앱 orbit_ts로 만든 시안 다섯 점 픽스처와 같다`() {
        val o = JSONObject(fixture("today_model.expected.json")).getJSONObject("orbit")
        val now = requireNotNull(parseDeadline(o.getString("now")))
        val start = o.getInt("startHour")
        val end = o.getInt("endHour")
        // 앱 줄 폭 = 위젯 판 안쪽 − 줄 좌우 들임 2×2
        val railWidthDp = o.getDouble("widthDp").toFloat()
        val view = resolveToday(requireNotNull(TodaySnapshot.from(fixture("today_snapshot_v2.golden.json"))), null, now)
        val l = layout(view.today, now = now, innerWidthDp = railWidthDp + 4f, hotId = view.hotId, startHour = start, endHour = end)

        assertEquals(o.getDouble("labelGap"), orbitLabelGapPct(railWidthDp).toDouble(), 1e-4)
        assertEquals(o.getDouble("nowPos"), orbitPos(now, start, end).toDouble(), 1e-4)
        val dots = o.getJSONArray("dots")
        assertEquals(dots.length(), l.dots.size)
        for (i in 0 until dots.length()) {
            val d = dots.getJSONObject(i)
            val task = view.today.first { it.taskId == d.getString("id") }
            assertEquals(d.toString(), d.getDouble("pos"), orbitPos(requireNotNull(task.deadline), start, end).toDouble(), 1e-4)
            assertEquals(d.toString(), d.getString("time"), l.dots[i].time)
            assertEquals(d.toString(), d.getBoolean("done"), l.dots[i].kind == OrbitDotKind.Done)
            assertEquals(d.toString(), d.getBoolean("labelHidden"), l.dots[i].labelHidden)
        }
    }

    @Test
    fun `가까운 시각은 뒤 글자를 숨긴다`() {
        val l = layout(listOf(task("a", 10, 0), task("b", 10, 20)))
        assertEquals(listOf(false, true), l.dots.map { it.labelHidden })
    }

    @Test
    fun `같은 시각은 넣은 순서를 지키고 둘째 글자를 숨긴다`() {
        val l = layout(listOf(task("b", 18, 0), task("a", 18, 0)), hotId = null)
        assertEquals(listOf(false, true), l.dots.map { it.labelHidden })
        assertEquals(2, l.dots.size)
    }

    @Test
    fun `앱 간격보다 넓게 그리는 밀도에서는 줄 가운데서도 겹치는 뒤 글자를 숨긴다`() {
        val d = 2.25f
        assertEquals(2, crispScale(11f, 16, d))
        assertTrue(dgmWidthPx("00:00") * 2 / d > 27.5f + 4f)
        val l = layout(mock, density = d)
        assertEquals(listOf("10:00", "12:30", "17:00", "19:00", "21:00"), l.dots.map { it.time })
        assertEquals(listOf(false, false, false, true, false), l.dots.map { it.labelHidden })
        assertTrue(orbitPos(at(19, 0), 9, 22) - orbitPos(at(17, 0), 9, 22) >= orbitLabelGapPct(226f - 4f))
    }

    @Test
    fun `줄 끝 글자는 활동시간에서 만들고 맞지 않는 시간은 9시·22시로 대신한다`() {
        val normal = layout(mock)
        assertEquals("9시" to "22시", normal.startLabel to normal.endLabel)
        val custom = layout(mock, startHour = 8, endHour = 20)
        assertEquals("8시" to "20시", custom.startLabel to custom.endLabel)
        val overnight = layout(mock, startHour = 22, endHour = 2)
        assertEquals("9시" to "22시", overnight.startLabel to overnight.endLabel)
    }

    @Test
    fun `줄 끝 안으로 밀린 글자와 겹치면 앱 간격을 넘어도 뒤 글자를 숨긴다`() {
        val gap = orbitLabelGapPct(226f - 4f)
        assertTrue(orbitPos(at(11, 0), 9, 22) - orbitPos(at(9, 0), 9, 22) >= gap)
        val l = layout(listOf(task("a", 9, 0), task("b", 11, 0)), hotId = null)
        assertEquals(listOf(false, true), l.dots.map { it.labelHidden })
    }

    @Test
    fun `행성이 끝 글자를 덮으면 그 글자만 숨긴다`() {
        val late = layout(mock, now = at(21, 50))
        assertTrue(late.endLabelHidden)
        assertFalse(late.startLabelHidden)

        val early = layout(mock, now = at(8, 30))
        assertTrue(early.startLabelHidden)
        assertFalse(early.endLabelHidden)
    }

    @Test
    fun `활동시간 밖에서도 행성과 지금은 비트맵 안에 있다`() {
        val nowWidth = WidgetAssets.PHRASES.getValue("w_p_orbit_now").first * crispScale(12f, 12, 2.625f)
        for (now in listOf(at(7, 0), at(23, 30))) {
            val l = layout(mock, now = now)
            assertTrue("$now", l.planetLeft >= 0)
            assertTrue("$now", l.planetLeft + l.planetSizePx <= l.widthPx)
            val center = checkNotNull(l.nowLabelX)
            assertTrue("$now", center - nowWidth / 2.0 >= 0)
            assertTrue("$now", center + nowWidth / 2.0 <= l.widthPx)
        }
    }

    @Test
    fun `글자는 비트맵 밖으로 나가지 않는다`() {
        val first = layout(listOf(task("a", 9, 0)), hotId = null)
        val dot = first.dots.single()
        assertEquals(first.railLeft, dot.x)
        assertTrue(dot.labelX - timeWidth(first, dot) / 2.0 >= 0)

        val last = layout(listOf(task("z", 22, 0)), hotId = null)
        val end = last.dots.single()
        assertEquals(last.railRight, end.x)
        assertTrue(end.labelX + timeWidth(last, end) / 2.0 <= last.widthPx)
    }

    @Test
    fun `글자 겹침 없음`() {
        for (density in listOf(2.0f, 2.25f, 2.5f, 2.625f, 2.75f, 3.0f, 3.5f)) {
            for (inner in listOf(226f, 314.4f, 150f)) {
                for (tasks in listOf(mock, dense)) {
                    val l = layout(tasks, innerWidthDp = inner, density = density)
                    val shown = l.dots.filter { !it.labelHidden }.sortedBy { it.labelX }
                    val where = "d=$density inner=$inner n=${tasks.size}"
                    assertTrue(where, shown.isNotEmpty())
                    shown.forEach { dot ->
                        val half = timeWidth(l, dot) / 2.0
                        assertTrue(where, dot.labelX - half >= 0)
                        assertTrue(where, dot.labelX + half <= l.widthPx)
                    }
                    shown.zipWithNext().forEach { (a, b) ->
                        assertTrue("$where ${a.time}·${b.time}", a.labelX + timeWidth(l, a) / 2.0 <= b.labelX - timeWidth(l, b) / 2.0)
                    }
                    assertTrue(where, l.timeLabelTop + WidgetAssets.DGM_CELL_H * l.k <= l.heightPx)
                }
            }
        }
    }

    @Test
    fun `compact는 높이 42이고 지금·시각이 없다`() {
        val l = layout(mock, compact = true)
        assertEquals((42 * 2.625f).toInt(), l.heightPx)
        assertNull(l.nowLabelX)
        assertEquals(5, l.dots.size)
        assertTrue(l.dots.all { it.labelHidden })
        assertEquals((33 * 2.625f).roundToInt(), l.railY)
        assertEquals((28 * 2.625f).roundToInt(), l.dotTop)
        assertEquals(0, l.planetTop)
        for (density in listOf(2.0f, 2.625f, 2.75f, 3.0f, 3.5f)) {
            val c = layout(mock, density = density, compact = true)
            assertTrue("d=$density", c.planetTop + c.planetSizePx <= c.heightPx)
            assertTrue("d=$density", c.dotTop + c.dotSizePx <= c.heightPx)
        }
    }

    @Test
    fun `마감이 없거나 오늘이 아니면 점이 없고 활동시간 밖 마감은 양 끝에 붙는다`() {
        val l = layout(
            listOf(
                WidgetTask("none", "none", null, false, "work", hero = false, next = false),
                WidgetTask("tomorrow", "tomorrow", day.copy(day = 12, hour = 10), false, "work", hero = false, next = false),
                task("early", 7, 0),
                task("late", 23, 30),
            ),
            hotId = null,
        )
        assertEquals(listOf("07:00", "23:30"), l.dots.map { it.time })
        assertEquals(listOf(l.railLeft, l.railRight), l.dots.map { it.x })
    }

    @Test
    fun `끝낸 히어로는 끝냄 점이다`() {
        val l = layout(listOf(task("c", 17, 0, done = true)), hotId = "c")
        assertEquals(OrbitDotKind.Done, l.dots.single().kind)
    }

    @Test
    fun `OrbitColors는 팔레트에서 시안 역할대로 고른다`() {
        val p = WidgetTheme.resolve(dark = true, bgSkin = null, pomoSkin = null).palette
        assertEquals(
            OrbitColors(
                rail = p.sub.toArgb(), gone = p.accentFill.toArgb(), card = p.card.toArgb(), pxLine = p.pxLine.toArgb(),
                doneFill = p.accentFill.toArgb(), hotFill = p.warn.toArgb(), hotLine = p.warnText.toArgb(),
                label = p.sub.toArgb(), hotLabel = p.warnText.toArgb(), nowLabel = p.accentText.toArgb(),
            ),
            OrbitColors.from(p),
        )
    }
}
