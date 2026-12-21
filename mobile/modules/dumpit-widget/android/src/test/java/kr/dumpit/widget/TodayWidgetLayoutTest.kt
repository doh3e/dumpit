package kr.dumpit.widget

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TodayWidgetLayoutTest {
    private val now = WidgetDateTime(2026, 12, 9, 14, 0)

    private fun size(width: Int, height: Int) = DpSize(width.dp, height.dp)

    private fun t(id: Int, deadline: String?, done: Boolean = false, title: String = "일$id", hero: Boolean = false, next: Boolean = false) =
        WidgetTask(id.toString(), title, parseDeadline(deadline), done, "work", hero, next)

    private fun snap(tasks: List<WidgetTask>, suggestedId: String? = null, loggedIn: Boolean = true) =
        TodaySnapshot(0L, loggedIn, 9, 22, suggestedId, tasks)

    private fun view(tasks: List<WidgetTask>, suggestedId: String? = null) = resolveToday(snap(tasks, suggestedId), null, now)

    @Test
    fun `todayLayoutFor는 높이로 줄 수를 정한다`() {
        assertEquals(TodayLayout.Regular(0), todayLayoutFor(size(250, 170)))
        assertEquals(TodayLayout.Regular(1), todayLayoutFor(size(250, 252)))
        assertEquals(TodayLayout.Regular(2), todayLayoutFor(size(250, 253)))
        assertEquals(TodayLayout.Regular(2), todayLayoutFor(size(250, 260)))
        assertEquals(TodayLayout.Regular(3), todayLayoutFor(size(250, 300)))
    }

    @Test
    fun `todayLayoutFor는 시안 최소 미만에서만 Short로 줄이고 더 작으면 크기 안내다`() {
        assertEquals(TodayLayout.Short, todayLayoutFor(size(338, 143)))
        assertEquals(TodayLayout.Short, todayLayoutFor(size(200, 135)))
        assertEquals(TodayLayout.ResizeRequired, todayLayoutFor(size(199, 200)))
        assertEquals(TodayLayout.ResizeRequired, todayLayoutFor(size(250, 134)))
    }

    @Test
    fun `삼성 4×2 보고 크기는 Short`() {
        assertEquals(TodayLayout.Short, todayLayoutFor(effectiveWidgetSize(size(423, 179), 0.8f)))
    }

    @Test
    fun `완주 다음 줄은 커진 히어로 아래 궤도선이 온전히 남는 높이부터 보인다`() {
        // xxhdpi 100%: 지금 할 일 14 + 완주 18.67×2 + 다음 줄 12×1.45 = 17.4 + 사이 2×3 = 74.73, 틀·여백 20 → 94.73
        val hero = heroDoneNextHeightDp(226f, 3f, pomoLineDp(12f))
        assertEquals(20f + 14f + 14f * 4 / 3 * 2 + 17.4f + 6f, hero, 0.001f)
        // 문턱 16 + 94.73 + 66 = 176.73 — 정수 dp 높이에서는 177부터 보인다
        assertFalse(showDoneNextLine(size(250, 170), hero))
        assertFalse(showDoneNextLine(size(250, 176), hero))
        assertTrue(showDoneNextLine(size(250, 177), hero))
        assertTrue(showDoneNextLine(size(250, 260), hero))
    }

    @Test
    fun `완주 그림은 85 히어로 내용 높이 65 안에 드는 가장 큰 정수배다`() {
        listOf(2.0f, 2.25f, 2.625f, 2.75f, 3.0f, 3.5f).forEach { d ->
            val size = finishImageSizeDp(d)
            assertTrue("d=$d $size", size <= 65f + 0.001f)
            val px = size * d
            assertEquals("d=$d 물리 px 정수", Math.round(px).toFloat(), px, 0.001f)
            val k = Math.round(px) / 32
            assertEquals("d=$d 32 격자 정수배", 0, Math.round(px) % 32)
            // 한 배 더 키우면 넘치거나, 이미 기본 정수배다
            assertTrue("d=$d 가장 큰 배수 k=$k", 32f * (k + 1) / d > 65f || k == crispScale(64f, 32, d))
        }
        // 2.25·2.75는 기본 정수배(5·6, 71.1·69.8)에서 한 배 줄고, 나머지는 기본 그대로다
        assertEquals(32f * 4 / 2.25f, finishImageSizeDp(2.25f), 0.001f)
        assertEquals(32f * 5 / 2.75f, finishImageSizeDp(2.75f), 0.001f)
        assertEquals(64f, finishImageSizeDp(3f), 0.001f)
        assertEquals(32f * 5 / 2.625f, finishImageSizeDp(2.625f), 0.001f)
    }

    @Test
    fun `완주 다음 줄 히어로는 글자 열과 완주 그림 중 높은 쪽이고 좁으면 줄어든 문구로 잰다`() {
        // 2.75: 문구 정수배 3(15.27) — 완주 그림은 65 안으로 줄어(58.18) 글자 열 69.22가 높이를 정한다
        assertEquals(20f + 14f * 3 / 2.75f * 3 + 17.4f + 6f, heroDoneNextHeightDp(226f, 2.75f, 17.4f), 0.001f)
        // 폭 200(안쪽 176): 글자 폭 76이라 완주 문구가 정수배 3(14)으로 준다
        assertEquals(20f + 14f * 3 + 17.4f + 6f, heroDoneNextHeightDp(176f, 3f, 17.4f), 0.001f)
        // 글자를 키우면 히어로와 문턱이 함께 커진다
        val big = heroDoneNextHeightDp(226f, 3f, pomoLineDp(12f * 1.3f))
        assertTrue(big > heroDoneNextHeightDp(226f, 3f, pomoLineDp(12f)))
        assertFalse(showDoneNextLine(size(250, 177), big))
        assertTrue(big >= TODAY_HERO_H.value)
    }

    @Test
    fun `시안 높이 합`() {
        assertTrue(TODAY_PAD_V * 2 + TODAY_HERO_H + ORBIT_H <= 170.dp)
        assertTrue(TODAY_PAD_V * 2 + TODAY_HERO_H + ORBIT_H + ROWS_GAP + ROW_H * 2 <= 260.dp)
        assertTrue(TODAY_PAD_V_SHORT * 2 + TODAY_HERO_H + ORBIT_H_COMPACT <= 143.dp)
    }

    @Test
    fun `Short 새로고침 칸은 남는 높이를 다 써서 삼성 4×2에서도 48 이상이다`() {
        val samsung = effectiveWidgetSize(size(423, 179), 0.8f)
        assertEquals(TodayLayout.Short, todayLayoutFor(samsung))
        assertTrue(ORBIT_H_COMPACT < WIDGET_TOUCH_SIZE)
        assertTrue(samsung.height - TODAY_PAD_V_SHORT * 2 - TODAY_HERO_H >= WIDGET_TOUCH_SIZE)
    }

    @Test
    fun `큰 체크 열은 어느 밀도에서도 시안 65를 넘지 않는다`() {
        listOf(1f, 1.5f, 2f, 2.25f, 2.5f, 2.625f, 2.75f, 3f, 3.5f, 4f).forEach { d ->
            assertTrue("d=$d ${bigCheckColumnHeightDp(d)}", bigCheckColumnHeightDp(d) <= 65f + 0.001f)
        }
        assertEquals(6f, bigCheckLabelGapDp(3f), 0.001f)
        assertEquals(5f, bigCheckLabelGapDp(2.625f), 0.001f)
        assertEquals(6f - (14f * 2 / 1.5f - 15f), bigCheckLabelGapDp(1.5f), 0.001f)
        assertEquals(65f, bigCheckColumnHeightDp(1.5f), 0.001f)
    }

    @Test
    fun `첫 그림은 상태에 오늘 키가 없을 때만 세션 시작 때 읽은 스냅샷을 쓴다`() {
        val stored = snap(listOf(t(1, "2026-12-09T17:00"))).toJson()
        val current = snap(listOf(t(2, "2026-12-09T18:00"))).toJson()
        assertEquals("1", todaySnapshotForRender(null, stored)?.tasks?.single()?.taskId)
        assertEquals("2", todaySnapshotForRender(current, stored)?.tasks?.single()?.taskId)
        assertEquals(false, todaySnapshotForRender(loggedOutJson(0L), stored)?.loggedIn)
        assertNull(todaySnapshotForRender(null, null))
    }

    @Test
    fun `줄 읽기 이름은 그리는 시각 글자와 같은 형식의 마감을 넣는다`() {
        assertEquals("헬스장 가기, 09:05 마감, 열기", rowOpenDescription(t(1, "2026-12-09T09:05", title = "헬스장 가기")))
        assertEquals("헬스장 가기 열기", rowOpenDescription(t(1, null, title = "헬스장 가기")))
    }

    @Test
    fun `궤도선 높이 상수는 궤도선 비트맵 높이와 같다`() {
        fun height(compact: Boolean) = layoutOrbit(emptyList(), null, now, 9, 22, 226f, 1f, compact).heightPx
        assertEquals(ORBIT_H.value.toInt(), height(compact = false))
        assertEquals(ORBIT_H_COMPACT.value.toInt(), height(compact = true))
    }

    @Test
    fun `줄 체크 칸은 계획이 정한 48×40이다`() {
        assertEquals(48.dp, WIDGET_TOUCH_SIZE)
        assertEquals(40.dp, ROW_H)
    }

    @Test
    fun `스냅샷이 없거나 로그아웃이면 로그인 안내다`() {
        val v = view(listOf(t(1, "2026-12-09T17:00", hero = true)))
        assertEquals(TodayPresentation.Login, todayPresentation(null, null))
        assertEquals(TodayPresentation.Login, todayPresentation(snap(emptyList(), loggedIn = false), v))
        assertEquals(TodayPresentation.Ready(v), todayPresentation(snap(emptyList()), v))
    }

    @Test
    fun `히어로 마감 줄은 할 일 상태에서만 마감과 지남을 붙인다`() {
        assertEquals("17:00 마감", heroDueLine(view(listOf(t(1, "2026-12-09T17:00", hero = true)))))
        assertEquals("09:00 마감 지남", heroDueLine(view(listOf(t(1, "2026-12-09T09:00", hero = true)))))
        assertEquals("12/8(화) 18:00 마감 지남", heroDueLine(view(listOf(t(1, "2026-12-08T18:00", hero = true)))))
        assertNull(heroDueLine(view(listOf(t(1, null, hero = true)), suggestedId = "1")))
        // 오늘 묶음을 다 끝내도 남은 지난 일이 히어로 후보로 남는다 — 완주 화면에는 마감 줄이 없다
        val done = view(listOf(t(1, "2026-12-09T10:00", done = true), t(2, "2026-12-08T18:00", hero = true)))
        assertEquals(TodayState.Done, done.state)
        assertNull(heroDueLine(done))
    }

    @Test
    fun `히어로 마감 줄 글자는 모두 둥근모 낱자가 있다`() {
        listOf("2026-12-09T17:00", "2026-12-08T18:00", "2026-12-10T09:30", "2026-12-12T23:59").forEach { deadline ->
            val line = checkNotNull(heroDueLine(view(listOf(t(1, deadline, hero = true)))))
            assertTrue(line, line.all { it in WidgetAssets.DGM_ADVANCE })
        }
    }

    @Test
    fun `다음 줄은 빈 날은 늘, 완주한 날은 높이가 될 때만 보인다`() {
        val task = view(listOf(t(1, "2026-12-09T17:00", hero = true), t(2, "2026-12-10T10:00", next = true)))
        assertNull(heroNextLine(task, showDoneNext = true))
        val done = view(listOf(t(1, "2026-12-09T10:00", done = true), t(2, "2026-12-10T10:00", title = "팀 회의", next = true)))
        assertNull(heroNextLine(done, showDoneNext = false))
        assertEquals("다음은 내일 10:00 팀 회의", heroNextLine(done, showDoneNext = true))
        assertEquals("남은 할 일이 없어요", heroNextLine(view(emptyList()), showDoneNext = false))
        assertNull(heroNextLine(null, showDoneNext = true))
    }

    @Test
    fun `히어로 읽기 이름은 지금 할 일, 제목이나 고정 문구, 마감 줄, 다음 줄이다`() {
        val task = view(listOf(t(1, "2026-12-09T17:00", title = "발표 자료 만들기", hero = true)))
        assertEquals("지금 할 일, 발표 자료 만들기, 17:00 마감", heroDescription(task, null))
        val done = view(listOf(t(1, "2026-12-09T10:00", done = true)))
        assertEquals("지금 할 일, 오늘 할 일을 완주했어요", heroDescription(done, null))
        assertEquals("지금 할 일, 지금 할 일이 없어요, 남은 할 일이 없어요", heroDescription(view(emptyList()), "남은 할 일이 없어요"))
        assertEquals("지금 할 일, 로그인이 필요해요", heroDescription(null, null))
    }

    @Test
    fun `행성은 32칸 정지 그림이고 모르는 이름은 기본 행성이다`() {
        assertEquals("w_planet_moon", orbitPlanetRes("moon"))
        assertEquals("w_planet_default", orbitPlanetRes("default"))
        assertEquals("w_planet_default", orbitPlanetRes("pluto"))
    }

    @Test
    fun `큰 체크 열은 48 이상이고 완료하기 글자가 더 넓으면 글자 폭이다`() {
        assertEquals(48f, bigCheckWidthDp(3f), 0.001f)
        assertEquals(48f, bigCheckWidthDp(2f), 0.001f)
        assertEquals(48f * 3 / 2.625f, bigCheckWidthDp(2.625f), 0.001f)
    }

    @Test
    fun `히어로 글자 열 폭은 틀·안쪽 여백·오른쪽 열을 뺀다`() {
        assertEquals(226f - 4 - 12 - 10 - 10 - 48, heroTextMaxWidthDp(226f, 48f), 0.001f)
        assertEquals(226f - 4 - 12 - 10, heroTextMaxWidthDp(226f, 0f), 0.001f)
    }
}
