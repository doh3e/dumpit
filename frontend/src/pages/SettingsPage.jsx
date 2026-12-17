import { useCallback, useEffect, useId, useRef, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { clearDraft } from '../services/brainDumpDraft'
import { clearPendingDump } from '../services/brainDumpPending'
import { clearResultDraft } from '../services/brainDumpResultDraft'
import { clearAllFormDrafts } from '../services/formDraft'
import {
  getUserSettings,
  getUserSettingsStatus,
  loadUserSettings,
  saveUserSettings,
  subscribeUserSettings,
} from '../services/userSettings'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { getNotificationPermission, showBrowserNotification } from '../utils/notifications'
import { applyTheme, getThemePref } from '../utils/theme'
import { applyFontScale, getFontScalePref, FONT_SCALES } from '../utils/fontScale'
import { applyContrast, getContrastPref, applyBoldText, getBoldTextPref, CONTRAST_OPTIONS } from '../utils/a11y'
import ConfirmDialog from '../components/common/ConfirmDialog'
import { PixelSwitch } from '../components/common/PixelControls'
import { PixelCheckbox } from '../components/common/PixelCheckbox'

const THRESHOLDS = [
  { min: 720, label: '12시간 전' },
  { min: 360, label: '6시간 전' },
  { min: 180, label: '3시간 전' },
  { min: 60, label: '1시간 전' },
  { min: 30, label: '30분 전' },
  { min: 10, label: '10분 전' },
]

const THEME_OPTIONS = [
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
  { value: 'system', label: '시스템' },
]

function isIOSDevice() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
}

