import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({
  default: { post: vi.fn(), get: vi.fn() },
  getApiErrorMessage: (error) => error?.response?.data?.error ?? '기본 안내',
}))

import api from './api'
import {
  DUMP_TIMEOUTS,
  EXTRACT_POLL,
  classifyDumpError,
  confirmDump,
  createDump,
  extractDump,
  getDump,
  newRequestId,
  waitForExtract,
} from './brainDumpV2'

const httpError = (status, data = {}) => ({ response: { status, data } })

beforeEach(() => {
  api.post.mockReset()
  api.get.mockReset()
})

describe('요청', () => {
  it('createDump는_요청별_timeout과_requestId를_보낸다', async () => {
    api.post.mockResolvedValue({ status: 201, data: { dumpId: 'd1' } })
    await createDump('할 일', 'r1')
    expect(api.post).toHaveBeenCalledWith(
      '/brain-dump/v2',
      { rawText: '할 일', requestId: 'r1' },
      { silent: true, timeout: DUMP_TIMEOUTS.create },
    )
  })

  it('201은_reused_false_200은_true', async () => {
    api.post.mockResolvedValueOnce({ status: 201, data: { dumpId: 'd1' } })
    expect(await createDump('a', 'r')).toEqual({ view: { dumpId: 'd1' }, reused: false })
    api.post.mockResolvedValueOnce({ status: 200, data: { dumpId: 'd1' } })
    expect((await createDump('a', 'r')).reused).toBe(true)
  })

  it('extractDump는_extract_timeout과_silent로_보내고_items를_돌려준다', async () => {
    api.post.mockResolvedValue({ status: 200, data: { dumpId: 'd', stage: 'EXTRACTED', items: [1], truncated: false } })
    expect(await extractDump('d')).toEqual({ items: [1], truncated: false, stage: 'EXTRACTED' })
    expect(api.post).toHaveBeenCalledWith('/brain-dump/d/extract', null, { silent: true, timeout: DUMP_TIMEOUTS.extract })
  })

  it('getDump와_confirmDump는_silent로_보낸다', async () => {
    api.get.mockResolvedValue({ data: { stage: 'EXTRACTED' } })
    expect(await getDump('d')).toEqual({ stage: 'EXTRACTED' })
    expect(api.get.mock.calls[0][1].silent).toBe(true)
    api.post.mockResolvedValue({ status: 201, data: { tasks: [1], ideas: [2], extra: 0 } })
    expect(await confirmDump('d', [{ key: 'a' }])).toEqual({ tasks: [1], ideas: [2] })
    expect(api.post.mock.calls[0][1]).toEqual({ items: [{ key: 'a' }] })
    expect(api.post.mock.calls[0][2].silent).toBe(true)
  })

  it('newRequestId는_UUID다', () => {
    expect(newRequestId()).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('randomUUID가_없는_곳에서도_UUID_v4를_만든다', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (bytes) => real.getRandomValues(bytes) })
    try {
      const id = newRequestId()
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(newRequestId()).not.toBe(id)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('classifyDumpError', () => {
  const cases = [
    ['timeout', { code: 'ECONNABORTED' }],
    ['timeout', { code: 'ERR_CANCELED' }],
    ['timeout', httpError(504)],
    ['network', { code: 'ERR_NETWORK' }],
    ['tooLong', httpError(400, { code: 'DUMP_TOO_LONG' })],
    ['limit', httpError(429, { code: 'AI_USAGE_LIMIT_EXCEEDED' })],
    ['classifyFailed', httpError(502, { code: 'AI_CLASSIFY_FAILED' })],
    ['extractFailed', httpError(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false })],
    ['inProgress', httpError(409, { code: 'EXTRACT_IN_PROGRESS' })],
    ['exhausted', httpError(410, { code: 'EXTRACT_EXHAUSTED', refunded: true })],
    ['expired', httpError(410, { code: 'DUMP_EXPIRED' })],
    ['alreadyConfirmed', httpError(409, { code: 'DUMP_ALREADY_CONFIRMED' })],
    ['notReady', httpError(409, { code: 'DUMP_NOT_READY' })],
    ['itemInvalid', httpError(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i3', field: 'task.title' })],
    ['notFound', httpError(404, { code: 'NOT_FOUND' })],
    ['notFound', httpError(403, { code: 'FORBIDDEN' })],
    ['server', httpError(500, { code: 'INTERNAL' })],
    ['requestIdReused', httpError(409, { code: 'REQUEST_ID_REUSED' })],
  ]
  it.each(cases)('%s', (kind, error) => {
    expect(classifyDumpError(error).kind).toBe(kind)
  })

  it('덧붙임_칸과_메시지를_보존한다', () => {
    expect(classifyDumpError(httpError(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false, error: '멈췄어요' })))
      .toEqual({ kind: 'extractFailed', message: '멈췄어요', attemptsLeft: 1, refunded: false })
    expect(classifyDumpError(httpError(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i3', field: 'task.title' })))
      .toMatchObject({ itemKey: 'i3', field: 'task.title' })
  })
})

describe('waitForExtract', () => {
  it('waitForExtract는_EXTRACTED에서_멈추고_items를_준다', async () => {
    const sleep = vi.fn().mockResolvedValue()
    api.get
      .mockResolvedValueOnce({ data: { stage: 'EXTRACTING' } })
      .mockResolvedValueOnce({ data: { stage: 'EXTRACTED', items: [{ key: 'a' }], truncated: true } })
    const signal = new AbortController().signal
    expect(await waitForExtract('d', { sleep, signal })).toEqual({ items: [{ key: 'a' }], truncated: true })
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(EXTRACT_POLL.intervalMs, signal)
    expect(api.get.mock.calls[0][1].signal).toBeUndefined()
  })

  it('EXTRACT_FAILED는_남은_시도와_환불을_센다', async () => {
    const sleep = vi.fn().mockResolvedValue()
    api.get.mockResolvedValueOnce({ data: { stage: 'EXTRACT_FAILED', extractAttempts: 1 } })
    expect(await waitForExtract('d', { sleep })).toEqual({ failed: true, attemptsLeft: 1, refunded: false })
    api.get.mockResolvedValueOnce({ data: { stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true } })
    expect(await waitForExtract('d', { sleep })).toEqual({ failed: true, attemptsLeft: 0, refunded: true })
  })

  it('CONFIRMED면_alreadyConfirmed', async () => {
    api.get.mockResolvedValue({ data: { stage: 'CONFIRMED', items: [] } })
    expect(await waitForExtract('d', { sleep: vi.fn().mockResolvedValue() })).toEqual({ alreadyConfirmed: true })
  })

  it('waitForExtract는_30번_뒤_timedOut', async () => {
    api.get.mockResolvedValue({ data: { stage: 'EXTRACTING' } })
    expect(await waitForExtract('d', { sleep: vi.fn().mockResolvedValue() })).toEqual({ timedOut: true })
    expect(api.get).toHaveBeenCalledTimes(EXTRACT_POLL.maxPolls)
  })

  it('중단 신호가_서면_더_부르지_않는다', async () => {
    const controller = new AbortController()
    controller.abort()
    const sleep = vi.fn().mockResolvedValue()
    expect(await waitForExtract('d', { sleep, signal: controller.signal })).toEqual({ aborted: true })
    expect(sleep).not.toHaveBeenCalled()
    expect(api.get).not.toHaveBeenCalled()
  })

  it('GET_중에_중단돼도_본_환불은_알린다', async () => {
    const controller = new AbortController()
    const sleep = vi.fn().mockResolvedValue()
    api.get.mockImplementationOnce(async () => {
      controller.abort()
      return { data: { stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true } }
    })
    expect(await waitForExtract('d', { sleep, signal: controller.signal })).toEqual({ aborted: true, refunded: true })

    const second = new AbortController()
    api.get.mockImplementationOnce(async () => {
      second.abort()
      return { data: { stage: 'EXTRACTING' } }
    })
    expect(await waitForExtract('d', { sleep, signal: second.signal })).toEqual({ aborted: true, refunded: false })
  })

  it('기본_대기는_중단되면_타이머를_지우고_바로_끝난다', async () => {
    vi.useFakeTimers()
    try {
      const controller = new AbortController()
      const waiting = waitForExtract('d', { signal: controller.signal })
      expect(vi.getTimerCount()).toBe(1)
      controller.abort()
      expect(await waiting).toEqual({ aborted: true })
      expect(vi.getTimerCount()).toBe(0)
      expect(api.get).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
