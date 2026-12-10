package kr.dumpit.widget

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver

class PomodoroWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = PomodoroWidget()

    /**
     * 첫 뽀모도로 위젯이 놓이면 틱을 다시 건다 — 오늘 위젯만 있던 세션은 페이즈 경계 틱만 걸려 있어
     * 다음 경계나 앱 미러 전까지 1분 틱이 없다(nextWidgetTick minuteTicks).
     * goAsync를 부르지 않는다 — 짧은 동기 작업이고, Glance가 goAsync를 쓰는 콜백에서 또 부르면 null이 온다(TodayTasksWidgetReceiver 주의).
     * ENABLED는 Glance onReceive가 가로채지 않고 AppWidgetProvider.onReceive로 넘긴다(glance-appwidget 1.1.1).
     */
    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        PomodoroAlarms.reschedule(context)
    }
}