function isStandaloneWebApp() {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

function readLocalPreferences() {
  let failed = false
  const read = (reader, fallback) => {
    try {
      return reader()
    } catch {
      failed = true
      return fallback
    }
  }
  return {
    theme: read(getThemePref, 'system'),
    fontScale: read(getFontScalePref, 'base'),
    contrast: read(getContrastPref, 'system'),
    boldText: read(getBoldTextPref, false),
    failed,
  }
}

export default function SettingsPage() {
  const auth = useAuth()
  const toast = useToast()
  const user = auth?.user
  const displayHeadingId = useId()
  const desktopHeadingId = useId()
  const notifyHeadingId = useId()
  const accountHeadingId = useId()
  const withdrawInputId = useId()
  const withdrawInputRef = useRef(null)

  const isDesktop = typeof window !== 'undefined' && Boolean(window.dumpitDesktop)
  const [appInfo, setAppInfo] = useState(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const checkingUpdateRef = useRef(false)
  const [desktopError, setDesktopError] = useState(null)

  const [initialLocalPrefs] = useState(readLocalPreferences)
  const [themePref, setThemePref] = useState(initialLocalPrefs.theme)
  const [fontScale, setFontScale] = useState(initialLocalPrefs.fontScale)
  const [contrastPref, setContrastPref] = useState(initialLocalPrefs.contrast)
  const [boldText, setBoldText] = useState(initialLocalPrefs.boldText)
  const [localFeedback, setLocalFeedback] = useState(
    initialLocalPrefs.failed
      ? { section: 'device', type: 'error', message: '기기 설정을 불러오지 못했어요.' }
      : null,
  )

  const [serverSettings] = useState(getUserSettings)
  const [settingsStatus, setSettingsStatus] = useState(() => (
    typeof getUserSettingsStatus === 'function' ? getUserSettingsStatus() : 'loaded'
  ))
  const [permission, setPermission] = useState(getNotificationPermission)
  const [notificationsEnabled, setNotificationsEnabled] = useState(serverSettings.notificationsEnabled)
  const [selectedThresholds, setSelectedThresholds] = useState(serverSettings.notificationThresholds)
  const [testSent, setTestSent] = useState(false)
  const [notificationBusy, setNotificationBusy] = useState(false)
  const notificationBusyRef = useRef(false)
  const [notificationFeedback, setNotificationFeedback] = useState(null)

  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false)
  const [withdrawStep2, setWithdrawStep2] = useState(false)
  const [withdrawInput, setWithdrawInput] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)

  const showToast = useCallback((message, type = 'error') => {
    if (toast?.showToast) toast.showToast(message, type)
    else notifyToast(message, type)
  }, [toast])

  const isIOS = isIOSDevice()
  const isStandalone = isStandaloneWebApp()
  const notificationNote = isIOS && !isStandalone
    ? '아이폰/아이패드에서는 홈 화면에 추가한 앱에서만 백그라운드 웹 푸시가 가능해요. 현재 알림은 Dumpit!을 열어둔 상태에서 동작해요.'
    : '현재 알림은 Dumpit! 탭이나 앱이 열려 있을 때 마감 정보를 확인해 띄워요.'

  const persistNotifications = async (patch, rollback) => {
    setNotificationFeedback(null)
    try {
      const saved = await saveUserSettings(patch)
      setNotificationsEnabled(saved.notificationsEnabled)
      setSelectedThresholds(saved.notificationThresholds)
      setNotificationFeedback({ type: 'success', message: '알림 설정을 계정에 저장했어요.' })
      return true
    } catch (error) {
      rollback()
      setNotificationFeedback({ type: 'error', message: error?.userMessage || '알림 설정을 저장하지 못했어요.' })
      return false
    }
  }

  const runNotificationAction = async (action) => {
    if (notificationBusyRef.current) return
    notificationBusyRef.current = true
    setNotificationBusy(true)
    try {
      await action()
    } catch {
      setNotificationFeedback({ type: 'error', message: '알림 작업을 완료하지 못했어요.' })
    } finally {
      notificationBusyRef.current = false
      setNotificationBusy(false)
    }
  }

  const handleNotificationToggle = async () => {
    if (permission === 'unsupported' || permission === 'denied') return

    await runNotificationAction(async () => {
      if (permission === 'default') {
        const result = await window.Notification.requestPermission()
        setPermission(result)
        if (result === 'granted') {
          setNotificationsEnabled(true)
          await persistNotifications({ notificationsEnabled: true }, () => setNotificationsEnabled(false))
        }
        return
      }

      const previous = notificationsEnabled
      const next = !previous
      setNotificationsEnabled(next)
      await persistNotifications({ notificationsEnabled: next }, () => setNotificationsEnabled(previous))
    })
  }

  const toggleThreshold = async (min) => {
    const prev = selectedThresholds
    const next = prev.includes(min) ? prev.filter((t) => t !== min) : [...prev, min]
    await runNotificationAction(async () => {
      setSelectedThresholds(next)
      await persistNotifications({ notificationThresholds: next }, () => setSelectedThresholds(prev))
    })
  }

  const sendTestNotification = async () => {
    if (permission === 'unsupported' || permission === 'denied') return

    await runNotificationAction(async () => {
      let currentPermission = permission
      if (currentPermission === 'default') {
        currentPermission = await window.Notification.requestPermission()
        setPermission(currentPermission)
      }
      if (currentPermission !== 'granted') return

      if (!notificationsEnabled) {
        setNotificationsEnabled(true)
        const saved = await persistNotifications({ notificationsEnabled: true }, () => setNotificationsEnabled(false))
        if (!saved) return
      }
      try {
        const displayed = await showBrowserNotification('Dumpit! 테스트 알림', {
          body: '알림 설정이 정상이에요.',
          icon: '/favicon-48x48.png',
          tag: 'dumpit-test-notification',
        }, '/dashboard')
        if (!displayed) {
          setNotificationFeedback({ type: 'error', message: '테스트 알림을 표시하지 못했어요.' })
          return
        }
        setTestSent(true)
        setNotificationFeedback({ type: 'success', message: '테스트 알림을 표시했어요.' })
        window.setTimeout(() => setTestSent(false), 2500)
      } catch {
        setNotificationFeedback({ type: 'error', message: '테스트 알림을 표시하지 못했어요.' })
      }
    })
  }

  const retryLoadSettings = async () => {
    setSettingsStatus('loading')
    await loadUserSettings()
    if (typeof getUserSettingsStatus === 'function') {
      setSettingsStatus(getUserSettingsStatus())
    } else {
      setSettingsStatus('loaded')
    }
  }

  const applyLocalPreference = (section, apply, next, commit) => {
    try {
      apply(next)
      commit(next)
      setLocalFeedback({ section, type: 'success', message: '이 기기에 저장했어요.' })
    } catch {
      setLocalFeedback({ section, type: 'error', message: '이 기기에 저장하지 못했어요.' })
    }
  }

  useEffect(() => subscribeUserSettings((nextSettings) => {
    if (typeof getUserSettingsStatus === 'function') {
      setSettingsStatus(getUserSettingsStatus())
    }
    if (!notificationBusyRef.current) {
      setNotificationsEnabled(nextSettings.notificationsEnabled)
      setSelectedThresholds(nextSettings.notificationThresholds)
    }
  }), [])

  useEffect(() => {
    if (!isDesktop) return
    window.dumpitDesktop.getAppInfo?.()
      .then((info) => setAppInfo(info))
      .catch(() => setAppInfo(null))
  }, [isDesktop])

  const hasLaunchAtLoginBridge = isDesktop && Boolean(window.dumpitDesktop.getLaunchAtLogin)
  const [launchAtLogin, setLaunchAtLogin] = useState(null)
  const [launchAtLoginBusy, setLaunchAtLoginBusy] = useState(false)
  const launchAtLoginBusyRef = useRef(false)
  useEffect(() => {
    if (!hasLaunchAtLoginBridge) return
    window.dumpitDesktop.getLaunchAtLogin()
      .then((res) => setLaunchAtLogin(Boolean(res?.enabled)))
      .catch(() => setLaunchAtLogin(null))
  }, [hasLaunchAtLoginBridge])

  useEffect(() => {
    if (withdrawStep2) withdrawInputRef.current?.focus()
  }, [withdrawStep2])

  const toggleLaunchAtLogin = async () => {
    if (launchAtLogin === null || launchAtLoginBusyRef.current) return
    launchAtLoginBusyRef.current = true
    setLaunchAtLoginBusy(true)
    const next = !launchAtLogin
    setLaunchAtLogin(next)
    setDesktopError(null)
    try {
      await window.dumpitDesktop.setLaunchAtLogin(next)
    } catch {
      setLaunchAtLogin(!next)
      setDesktopError('시작프로그램 설정을 바꾸지 못했어요.')
    } finally {
      launchAtLoginBusyRef.current = false
      setLaunchAtLoginBusy(false)
    }
  }

  const checkForUpdates = async () => {
    if (!window.dumpitDesktop?.checkForUpdates || checkingUpdateRef.current) return
    checkingUpdateRef.current = true
    setCheckingUpdate(true)
    setDesktopError(null)
    try {
      const info = await window.dumpitDesktop.checkForUpdates()
      if (info) setAppInfo(info)
    } catch {
      setDesktopError('업데이트를 확인하지 못했어요.')
    } finally {
      window.setTimeout(() => {
        checkingUpdateRef.current = false
        setCheckingUpdate(false)
      }, 800)
    }
  }

  const handleWithdraw = async () => {
    if (withdrawInput.trim() !== '탈퇴' || withdrawing) return
    setWithdrawing(true)
    try {
      await api.delete('/me/account')
      if (user?.email) {
        try {
          clearPendingDump(user.email)
          clearDraft(user.email)
          clearResultDraft(user.email)
          clearAllFormDrafts(user.email)
        } catch {
          // 초안 정리 실패는 탈퇴 완료 이동을 막지 않는다
        }
      }
      window.location.href = '/'
    } catch (err) {
      showToast(getApiErrorMessage(err, '회원 탈퇴 처리에 실패했어요. 잠시 후 다시 시도해 주세요.'), 'error')
      setWithdrawing(false)
    }
  }

  const notifyBlocked = permission === 'unsupported' || permission === 'denied'

  return (
    <div className="space-y-6">
      <h1 className="sr-only">설정</h1>

      <div className="flex items-baseline gap-2">
        <span className="font-galmuri text-base font-bold text-dark" aria-hidden="true">설정</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* 왼쪽 단: 화면 (+ 데스크톱) */}
        <div className="space-y-8 min-w-0">
          <section aria-labelledby={displayHeadingId} className="space-y-1">
            <div className="pb-2 border-b-2 border-dotted border-[color:var(--px-dot)]">
              <h2 id={displayHeadingId} className="font-galmuri text-base font-bold text-dark">화면</h2>
              <p className="mt-1 text-xs text-sub">선택하면 바로 적용되고 이 기기에 저장돼요.</p>
            </div>

            {localFeedback?.section === 'device' && (
              <p role="alert" className="px-field-err pt-1">{localFeedback.message}</p>
            )}

            {/* 테마 */}
            <div className="flex flex-wrap items-center justify-between gap-2 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]" /* spacing-ok: 컨트롤 행, 높이는 px-strip이 정한다(목록 행 아님) */>
              <span className="text-sm font-bold text-dark">테마</span>
              <div role="group" aria-label="테마" className="px-strip shrink-0">
                {THEME_OPTIONS.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={themePref === value}
                    onClick={() => applyLocalPreference('display', applyTheme, value, setThemePref)}
                    className="px-tab px-hit whitespace-nowrap"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* 글자 크기 */}
            <div className="flex flex-wrap items-center justify-between gap-2 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]" /* spacing-ok: 컨트롤 행, 높이는 px-strip이 정한다(목록 행 아님) */>
              <span className="text-sm font-bold text-dark">글자 크기</span>
              <div role="group" aria-label="글자 크기" className="px-strip shrink-0">
                {Object.entries(FONT_SCALES).map(([value, { label }]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={fontScale === value}
                    onClick={() => applyLocalPreference('display', applyFontScale, value, setFontScale)}
                    className="px-tab px-hit whitespace-nowrap"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* 대비 */}
            <div className="flex flex-wrap items-center justify-between gap-2 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]" /* spacing-ok: 컨트롤 행, 높이는 px-strip이 정한다(목록 행 아님) */>
              <div className="min-w-0">
                <p className="text-sm font-bold text-dark">대비</p>
                <p className="mt-1 text-xs text-sub">&apos;시스템&apos;은 기기의 고대비 설정을 따라요.</p>
              </div>
              <div role="group" aria-label="대비" className="px-strip shrink-0">
                {CONTRAST_OPTIONS.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={contrastPref === value}
                    onClick={() => applyLocalPreference('display', applyContrast, value, setContrastPref)}
                    className="px-tab px-hit whitespace-nowrap"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* 굵은 글자 */}
            <div className="flex items-center justify-between gap-2 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
              <span className="text-sm font-bold text-dark">굵은 글자</span>
              <PixelSwitch
                checked={boldText}
                label="굵은 글자"
                onChange={(next) => applyLocalPreference('display', applyBoldText, next, setBoldText)}
              />
            </div>

            {localFeedback?.section === 'display' && (
              <p
                role={localFeedback.type === 'error' ? 'alert' : 'status'}
                className={`pt-2 text-xs font-bold ${localFeedback.type === 'error' ? 'text-danger' : 'text-sub'}`}
              >
                {localFeedback.message}
              </p>
            )}
          </section>

          {isDesktop && (
            <section aria-labelledby={desktopHeadingId} className="space-y-1">
              <div className="pb-2 border-b-2 border-dotted border-[color:var(--px-dot)]">
                <h2 id={desktopHeadingId} className="font-galmuri text-base font-bold text-dark">데스크톱</h2>
              </div>

              {hasLaunchAtLoginBridge && (
                <div className="flex items-center justify-between gap-4 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-dark">시작프로그램 등록</p>
                    <p className="mt-1 text-xs text-sub">
                      {launchAtLogin === null && '상태를 확인하지 못했어요.'}
                      {launchAtLogin === true && '컴퓨터를 켜면 트레이에서 조용히 시작해요.'}
                      {launchAtLogin === false && '꺼져 있어요. 켜면 부팅 시 자동으로 시작해요.'}
                    </p>
                  </div>
                  <PixelSwitch
                    checked={launchAtLogin === true}
                    disabled={launchAtLogin === null || launchAtLoginBusy}
                    label="시작프로그램 등록"
                    onChange={toggleLaunchAtLogin}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-4 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-dark">덤핏 데스크톱</p>
                  <p className="mt-1 font-dungeon text-xs text-sub">v{appInfo?.version || '-'}</p>
                </div>
                <button
                  type="button"
                  onClick={checkForUpdates}
                  disabled={checkingUpdate}
                  className="px-tbtn text-sm"
                >
                  {checkingUpdate ? '확인 중...' : '업데이트 확인'}
                </button>
              </div>

              {desktopError && (
                <p role="alert" className="px-field-err pt-1">{desktopError}</p>
              )}
            </section>
          )}
        </div>

        {/* 오른쪽 단: 알림 · 계정 */}
        <div className="space-y-8 min-w-0">
          <section aria-labelledby={notifyHeadingId} className="space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b-2 border-dotted border-[color:var(--px-dot)]">
              <div>
                <h2 id={notifyHeadingId} className="font-galmuri text-base font-bold text-dark">알림</h2>
                <p className="mt-1 text-xs text-sub">바꾸면 바로 계정에 저장되고 로그인한 기기에 적용돼요.</p>
              </div>
              {settingsStatus !== 'loading' && settingsStatus !== 'error' && (
                <button
                  type="button"
                  onClick={sendTestNotification}
                  disabled={notifyBlocked || notificationBusy}
                  className="px-tbtn"
                >
                  {testSent ? '테스트 알림을 보냈어요' : '테스트 알림 보내기'}
                </button>
              )}
            </div>

            {settingsStatus === 'loading' ? (
              <div role="status" className="py-8 text-center text-sm text-sub">
                알림 설정을 불러오는 중...
              </div>
            ) : settingsStatus === 'error' ? (
              <div role="status" className="py-8 text-center space-y-2">
                <p className="text-sm font-bold text-dark">알림 설정을 불러오지 못했어요.</p>
                <button type="button" onClick={retryLoadSettings} className="px-tbtn text-sm">
                  다시 시도
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-4 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-dark">마감 임박 알림</p>
                    <p className="mt-1 text-xs leading-relaxed text-sub">
                      {permission === 'unsupported' && '이 브라우저에서는 지원하지 않아요.'}
                      {permission === 'denied' && '브라우저 설정에서 알림 차단을 해제해야 해요.'}
                      {permission === 'default' && '허용하면 마감 24시간 전에 팝업으로 알려드려요.'}
                      {permission === 'granted' && notificationNote}
                    </p>
                  </div>
                  <PixelSwitch
                    checked={permission === 'granted' && notificationsEnabled}
                    disabled={notifyBlocked || notificationBusy}
                    label="마감 임박 알림"
                    onChange={handleNotificationToggle}
                  />
                </div>

                {permission !== 'unsupported' && (
                  <div className="py-4 border-b-2 border-dotted border-[color:var(--px-dot)] space-y-2">
                    <div>
                      <p className="text-sm font-bold text-dark">알림 시점</p>
                      <p className="mt-1 text-xs text-sub">
                        처음 감지 시는 항상 알려드려요. 추가로 받을 시점을 선택해 주세요.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                      {THRESHOLDS.map(({ min, label }) => (
                        <div key={min} className="inline-flex min-h-[44px] items-center gap-2">
                          <PixelCheckbox
                            checked={selectedThresholds.includes(min)}
                            disabled={notificationBusy}
                            label={label}
                            onChange={() => toggleThreshold(min)}
                          />
                          <span className="text-sm text-dark">{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {notificationFeedback && (
                  <p
                    role={notificationFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`pt-2 text-xs font-bold ${notificationFeedback.type === 'error' ? 'text-danger' : 'text-sub'}`}
                  >
                    {notificationFeedback.message}
                  </p>
                )}
              </>
            )}
          </section>

          <section aria-labelledby={accountHeadingId} className="space-y-1">
            <div className="pb-2 border-b-2 border-dotted border-[color:var(--px-dot)]">
              <h2 id={accountHeadingId} className="font-galmuri text-base font-bold text-dark">계정</h2>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
              <span className="text-sm font-bold text-dark">구글 계정</span>
              <span className="text-sm text-sub break-all">{user?.email || '-'}</span>
            </div>

            <div className="py-4 border-b-2 border-dotted border-[color:var(--px-dot)]">
              {!withdrawStep2 ? (
                <button
                  type="button"
                  onClick={() => setShowWithdrawConfirm(true)}
                  className="px-btn-sec px-btn-sec-danger"
                >
                  회원 탈퇴
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-danger">
                    정말 탈퇴하시려면 아래에 &quot;탈퇴&quot;를 입력해 주세요.
                  </p>
                  <label htmlFor={withdrawInputId} className="sr-only">탈퇴 확인 문구</label>
                  <input
                    id={withdrawInputId}
                    ref={withdrawInputRef}
                    type="text"
                    value={withdrawInput}
                    disabled={withdrawing}
                    onChange={(e) => setWithdrawInput(e.target.value)}
                    placeholder="탈퇴"
                    className="px-field px-field-on-bg"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={withdrawing}
                      onClick={() => {
                        setWithdrawStep2(false)
                        setWithdrawInput('')
                      }}
                      className="px-btn-sec flex-1"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={withdrawInput.trim() !== '탈퇴' || withdrawing}
                      onClick={handleWithdraw}
                      className="px-btn-danger flex-1"
                    >
                      {withdrawing ? '처리 중...' : '영구 탈퇴'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {showWithdrawConfirm && (
        <ConfirmDialog
          title="회원 탈퇴"
          cancelLabel="취소"
          confirmLabel="계속"
          danger
          onCancel={() => setShowWithdrawConfirm(false)}
          onConfirm={() => {
            setShowWithdrawConfirm(false)
            setWithdrawInput('')
            setWithdrawStep2(true)
          }}
        >
          <div className="space-y-2">
            <p className="text-sm font-bold text-dark">탈퇴 전 확인해 주세요.</p>
            <p className="text-xs leading-relaxed text-sub">
              탈퇴하면 바로 서비스를 이용할 수 없고, 작성한 할 일·루틴·아이디어·브레인덤프도 볼 수 없어요.
            </p>
            <p className="text-xs leading-relaxed text-sub">
              30일 안에 같은 구글 계정으로 다시 로그인하면 되돌릴 수 있어요. 30일이 지나면 계정과 기록이 완전히 삭제되고, 그때부터는 복구할 수 없어요.
            </p>
          </div>
        </ConfirmDialog>
      )}
    </div>
  )
}
