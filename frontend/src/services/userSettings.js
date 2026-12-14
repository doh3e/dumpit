import api from './api'

export const DEFAULT_SETTINGS = {
  routineStartHour: 9,
  routineEndHour: 22,
  notificationsEnabled: true,
  notificationThresholds: [60],
  aiMemory: null,
}

// 서버 저장 전환 전에 쓰던 로컬 키 — 이관 없이 제거만 한다
const LEGACY_KEYS = [
  'dumpit_routine_start',
  'dumpit_routine_end',
  'dumpit_notification_thresholds',
  'dumpit_notifications_enabled',
]

let settings = { ...DEFAULT_SETTINGS }
let loadStatus = 'idle'
let sessionGeneration = 0
let operationGeneration = 0
let pendingSaveCount = 0
let saveQueue = Promise.resolve()
const listeners = new Set()

function emit() {
  listeners.forEach((listener) => listener(settings))
}

export function getUserSettings() {
  return settings
}

export function getUserSettingsStatus() {
  return loadStatus
}

export function subscribeUserSettings(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function startUserSettingsSession() {
  sessionGeneration += 1
  operationGeneration += 1
  pendingSaveCount = 0
  saveQueue = Promise.resolve()
  settings = { ...DEFAULT_SETTINGS }
  loadStatus = 'idle'
  emit()
}

/** 로그인 직후 호출 — 실패해도 기본값으로 동작한다 */
export async function loadUserSettings() {
  const generation = sessionGeneration
  const operation = ++operationGeneration
  loadStatus = 'loading'
  try {
    const res = await api.get('/me/settings')
    if (
      generation !== sessionGeneration
      || operation !== operationGeneration
      || pendingSaveCount > 0
    ) return settings
    settings = { ...DEFAULT_SETTINGS, ...res.data }
    loadStatus = 'loaded'
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key))
    emit()
  } catch {
    if (generation === sessionGeneration && operation === operationGeneration) {
      loadStatus = 'error'
      emit()
    }
  }
  return settings
}

export async function saveUserSettings(patch) {
  const generation = sessionGeneration
  operationGeneration += 1
  pendingSaveCount += 1

  const request = saveQueue.then(async () => {
    if (generation !== sessionGeneration) throw sessionChangedError()
    const res = await api.patch('/me/settings', patch)
    if (generation !== sessionGeneration) throw sessionChangedError()
    settings = { ...DEFAULT_SETTINGS, ...res.data }
    loadStatus = 'loaded'
    emit()
    return settings
  })
  saveQueue = request.then(() => undefined, () => undefined)

  try {
    return await request
  } finally {
    if (generation === sessionGeneration) {
      pendingSaveCount -= 1
      operationGeneration += 1
    }
  }
}

export function resetUserSettings() {
  sessionGeneration += 1
  operationGeneration += 1
  pendingSaveCount = 0
  saveQueue = Promise.resolve()
  settings = { ...DEFAULT_SETTINGS }
  loadStatus = 'idle'
  emit()
}

function sessionChangedError() {
  return Object.assign(new Error('설정 세션이 변경됐어요.'), { code: 'SETTINGS_SESSION_CHANGED' })
}
