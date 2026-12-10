package kr.dumpit.widget

import android.content.Context
import android.webkit.CookieManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

object WidgetApi {
    // 기본 타임아웃(connect/read 각 10s)은 completeTask→refreshToday 직렬 호출에서
    // Glance ActionCallback 실행 창을 넘길 수 있다 — 콜 전체를 7초로 상한.
    private val client = OkHttpClient.Builder()
        .callTimeout(7, TimeUnit.SECONDS)
        .build()
    private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()

    private fun baseUrl(context: Context): String? = runCatching {
        JSONObject(WidgetStore.read(context, WidgetStore.KEY_CONFIG) ?: return null)
            .getString("apiBaseUrl").trimEnd('/')
    }.getOrNull()

    /**
     * RN 네트워킹의 쿠키 저장소(webkit CookieManager)에서 세션 쿠키를 읽는다.
     * WebView 프로바이더 비활성/미설치(MissingWebViewPackageException)나 콜드 프로세스에서
     * 첫 WebView 엔진 초기화가 걸리는 경우 CookieManager.getInstance()/getCookie() 자체가
     * 예외를 던질 수 있다 — runCatching으로 감싸 null로 수렴시켜야 호출부의
     * `?: run { markLoggedOut; return false }` 안전망이 실제로 동작한다.
     */
    private fun cookieFor(url: String): String? = runCatching {
        CookieManager.getInstance().getCookie(url)
    }.getOrNull()?.takeIf { it.isNotBlank() }

    fun completeTask(context: Context, taskId: String): Boolean {
        val base = baseUrl(context) ?: return false
        val cookie = cookieFor(base) ?: run { markLoggedOut(context); return false }
        val request = Request.Builder()
            .url("$base/tasks/$taskId")
            .patch("""{"status":"DONE"}""".toRequestBody(JSON_TYPE))
            .header("Cookie", cookie)
            .header("X-Requested-With", "XMLHttpRequest")
            .build()
        return runCatching {
            client.newCall(request).execute().use { res ->
                if (res.code == 401 || res.code == 403) { markLoggedOut(context); return false }
                res.isSuccessful
            }
        }.getOrDefault(false)
    }

    /** GET /dashboard/planning → 스냅샷 v2로 KEY_TODAY 갱신. 401·403·쿠키 없음이면 로그아웃 스냅샷. */
    fun refreshToday(context: Context): Boolean {
        val base = baseUrl(context) ?: return false
        val cookie = cookieFor(base) ?: run { markLoggedOut(context); return false }
        val request = Request.Builder()
            .url("$base/dashboard/planning")
            .header("Cookie", cookie)
            .header("X-Requested-With", "XMLHttpRequest")
            .build()
        return runCatching {
            client.newCall(request).execute().use { res ->
                if (res.code == 401 || res.code == 403) { markLoggedOut(context); return false }
                if (!res.isSuccessful) return false
                val planning = planningFrom(JSONObject(res.body?.string() ?: return false))
                // 활동시간은 앱 설정이라 planning 응답에 없다 — 앱이 마지막으로 미러한 값을 이어 쓴다
                val previous = TodaySnapshot.from(WidgetStore.read(context, WidgetStore.KEY_TODAY))
                // 앱 미러와 같이 세션의 할 일 id를 페이즈와 무관하게 싣는다 — 집중 중인지는 그릴 때 판정한다
                val focusTaskId = PomodoroSnapshot.from(WidgetStore.read(context, WidgetStore.KEY_POMODORO))?.taskId
                val nowMs = System.currentTimeMillis()
                val snapshot = buildTodaySnapshot(
                    planning, focusTaskId,
                    previous?.startHour ?: DEFAULT_START_HOUR, previous?.endHour ?: DEFAULT_END_HOUR,
                    wallClock(nowMs), nowMs,
                )
                WidgetStore.save(context, WidgetStore.KEY_TODAY, snapshot.toJson())
                true
            }
        }.getOrDefault(false)
    }

    private fun markLoggedOut(context: Context) {
        WidgetStore.save(context, WidgetStore.KEY_TODAY, loggedOutJson(System.currentTimeMillis()))
    }
}
