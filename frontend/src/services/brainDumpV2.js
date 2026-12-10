import api, { getApiErrorMessage } from './api'

// 계획 2026-12-10 Task 1 실측 — mobile/src/api/brainDump.ts DUMP_TIMEOUTS와 같아야 한다.
// nginx 기본 60초는 extract(65초)보다 짧아 504가 먼저 올 수 있다 → classifyDumpError가 504를 timeout으로 묶는다.
export const DUMP_TIMEOUTS = { create: 35000, extract: 65000 }

export const EXTRACT_POLL = { intervalMs: 3000, maxPolls: 30 }

// 화면 오류 안내가 유일한 알림이므로 인터셉터 토스트를 끈다.
const request = (timeout) => ({ silent: true, timeout })

export function newRequestId() {
  return crypto.randomUUID()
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

export async function getDump(dumpId) {
  const res = await api.get(`/brain-dump/${dumpId}`, request(DUMP_TIMEOUTS.create))
  return res.data
}

export async function confirmDump(dumpId, items) {
  const res = await api.post(`/brain-dump/${dumpId}/confirm-v2`, { items }, request(DUMP_TIMEOUTS.create))
  return { tasks: res.data.tasks, ideas: res.data.ideas }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 409 EXTRACT_IN_PROGRESS를 받은 뒤 서버가 끝내길 기다린다.
export async function waitForExtract(dumpId, { sleep = defaultSleep, signal } = {}) {
  for (let i = 0; i < EXTRACT_POLL.maxPolls; i += 1) {
    await sleep(EXTRACT_POLL.intervalMs)
    if (signal?.aborted) return { aborted: true }
    const view = await getDump(dumpId)
    if (signal?.aborted) return { aborted: true }
    if (view.stage === 'EXTRACTED') return { items: view.items, truncated: view.truncated }
    if (view.stage === 'CONFIRMED') return { alreadyConfirmed: true }
    if (view.stage === 'EXTRACT_FAILED') {
      return { failed: true, attemptsLeft: 2 - view.extractAttempts }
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
  if (res.status === 404) return 'notFound'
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
