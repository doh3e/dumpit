/* @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import SettingsPage from './SettingsPage'

const notificationState = vi.hoisted(() => ({ permission: 'unsupported' }))
const localPrefs = vi.hoisted(() => ({
  theme: 'system',
  fontScale: 'base',
  contrast: 'system',
  boldText: false,
}))
const serverSettingsState = vi.hoisted(() => ({ current: null, status: 'loaded' }))
const applyTheme = vi.fn()
const applyFontScale = vi.fn()
const applyContrast = vi.fn()
const applyBoldText = vi.fn()
const saveUserSettings = vi.fn()
const loadUserSettings = vi.fn()
const showBrowserNotification = vi.fn()
const showToast = vi.fn()
const apiDelete = vi.fn()
const settingsListeners = new Set()

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: { delete: (...args) => apiDelete(...args) } }
})
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { email: 'tester@example.com' } }),
}))
vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ showToast }),
}))
vi.mock('../utils/notifications', () => ({
  getNotificationPermission: () => notificationState.permission,
  showBrowserNotification: (...args) => showBrowserNotification(...args),
}))
vi.mock('../utils/theme', () => ({
  applyTheme: (...args) => applyTheme(...args),
  getThemePref: () => {
    if (localPrefs.theme instanceof Error) throw localPrefs.theme
    return localPrefs.theme
  },
}))
vi.mock('../utils/fontScale', () => ({
  applyFontScale: (...args) => applyFontScale(...args),
  getFontScalePref: () => {
    if (localPrefs.fontScale instanceof Error) throw localPrefs.fontScale
    return localPrefs.fontScale
  },
  FONT_SCALES: {
    sm: { label: '작게', size: '90%' },
    base: { label: '기본', size: '100%' },
    lg: { label: '크게', size: '112.5%' },
    xl: { label: '아주 크게', size: '125%' },
  },
}))
vi.mock('../utils/a11y', () => ({
  applyContrast: (...args) => applyContrast(...args),
  getContrastPref: () => {
    if (localPrefs.contrast instanceof Error) throw localPrefs.contrast
    return localPrefs.contrast
  },
  applyBoldText: (...args) => applyBoldText(...args),
  getBoldTextPref: () => {
    if (localPrefs.boldText instanceof Error) throw localPrefs.boldText
    return localPrefs.boldText
  },
  CONTRAST_OPTIONS: [
    { value: 'system', label: '시스템' },
    { value: 'high', label: '고대비' },
    { value: 'normal', label: '기본' },
  ],
}))
vi.mock('../services/userSettings', () => ({
  getUserSettings: () => serverSettingsState.current,
  getUserSettingsStatus: () => serverSettingsState.status,
  loadUserSettings: (...args) => loadUserSettings(...args),
  saveUserSettings: (...args) => saveUserSettings(...args),
  subscribeUserSettings: (listener) => {
    settingsListeners.add(listener)
    return () => settingsListeners.delete(listener)
  },
}))

const DEFAULT_SERVER_SETTINGS = {
  routineStartHour: 9,
  routineEndHour: 22,
  notificationsEnabled: true,
  notificationThresholds: [60],
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

function emitServerSettings(patch) {
  serverSettingsState.current = { ...serverSettingsState.current, ...patch }
  settingsListeners.forEach((listener) => listener(serverSettingsState.current))
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('SettingsPage', () => {
  beforeEach(() => {
    notificationState.permission = 'unsupported'
    Object.assign(localPrefs, { theme: 'system', fontScale: 'base', contrast: 'system', boldText: false })
    serverSettingsState.current = { ...DEFAULT_SERVER_SETTINGS }
    serverSettingsState.status = 'loaded'
    delete window.dumpitDesktop
    delete window.Notification
    applyTheme.mockReset()
    applyFontScale.mockReset()
    applyContrast.mockReset()
    applyBoldText.mockReset()
    showBrowserNotification.mockReset().mockResolvedValue(true)
    showToast.mockReset()
    apiDelete.mockReset()
    loadUserSettings.mockReset().mockImplementation(async () => {
      serverSettingsState.status = 'loaded'
      return serverSettingsState.current
    })
    settingsListeners.clear()
    saveUserSettings.mockReset().mockImplementation(async (patch) => {
      emitServerSettings(patch)
      return serverSettingsState.current
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('화면 묶음에서 테마·글자 크기·대비·굵은 글자를 적용하고 활동 시간·로그아웃은 노출하지 않는다', () => {
    render(<SettingsPage />)

    expect(screen.getByRole('heading', { level: 1, name: '설정' })).toHaveClass('sr-only')
    expect(screen.queryByRole('heading', { name: '활동 시간' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '로그아웃' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '라이트' }))
    expect(applyTheme).toHaveBeenCalledWith('light')
    expect(saveUserSettings).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('이 기기에 저장했어요.')

    const boldSwitch = screen.getByRole('switch', { name: '굵은 글자' })
    expect(boldSwitch).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(boldSwitch)
    expect(applyBoldText).toHaveBeenCalledWith(true)
    expect(boldSwitch).toHaveAttribute('aria-checked', 'true')
  })

  it('기기 설정 저장 실패와 초기 읽기 실패를 오류로 알린다', () => {
    applyTheme.mockImplementationOnce(() => { throw new Error('storage full') })
    render(<SettingsPage />)

    fireEvent.click(screen.getByRole('button', { name: '라이트' }))
    const display = screen.getByRole('region', { name: '화면' })
    expect(within(display).getByRole('alert')).toHaveTextContent('이 기기에 저장하지 못했어요.')

    cleanup()
    localPrefs.fontScale = new Error('read failed')
    render(<SettingsPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('기기 설정을 불러오지 못했어요.')
  })

  it('알림 토글·알림 시점·테스트 알림·실패 롤백·권한 차단을 처리한다', async () => {
    notificationState.permission = 'granted'
    const saving = deferred()
    saveUserSettings.mockReturnValueOnce(saving.promise)
    render(<SettingsPage />)

    const toggle = screen.getByRole('switch', { name: '마감 임박 알림' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(toggle).toBeDisabled()
    expect(saveUserSettings).toHaveBeenCalledTimes(1)
    expect(saveUserSettings).toHaveBeenCalledWith({ notificationsEnabled: false })

    saving.resolve({ ...DEFAULT_SERVER_SETTINGS, notificationsEnabled: false })
    await waitFor(() => expect(toggle).toBeEnabled())
    expect(screen.getByText('알림 설정을 계정에 저장했어요.')).toHaveAttribute('role', 'status')

    // 실패 시 롤백
    saveUserSettings.mockRejectedValueOnce({ userMessage: '알림 저장 실패' })
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    const notify = screen.getByRole('region', { name: '알림' })
    expect(within(notify).getByRole('alert')).toHaveTextContent('알림 저장 실패')

    // 테스트 알림 실패
    showBrowserNotification.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: '테스트 알림 보내기' }))
    expect(await within(notify).findByRole('alert')).toHaveTextContent('테스트 알림을 표시하지 못했어요.')

    // 알림 시점 픽셀 체크
    const cb30 = screen.getByRole('checkbox', { name: '30분 전' })
    expect(cb30).toHaveClass('px-check')
    fireEvent.click(cb30)
    await waitFor(() => expect(saveUserSettings).toHaveBeenCalledWith({ notificationThresholds: [60, 30] }))
  })

  it('알림 설정 불러오기 실패 시 다시 시도를 제공한다', async () => {
    serverSettingsState.status = 'error'
    render(<SettingsPage />)

    expect(screen.getByText('알림 설정을 불러오지 못했어요.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(loadUserSettings).toHaveBeenCalledOnce())
    expect(screen.getByRole('switch', { name: '마감 임박 알림' })).toBeInTheDocument()
  })

  it('계정 섹션에서 구글 이메일을 표시하고 2단계 회원 탈퇴 및 실패 토스트를 처리한다', async () => {
    const alertSpy = vi.spyOn(window, 'alert')
    apiDelete.mockRejectedValueOnce({ response: { data: { message: '탈퇴 서버 오류' } } })
    render(<SettingsPage />)

    const account = screen.getByRole('region', { name: '계정' })
    expect(within(account).getByText('tester@example.com')).toBeInTheDocument()

    // 1단계 ㉮ 확인창
    expect(within(account).getByRole('button', { name: '회원 탈퇴' })).toHaveClass('px-btn-sec', 'px-btn-sec-danger')
    fireEvent.click(within(account).getByRole('button', { name: '회원 탈퇴' }))
    const dialog = screen.getByRole('dialog', { name: '회원 탈퇴' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(within(dialog).getByText(/30일 안에 같은 구글 계정으로/)).toBeInTheDocument()

    // 2단계 '탈퇴' 입력
    fireEvent.click(within(dialog).getByRole('button', { name: '계속' }))
    const confirmInput = within(account).getByPlaceholderText('탈퇴')
    const permanentBtn = within(account).getByRole('button', { name: '영구 탈퇴' })
    expect(permanentBtn).toBeDisabled()

    fireEvent.change(confirmInput, { target: { value: '탈퇴' } })
    expect(permanentBtn).toBeEnabled()

    fireEvent.click(permanentBtn)
    await waitFor(() => expect(apiDelete).toHaveBeenCalledWith('/me/account'))
    expect(showToast).toHaveBeenCalledWith('탈퇴 서버 오류', 'error')
    expect(alertSpy).not.toHaveBeenCalled()
  })

  it('데스크톱 환경에서 시작프로그램 스위치와 업데이트 확인을 제공한다', async () => {
    const setLaunchAtLogin = vi.fn().mockResolvedValue(undefined)
    window.dumpitDesktop = {
      getAppInfo: vi.fn().mockResolvedValue({ version: '1.2.0' }),
      getLaunchAtLogin: vi.fn().mockResolvedValue({ enabled: true }),
      setLaunchAtLogin,
      checkForUpdates: vi.fn().mockRejectedValue(new Error('update failed')),
    }
    render(<SettingsPage />)

    const sw = screen.getByRole('switch', { name: '시작프로그램 등록' })
    await waitFor(() => expect(sw).toBeEnabled())
    expect(sw).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(sw)
    expect(setLaunchAtLogin).toHaveBeenCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: '업데이트 확인' }))
    expect(await screen.findByText('업데이트를 확인하지 못했어요.')).toHaveAttribute('role', 'alert')
  })
})
