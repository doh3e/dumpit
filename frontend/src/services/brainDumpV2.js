import api, { getApiErrorMessage } from './api'

// 계획 2026-12-10 Task 1 실측 — mobile/src/api/brainDump.ts DUMP_TIMEOUTS와 같아야 한다.
// nginx 기본 60초는 extract(65초)보다 짧아 504가 먼저 올 수 있다 → classifyDumpError가 504를 timeout으로 묶는다.
export const DUMP_TIMEOUTS = { create: 35000, extract: 65000 }

export const EXTRACT_POLL = { intervalMs: 3000, maxPolls: 30 }

// 화면 오류 안내가 유일한 알림이므로 인터셉터 토스트를 끈다.
const request = (timeout) => ({ silent: true, timeout })

export function newRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // randomUUID는 보안 컨텍스트(https·localhost)에만 있다. 비밀이 아닌 중복 막기 키라 getRandomValues로 v4를 만든다.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function createDump(rawText, requestId) {
  const res = await api.post('/brain-dump/v2', { rawText, requestId }, request(DUMP_TIMEOUTS.create))
  return { view: res.data, reused: res.status === 200 }
}

export async function extractDump(dumpId) {
  const res = await api.post(`/brain-dump/${dumpId}/extract`, null, request(DUMP_TIMEOUTS.extract))
  const { items, truncated, stage } = res.data
  return { items, truncated, stage }
}

// GET·확정도 35초다. 시간 초과 뒤 확정을 다시 보내면 409 DUMP_ALREADY_CONFIRMED가 와 완료 화면으로 가므로 안전하다.
export async function getDump(dumpId) {
  const res = await api.get(`/brain-dump/${dumpId}`, request(DUMP_TIMEOUTS.create))
  return res.data
}

export async function confirmDump(dumpId, items) {
  const res = await api.post(`/brain-dump/${dumpId}/confirm-v2`, { items }, request(DUMP_TIMEOUTS.create))
  return { tasks: res.data.tasks, ideas: res.data.ideas }
}

// 중단되면 타이머를 지우고 바로 끝난다 — 화면을 떠난 뒤 남는 타이머가 없게 한다.
function defaultSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish)
  })
}

// 409 EXTRACT_IN_PROGRESS를 받은 뒤 서버가 끝내길 기다린다.
// signal은 GET에 넘기지 않는다 — 취소된 GET은 ERR_CANCELED라 classifyDumpError가 시간 초과로 읽는다.
export async function waitForExtract(dumpId, { sleep = defaultSleep, signal } = {}) {
  for (let i = 0; i < EXTRACT_POLL.maxPolls; i += 1) {
    if (signal?.aborted) return { aborted: true }
    await sleep(EXTRACT_POLL.intervalMs, signal)
    if (signal?.aborted) return { aborted: true }
    const view = await getDump(dumpId)
    // 화면을 떠났어도 이 GET이 본 환불은 사용량에 반영해야 한다.
    if (signal?.aborted) return { aborted: true, refunded: view.refunded === true }
    if (view.stage === 'EXTRACTED') return { items: view.items, truncated: view.truncated }
    if (view.stage === 'CONFIRMED') return { alreadyConfirmed: true }
    if (view.stage === 'EXTRACT_FAILED') {
      return { failed: true, attemptsLeft: 2 - view.extractAttempts, refunded: view.refunded === true }
    }
  }
  return { timedOut: true }
}

const BY_CODE = {
  DUMP_TOO_LONG: 'tooLong',
  AI_USAGE_LIMIT_EXCEEDED: 'limit',
  AI_CLASSIFY_FAILED: 'classifyFailed',
  AI_EXTRACT_FAILED: 'extractFailed',
  EXTRACT_IN_PROGRESS: 'inProgress',
  EXTRACT_EXHAUSTED: 'exhausted',
  DUMP_EXPIRED: 'expired',
  DUMP_ALREADY_CONFIRMED: 'alreadyConfirmed',
  DUMP_NOT_READY: 'notReady',
  DUMP_ITEM_INVALID: 'itemInvalid',
  REQUEST_ID_REUSED: 'requestIdReused',
}

function kindOf(error) {
  const res = error?.response
  if (!res) {
    return error?.code === 'ECONNABORTED' || error?.code === 'ERR_CANCELED' ? 'timeout' : 'network'
  }
  const byCode = BY_CODE[res.data?.code]
  if (byCode) return byCode
  if (res.status === 504) return 'timeout'
  if (res.status === 429) return 'limit'
  // 남의 덤프(403)도 이 계정에는 없는 덤프다 — 복원은 둘 다 초안을 버린다.
  if (res.status === 404 || res.status === 403) return 'notFound'
  return 'server'
}

export function classifyDumpError(error) {
  const data = error?.response?.data
  const result = { kind: kindOf(error), message: getApiErrorMessage(error) }
  for (const field of ['attemptsLeft', 'refunded', 'itemKey', 'field']) {
    if (data?.[field] !== undefined) result[field] = data[field]
  }
  return result
}
