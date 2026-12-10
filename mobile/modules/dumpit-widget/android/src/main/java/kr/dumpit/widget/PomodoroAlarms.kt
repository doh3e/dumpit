package kr.dumpit.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build

// 다음 1분 틱보다 가까운 페이즈 경계는 깨운다(FOCUS→휴식 전환·종료 처리가 늦어지면 안 된다).
// 그 밖의 1분 틱은 깨우지 않는다 — 화면이 꺼지면 미뤄졌다가 켜질 때 한 번 와서 현재 상태로 다시 그린다.
internal data class WidgetTick(val atMs: Long, val wakeup: Boolean)

/**
 * 일시정지·완료·페이즈 없음이면 null. 1분 틱은 현재 페이즈 시작에 맞춘다.
 * minuteTicks는 뽀모도로 위젯이 홈에 있을 때만 참이다 — 오늘 위젯만 있으면 분마다 바뀌는 것이 없어 페이즈 경계(집중 ↔ 히어로 전환)만 깨운다.
 */
internal fun nextWidgetTick(snapshot: PomodoroSnapshot?, nowMs: Long, minuteTicks: Boolean): WidgetTick? {
    if (snapshot == null || snapshot.pausedAt != null || snapshot.effectivelyDone(nowMs)) return null
    val boundary = snapshot.phases.map { it.endsAt }.filter { it > nowMs }.minOrNull() ?: return null
    val phase = snapshot.currentPhase(nowMs) ?: return null
    if (!minuteTicks) return WidgetTick(boundary, true)
    val minute = phase.startsAt + ((nowMs - phase.startsAt) / 60_000L + 1) * 60_000L
    return if (minute < boundary) WidgetTick(minute, false) else WidgetTick(boundary, true)
}

object PomodoroAlarms {
    private const val REQUEST_CODE = 43_00

    /** 다음 1분 틱 또는 페이즈 경계에 1발 예약 — 울리면 재렌더 후 다시 예약(릴레이) */
    fun reschedule(context: Context) {
        val am = context.getSystemService(AlarmManager::class.java) ?: return
        val pi = PendingIntent.getBroadcast(
            context, REQUEST_CODE, Intent(context, WidgetTickReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        // 위젯이 홈에 하나도 없으면 정확 알람 릴레이를 돌릴 이유가 없다 —
        // 앱만 쓰는(위젯 미설치) 유저까지 페이즈 경계마다 RTC_WAKEUP 기상을 강제하지 않는다.
        // 단, 히어로 위젯(TodayTasksWidget)도 pushPomodoroState로 "집중 타임"을 표시하는
        // 페이즈 틱 소비자가 됐다 — 뽀모도로 전용 위젯이 없어도 히어로만 있으면
        // 릴레이를 유지해야 FOCUS→휴식/종료 전환이 최대 30분 지연되지 않는다.
        val awm = AppWidgetManager.getInstance(context)
        val widgetIds = awm.getAppWidgetIds(ComponentName(context, PomodoroWidgetReceiver::class.java))
        val heroIds = awm.getAppWidgetIds(ComponentName(context, TodayTasksWidgetReceiver::class.java))
        if (widgetIds.isEmpty() && heroIds.isEmpty()) { am.cancel(pi); return }

        am.cancel(pi)

        val snap = PomodoroSnapshot.from(WidgetStore.read(context, WidgetStore.KEY_POMODORO)) ?: return
        val now = System.currentTimeMillis()
        val tick = nextWidgetTick(snap, now, minuteTicks = widgetIds.isNotEmpty()) ?: return
        val exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
        when {
            tick.wakeup && exact -> am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, tick.atMs, pi)
            tick.wakeup -> am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, tick.atMs, pi)
            exact -> am.setExact(AlarmManager.RTC, tick.atMs, pi)
            else -> am.set(AlarmManager.RTC, tick.atMs, pi)
        }
    }
}
