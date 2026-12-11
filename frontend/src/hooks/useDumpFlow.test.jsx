/* @vitest-environment jsdom */

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cases from '../../../backend/src/test/resources/dump-v2/dump-item-cases.json'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  dispatchAiUsed: vi.fn(),
  announce: vi.fn(),
}))

vi.mock('../services/api', () => ({
  default: { post: mocks.post, get: mocks.get },
  getApiErrorMessage: (error, fallback = '요청을 처리하지 못했어요.') => error?.response?.data?.error ?? fallback,
}))
vi.mock('./useAiUsage', () => ({ dispatchAiUsed: mocks.dispatchAiUsed }))
vi.mock('../utils/announce', () => ({ announce: mocks.announce }))

import useDumpFlow, { DRAFT_WRITE_DELAY_MS } from './useDumpFlow'
import { readDraft, writeDraft } from '../services/brainDumpDraft'
import { PENDING_TTL_MS, readPendingDump } from '../services/brainDumpPending'
import {
  clearResultDraft,
  readResultDraft,
  RESULT_DRAFT_PREFIX,
  writeResultDraft,
} from '../services/brainDumpResultDraft'
import { EXTRACT_POLL } from '../services/brainDumpV2'
import { BAR_TICK_MS, EXTRACT_WINDOW_MS } from '../utils/dumpFlow'
import { toClientItems } from '../utils/dumpItems'

const { mock } = cases
const ACCOUNT = 'me@example.com'
const TEXT = mock.text
const NOW = new Date(mock.now)

const classified = (over = {}) => ({
  dumpId: 'd1',
  stage: 'CLASSIFIED',
  text: TEXT,
  segments: mock.segments,
  extractAttempts: 0,
  createdAt: mock.now,
  ...over,
})
const extracted = { dumpId: 'd1', stage: 'EXTRACTED', items: mock.items, truncated: false }

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const ok = (data, status = 200) => ({ status, data })
const httpError = (status, data) => ({ response: { status, data } })

// 경로별로 응답을 줄 세운다. 줄이 비면 끝나지 않는 요청이다.
let routes
function respond(name, ...results) {
  routes[name].push(...results)
}
function next(name, arg) {
  const result = routes[name].shift()
  if (result === undefined) return new Promise(() => {})
  if (typeof result === 'function') return result(arg)
  return result instanceof Promise ? result : Promise.resolve(result)
}
// 거절은 요청 때 만든다 — 미리 만들어 두면 처리기가 붙기 전에 unhandled rejection이 된다.
const reject = (error) => () => Promise.reject(error)
const fail = (status, data) => reject(httpError(status, data))

const calls = (match) => mocks.post.mock.calls.filter(([url]) => match(url))
const createCalls = () => calls((url) => url === '/brain-dump/v2')
const extractCalls = () => calls((url) => url.endsWith('/extract'))
const confirmCalls = () => calls((url) => url.endsWith('/confirm-v2'))
const requestIds = () => createCalls().map(([, body]) => body.requestId)

const flush = () => act(async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
})

function mount(options = {}) {
  return renderHook((props) => useDumpFlow(props), {
    initialProps: { accountKey: ACCOUNT, ...options },
  })
}

async function startFlow(result, text = TEXT) {
  await act(async () => { result.current.start(text) })
  await flush()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
  routes = { create: [], extract: [], confirm: [], get: [] }
  mocks.post.mockReset().mockImplementation((url, body) => {
    if (url === '/brain-dump/v2') return next('create', body)
    if (url.endsWith('/extract')) return next('extract', url)
    if (url.endsWith('/confirm-v2')) return next('confirm', body)
    throw new Error(`unexpected POST ${url}`)
  })
  mocks.get.mockReset().mockImplementation((url) => next('get', url))
  mocks.dispatchAiUsed.mockReset()
  mocks.announce.mockReset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('진행', () => {
  it('정상_흐름_input_classifying_extracting_result', async () => {
    const create = deferred()
    const extract = deferred()
    respond('create', create.promise)
    respond('extract', extract.promise)
    const { result } = mount()
    expect(result.current.state.phase).toBe('input')

    await startFlow(result)
    expect(result.current.state).toMatchObject({ phase: 'classifying', filled: 0, label: '정리하는 중' })
    expect(result.current.state.log).toEqual([{ text: '문장을 나누는 중…', tone: 'run' }])
    expect(mocks.announce).toHaveBeenLastCalledWith('정리하는 중')

    await act(async () => { vi.advanceTimersByTime(BAR_TICK_MS.classify * 3) })
    expect(result.current.state.filled).toBe(3)
    await act(async () => { vi.advanceTimersByTime(BAR_TICK_MS.classify * 30) })
    expect(result.current.state.filled).toBe(7)

    await act(async () => { create.resolve(ok(classified(), 201)) })
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'extracting', filled: 8 })
    expect(result.current.state.log.map((line) => line.text)).toEqual([
      '문장 14개로 나눴어요', '할 일 5 · 아이디어 5 · 둘 다 1', '할 일과 아이디어를 뽑는 중…',
    ])
    expect(extractCalls().map(([url]) => url)).toEqual(['/brain-dump/d1/extract'])

    await act(async () => { vi.advanceTimersByTime(BAR_TICK_MS.extract * 2) })
    expect(result.current.state.filled).toBe(10)
    await act(async () => { vi.advanceTimersByTime(BAR_TICK_MS.extract * 60) })
    expect(result.current.state.filled).toBe(19)

    await act(async () => { extract.resolve(ok(extracted)) })
    await flush()
    const { state } = result.current
    expect(state).toMatchObject({ phase: 'result', filled: 20, warn: null, label: '정리했어요', truncated: false })
    expect(state.items).toEqual(toClientItems(mock.items, NOW))
    expect(state.log).toHaveLength(4)
    expect(mocks.announce).toHaveBeenLastCalledWith('정리했어요')
    expect(mocks.announce).toHaveBeenCalledTimes(2)
  })

  it('v2_성공하면_결과초안_쓰고_v1_지운다', async () => {
    writeDraft(ACCOUNT, TEXT)
    respond('create', ok(classified(), 201))
    const { result } = mount()

    await startFlow(result, `  ${TEXT}\n`)

    expect(createCalls()[0][1].rawText).toBe(TEXT)
    expect(readResultDraft(ACCOUNT)).toMatchObject({ dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    expect(readPendingDump(ACCOUNT)).toBeNull()
    expect(readDraft(ACCOUNT)).toBeNull()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
  })

  describe('결과 초안을 저장소에 못 쓰면', () => {
    let spy
    function blockResultDraftWrites() {
      const setItem = Storage.prototype.setItem
      spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function blockResultDraft(key, value) {
        if (key.startsWith(RESULT_DRAFT_PREFIX)) throw new DOMException('가득 참', 'QuotaExceededError')
        return setItem.call(this, key, value)
      })
    }
    afterEach(() => spy?.mockRestore())

    it('보내는_중_표식과_v1_초안을_남긴다', async () => {
      writeDraft(ACCOUNT, TEXT)
      respond('create', ok(classified(), 201))
      blockResultDraftWrites()
      const { result } = mount()

      await startFlow(result)

      expect(result.current.state.phase).toBe('extracting')
      expect(readResultDraft(ACCOUNT)).toBeNull()
      expect(readPendingDump(ACCOUNT)).toMatchObject({ requestId: requestIds()[0] })
      expect(readDraft(ACCOUNT)).toMatchObject({ rawText: TEXT })
    })

    it('이_덤프의_초안이_이미_있으면_표식과_v1_초안을_지운다', async () => {
      writeDraft(ACCOUNT, TEXT)
      respond('create', ok(classified(), 200))
      const { result } = mount()
      writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 4 })
      blockResultDraftWrites()

      await startFlow(result)

      expect(readResultDraft(ACCOUNT)).toMatchObject({ dumpId: 'd1', nextClientKey: 4 })
      expect(readPendingDump(ACCOUNT)).toBeNull()
      expect(readDraft(ACCOUNT)).toBeNull()
    })

    it('확정에_성공하면_남은_보내는_중_표식을_지운다', async () => {
      // 표식이 남으면 같은 글을 10분 안에 다시 보낼 때 이미 확정한 덤프가 말없이 돌아온다
      respond('create', ok(classified(), 201))
      respond('extract', ok(extracted))
      respond('confirm', ok({ tasks: [{}], ideas: [] }, 201))
      blockResultDraftWrites()
      const { result } = mount()
      await startFlow(result)
      expect(result.current.state.phase).toBe('result')
      expect(readPendingDump(ACCOUNT)).toMatchObject({ requestId: requestIds()[0] })

      await act(async () => { result.current.confirm() })
      await flush()

      expect(result.current.state.phase).toBe('done')
      expect(readPendingDump(ACCOUNT)).toBeNull()
    })
  })

  it('뽑기가_이미_확정된_덤프를_돌려주면_초안을_버리고_입력으로', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', ok({ ...extracted, stage: 'CONFIRMED' }))
    const { result } = mount()

    await startFlow(result)

    expect(result.current.state).toMatchObject({ phase: 'input', view: null, items: [] })
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('같은_requestId가_돌려준_200도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 200))
    const { result } = mount()
    await startFlow(result)
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
    expect(result.current.state.phase).toBe('extracting')
  })

  it('빈_글은_보내지_않는다', async () => {
    const { result } = mount()
    await startFlow(result, '  \n ')
    expect(createCalls()).toHaveLength(0)
    expect(result.current.state.phase).toBe('input')
  })

  it('정리하는_중에_다시_눌러도_요청은_한번', async () => {
    const { result } = mount()
    await act(async () => {
      result.current.start(TEXT)
      result.current.start(TEXT)
    })
    expect(createCalls()).toHaveLength(1)
  })
})

describe('실패와 다시 시도', () => {
  it('뽑기_실패_뒤_retry는_extract만', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false, error: '항목을 뽑다가 멈췄어요.' }))
    const { result } = mount()
    await startFlow(result)

    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'extract', filled: 8, warn: [9, 20], label: '정리하다 멈췄어요',
      error: { kind: 'extractFailed', attemptsLeft: 1 },
    })
    expect(result.current.state.log.at(-1)).toEqual({ text: '항목을 뽑다가 멈췄어요', tone: 'err' })

    respond('extract', ok(extracted))
    await act(async () => { result.current.retry() })
    await flush()

    expect(createCalls()).toHaveLength(1)
    expect(extractCalls()).toHaveLength(2)
    expect(result.current.state.phase).toBe('result')
  })

  it('분류_실패_뒤_retry는_같은_requestId', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }))
    const { result } = mount()
    await startFlow(result)

    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'classify', filled: 0, warn: [1, 8], error: { kind: 'timeout' },
    })
    expect(result.current.state.log).toEqual([{ text: '문장을 나누다가 멈췄어요', tone: 'err' }])

    respond('create', ok(classified(), 200))
    await act(async () => { result.current.retry() })
    await flush()

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).toBe(requestIds()[0])
    expect(result.current.state.phase).toBe('extracting')
  })

  it('분류_실패가_환불을_알리면_사용량을_새로_읽는다', async () => {
    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.error).toMatchObject({ kind: 'classifyFailed', refunded: true })
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
  })

  it('분류_한도_초과는_입력으로_돌아가고_사용량을_새로_읽는다', async () => {
    respond('create', fail(429, { code: 'AI_USAGE_LIMIT_EXCEEDED', error: '오늘 쓸 수 있는 AI 사용량을 모두 썼어요.' }))
    const { result } = mount()
    await startFlow(result)

    expect(result.current.state).toMatchObject({ phase: 'input', error: { kind: 'limit' } })
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
    expect(readPendingDump(ACCOUNT)).toBeNull()

    respond('create', ok(classified(), 201))
    await startFlow(result)
    expect(createCalls()).toHaveLength(2)
    expect(result.current.state).toMatchObject({ phase: 'extracting', error: null })
  })

  it('분류_길이_초과는_입력으로_돌아간다', async () => {
    respond('create', fail(400, { code: 'DUMP_TOO_LONG', error: '1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.' }))
    const { result } = mount()
    await startFlow(result)

    expect(result.current.state).toMatchObject({ phase: 'input', error: { kind: 'tooLong' } })
    expect(mocks.dispatchAiUsed).not.toHaveBeenCalled()
  })

  it('글을_고치면_새_requestId', async () => {
    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }), fail(502, { code: 'AI_CLASSIFY_FAILED' }))
    const { result } = mount()
    await startFlow(result)
    await startFlow(result, `${TEXT} 하나 더`)

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).not.toBe(requestIds()[0])
    expect(createCalls()[1][1].rawText).toBe(`${TEXT} 하나 더`)
  })

  it('분류_실패_뒤_같은_글로_다시_누르면_같은_requestId', async () => {
    respond('create', reject({ code: 'ERR_NETWORK' }), ok(classified(), 200))
    const { result } = mount()
    await startFlow(result)
    await startFlow(result, `${TEXT}  `)

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).toBe(requestIds()[0])
  })

  it('requestId가_10분을_넘겨_쓰였으면_다시_시도는_새_id', async () => {
    respond('create', fail(409, { code: 'REQUEST_ID_REUSED' }), ok(classified(), 201))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.error.kind).toBe('requestIdReused')

    await act(async () => { result.current.retry() })
    await flush()

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).not.toBe(requestIds()[0])
    expect(result.current.state.phase).toBe('extracting')
  })

  it('두번째_실패는_refunded와_dispatchAiUsed', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false }))
    const { result } = mount()
    await startFlow(result)
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(1)

    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 0, refunded: true }))
    await act(async () => { result.current.retry() })
    await flush()

    expect(result.current.state).toMatchObject({ phase: 'refunded', warn: [1, 20], filled: 0, log: [] })
    expect(result.current.state.view.text).toBe(TEXT)
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(2)
  })

  it('시도를_다_쓴_410도_refunded', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.phase).toBe('refunded')
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(2)
  })

  it('뽑기_중_24시간_410은_expired', async () => {
    respond('create', ok(classified(), 200))
    respond('extract', fail(410, { code: 'DUMP_EXPIRED' }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state).toMatchObject({ phase: 'expired', warn: [1, 20] })
  })

  it('restartFresh는_새_requestId', async () => {
    respond('create', ok(classified(), 201), ok(classified({ dumpId: 'd2' }), 201))
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.phase).toBe('refunded')

    await act(async () => { result.current.restartFresh(TEXT) })
    await flush()

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).not.toBe(requestIds()[0])
    expect(createCalls()[1][1].rawText).toBe(TEXT)
    expect(result.current.state.phase).toBe('extracting')
    expect(readResultDraft(ACCOUNT).dumpId).toBe('d2')
  })

  it('처음부터_다시_중_새로고침해도_같은_글은_같은_requestId', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }))
    const first = mount()
    await startFlow(first.result)
    expect(first.result.current.state.phase).toBe('refunded')
    await act(async () => { first.result.current.restartFresh(TEXT) })
    await flush()
    first.unmount()

    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })))
    const second = mount()
    await flush()
    expect(second.result.current.state.phase).toBe('refunded')
    await act(async () => { second.result.current.restartFresh(TEXT) })
    await flush()

    expect(requestIds()).toHaveLength(3)
    expect(requestIds()[1]).not.toBe(requestIds()[0])
    expect(requestIds()[2]).toBe(requestIds()[1])
  })

  it('다시_시도를_연달아_눌러도_요청은_한번', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false }))
    const { result } = mount()
    await startFlow(result)
    await act(async () => {
      result.current.retry()
      result.current.retry()
    })
    expect(extractCalls()).toHaveLength(2)
  })

  it('분류_실패_뒤_다시_시도를_연달아_눌러도_v2는_한번', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }))
    const { result } = mount()
    await startFlow(result)
    await act(async () => {
      result.current.retry()
      result.current.retry()
    })
    expect(createCalls()).toHaveLength(2)
  })
})

describe('새로고침 뒤 같은 requestId(보내는 중 표식)', () => {
  async function sendAndLeave(text = TEXT) {
    const first = mount()
    await startFlow(first.result, text)
    first.unmount()
  }

  it('10분_안에_같은_글로_다시_보내면_같은_requestId', async () => {
    await sendAndLeave()
    expect(readPendingDump(ACCOUNT)).toMatchObject({ requestId: requestIds()[0], startedAt: NOW.getTime() })

    vi.setSystemTime(NOW.getTime() + PENDING_TTL_MS - 1000)
    respond('create', ok(classified(), 200))
    const { result } = mount()
    await startFlow(result, `${TEXT}\n`)

    expect(requestIds()).toHaveLength(2)
    expect(requestIds()[1]).toBe(requestIds()[0])
    expect(result.current.state.phase).toBe('extracting')
    expect(readPendingDump(ACCOUNT)).toBeNull()
  })

  it('글이_다르면_새_requestId', async () => {
    await sendAndLeave()
    const { result } = mount()
    await startFlow(result, `${TEXT} 하나 더`)

    expect(requestIds()[1]).not.toBe(requestIds()[0])
    expect(readPendingDump(ACCOUNT).requestId).toBe(requestIds()[1])
  })

  it('10분이_지난_표식은_쓰지_않는다', async () => {
    await sendAndLeave()
    vi.setSystemTime(NOW.getTime() + PENDING_TTL_MS + 1000)
    const { result } = mount()
    await startFlow(result)

    expect(requestIds()[1]).not.toBe(requestIds()[0])
  })

  it('표식이_있어도_REQUEST_ID_REUSED면_새_id로_다시_보낸다', async () => {
    await sendAndLeave()
    respond('create', fail(409, { code: 'REQUEST_ID_REUSED' }), ok(classified(), 201))
    const { result } = mount()
    await startFlow(result)
    expect(requestIds()[1]).toBe(requestIds()[0])
    expect(result.current.state.error.kind).toBe('requestIdReused')

    await act(async () => { result.current.retry() })
    await flush()

    expect(requestIds()).toHaveLength(3)
    expect(requestIds()[2]).not.toBe(requestIds()[0])
    expect(result.current.state.phase).toBe('extracting')
  })

  it('시간_초과는_표식을_남기고_서버가_답한_실패는_지운다', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }), fail(504, {}))
    const { result } = mount()
    await startFlow(result)
    expect(readPendingDump(ACCOUNT)?.requestId).toBe(requestIds()[0])
    await act(async () => { result.current.retry() })
    await flush()
    expect(readPendingDump(ACCOUNT)?.requestId).toBe(requestIds()[0])

    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }))
    await act(async () => { result.current.retry() })
    await flush()
    expect(readPendingDump(ACCOUNT)).toBeNull()
  })

  it('다시_보내도_표식의_시작_시각은_처음_보낸_때다', async () => {
    respond('create', reject({ code: 'ERR_NETWORK' }))
    const { result } = mount()
    await startFlow(result)
    vi.setSystemTime(NOW.getTime() + 60_000)
    await act(async () => { result.current.retry() })
    await flush()
    expect(readPendingDump(ACCOUNT).startedAt).toBe(NOW.getTime())
  })
})

describe('다른 요청이 뽑는 중(409)', () => {
  it('409면_GET으로_기다린다', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }))
    respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })), ok({ ...classified(), ...extracted }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.phase).toBe('extracting')
    expect(mocks.get).not.toHaveBeenCalled()

    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs) })
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(result.current.state.phase).toBe('extracting')

    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs) })
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect(mocks.get.mock.calls[0][0]).toBe('/brain-dump/d1')
    expect(result.current.state.phase).toBe('result')
    expect(result.current.state.items).toHaveLength(mock.items.length)
  })

  it('기다리다_두번째_실패를_보면_refunded와_dispatchAiUsed', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }))
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })))
    const { result } = mount()
    await startFlow(result)
    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs) })
    await flush()

    expect(result.current.state.phase).toBe('refunded')
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(2)
  })

  it('기다리다_첫_실패를_보면_다시_시도_1번_남음', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }))
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })))
    const { result } = mount()
    await startFlow(result)
    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs) })
    await flush()

    expect(result.current.state).toMatchObject({ phase: 'error', failedStage: 'extract', error: { attemptsLeft: 1 } })
  })
})

describe('복원', () => {
  const draftOf = (over = {}) => ({ dumpId: 'd1', edits: {}, added: [], nextClientKey: 1, ...over })

  it('복원_EXTRACTED는_편집을_덮고_지난마감_수를_알린다', async () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0)
    vi.setSystemTime(restoredAt)
    const base = toClientItems(mock.items, restoredAt)
    const edited = { ...base.find((item) => item.key === 'i10'), selected: false }
    const rescued = {
      key: 'c1', kind: 'IDEA', sourceSegments: [2], selected: true, task: null,
      idea: { title: '아 졸려', content: '', category: 'OTHER', parentKey: null },
    }
    writeResultDraft(ACCOUNT, draftOf({ edits: { i10: edited }, added: [rescued], nextClientKey: 2 }))
    respond('get', ok({ ...classified(), ...extracted }))

    const { result } = mount()
    expect(result.current.state.phase).toBe('restoring')
    await flush()

    const { state } = result.current
    expect(state.phase).toBe('result')
    expect(state.restoredCleared).toBe(2)
    expect(state.nextClientKey).toBe(2)
    expect(state.items.map((item) => item.key)).toEqual(['i1', 'c1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i10'])
    expect(state.items.find((item) => item.key === 'i10').selected).toBe(false)
    expect(state.items.find((item) => item.key === 'i8').task).toMatchObject({ deadlineMode: 'NONE', deadline: null })
    expect(state.items.find((item) => item.key === 'i1').task.deadline).toBe('2026-12-11T10:00:00')
    expect(extractCalls()).toHaveLength(0)
    expect(mocks.get.mock.calls[0][0]).toBe('/brain-dump/d1')
  })

  it('nextClientKey는_복원된_c_키를_다시_쓰지_않는다', async () => {
    const rescued = {
      key: 'c3', kind: 'IDEA', sourceSegments: [12], selected: true, task: null,
      idea: { title: '요즘 왜 이렇게 피곤하지', content: '', category: 'OTHER', parentKey: null },
    }
    writeResultDraft(ACCOUNT, draftOf({ added: [rescued], nextClientKey: 1 }))
    respond('get', ok({ ...classified(), ...extracted }))
    const { result } = mount()
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'result', nextClientKey: 4 })
  })

  it('새로_뽑은_결과의_nextClientKey는_1', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', ok(extracted))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state).toMatchObject({ phase: 'result', nextClientKey: 1, restoredCleared: 0 })
  })

  describe('복원해_이어_뽑은_오래된_덤프도_지난_마감을_비운다', () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0)
    const expectCleared = (state) => {
      expect(state).toMatchObject({ phase: 'result', restoredCleared: 2 })
      expect(state.items.find((item) => item.key === 'i8').task).toMatchObject({ deadlineMode: 'NONE', deadline: null })
      expect(state.items.find((item) => item.key === 'i1').task.deadline).toBe('2026-12-11T10:00:00')
    }

    it('EXTRACTING을_이어_뽑을_때', async () => {
      vi.setSystemTime(restoredAt)
      writeResultDraft(ACCOUNT, draftOf())
      respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })))
      respond('extract', ok(extracted))
      const { result } = mount()
      await flush()
      expectCleared(result.current.state)
    })

    it('EXTRACT_FAILED를_다시_시도할_때', async () => {
      vi.setSystemTime(restoredAt)
      writeResultDraft(ACCOUNT, draftOf())
      respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })))
      const { result } = mount()
      await flush()
      respond('extract', ok(extracted))
      await act(async () => { result.current.retry() })
      await flush()
      expectCleared(result.current.state)
    })
  })

  it('복원_CONFIRMED는_초안을_지우고_input', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', ok({ ...classified(), ...extracted, stage: 'CONFIRMED' }))
    const { result } = mount()
    await flush()
    expect(result.current.state.phase).toBe('input')
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it.each([[404, 'NOT_FOUND'], [403, 'FORBIDDEN']])('복원_%s는_초안을_지우고_input', async (status, code) => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', fail(status, { code }))
    const { result } = mount()
    await flush()
    expect(result.current.state.phase).toBe('input')
    expect(result.current.state.restoreNotice).toBe('정리 결과를 찾을 수 없어요. 새로 적어 주세요.')
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('복원_중_연결이_끊기면_input이고_초안은_남긴다', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', reject({ code: 'ERR_NETWORK' }))
    const { result } = mount()
    await flush()
    expect(result.current.state.phase).toBe('input')
    expect(result.current.state.restoreNotice).toBe('정리 결과를 불러오지 못했어요. 잠시 후 다시 열어 주세요.')
    expect(readResultDraft(ACCOUNT)).not.toBeNull()
  })

  it('복원_24시간_지남은_expired', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    vi.setSystemTime(NOW.getTime() + EXTRACT_WINDOW_MS + 60_000)
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })))
    const { result } = mount()
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'expired', warn: [1, 20] })
    expect(result.current.state.view.text).toBe(TEXT)
    expect(extractCalls()).toHaveLength(0)
  })

  it('복원_CLASSIFIED와_EXTRACTING은_뽑기를_이어간다', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })))
    respond('extract', ok(extracted))
    const { result } = mount()
    await flush()
    expect(extractCalls()).toHaveLength(1)
    expect(createCalls()).toHaveLength(0)
    expect(result.current.state.phase).toBe('result')
  })

  it('복원_EXTRACT_FAILED_1회는_다시_시도_화면이고_스스로_뽑지_않는다', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })))
    const { result } = mount()
    await flush()
    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'extract', warn: [9, 20], filled: 8, error: { kind: 'extractFailed', attemptsLeft: 1 },
    })
    expect(extractCalls()).toHaveLength(0)

    respond('extract', ok(extracted))
    await act(async () => { result.current.retry() })
    await flush()
    expect(extractCalls()).toHaveLength(1)
    expect(result.current.state.phase).toBe('result')
  })

  it('복원_시도_2는_refunded와_dispatchAiUsed', async () => {
    writeResultDraft(ACCOUNT, draftOf())
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })))
    const { result } = mount()
    await flush()
    expect(result.current.state.phase).toBe('refunded')
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
    expect(readResultDraft(ACCOUNT)).not.toBeNull()
  })

  it('계정이_바뀌면_그_계정의_초안으로_다시_복원한다', async () => {
    writeResultDraft('other@example.com', draftOf({ dumpId: 'd9' }))
    const { result, rerender } = mount()
    expect(result.current.state.phase).toBe('input')

    respond('get', ok({ ...classified({ dumpId: 'd9' }), ...extracted, dumpId: 'd9' }))
    rerender({ accountKey: 'other@example.com' })
    await flush()
    expect(mocks.get.mock.calls[0][0]).toBe('/brain-dump/d9')
    expect(result.current.state.phase).toBe('result')
  })
})

describe('확정', () => {
  async function toResult() {
    respond('create', ok(classified(), 201))
    respond('extract', ok(extracted))
    const view = mount()
    await startFlow(view.result)
    expect(view.result.current.state.phase).toBe('result')
    return view
  }

  it('확정_두번_눌러도_요청_한번', async () => {
    const { result } = await toResult()
    const confirm = deferred()
    respond('confirm', confirm.promise)

    await act(async () => {
      result.current.confirm()
      result.current.confirm()
    })
    expect(result.current.state.phase).toBe('confirming')
    expect(confirmCalls()).toHaveLength(1)

    await act(async () => { confirm.resolve(ok({ tasks: [{}, {}], ideas: [{}] }, 201)) })
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'done', done: { tasks: 2, ideas: 1 } })
    expect(readResultDraft(ACCOUNT)).toBeNull()
    expect(confirmCalls()).toHaveLength(1)
  })

  it('확정_본문은_고른_항목만', async () => {
    const { result } = await toResult()
    respond('confirm', ok({ tasks: [], ideas: [] }, 201))
    await act(async () => {
      result.current.setItems((items) => items.map((item) => (item.key === 'i2' ? { ...item, selected: false } : item)))
    })
    await act(async () => { result.current.confirm() })
    await flush()

    const [url, body] = confirmCalls()[0]
    expect(url).toBe('/brain-dump/d1/confirm-v2')
    expect(body.items.map((item) => item.key)).not.toContain('i2')
    expect(body.items).toHaveLength(mock.items.length - 1)
  })

  it('alreadyConfirmed는_done', async () => {
    const { result } = await toResult()
    respond('confirm', fail(409, { code: 'DUMP_ALREADY_CONFIRMED' }))
    await act(async () => {
      result.current.setItems((items) => items.map((item) => (item.key === 'i10' ? { ...item, selected: false } : item)))
    })
    await act(async () => { result.current.confirm() })
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'done', done: { tasks: 5, ideas: 5 } })
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('항목_검증_실패는_result와_itemKey', async () => {
    const { result } = await toResult()
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i8', field: 'task.deadline', error: '마감일시는 현재 시간 이후로 설정해야 합니다.' }))
    await act(async () => { result.current.confirm() })
    await flush()
    expect(result.current.state).toMatchObject({
      phase: 'result', error: { kind: 'itemInvalid', itemKey: 'i8', field: 'task.deadline' },
    })
    expect(readResultDraft(ACCOUNT)).not.toBeNull()
  })
})

describe('결과 편집 임시 저장', () => {
  const rescued = (n, segment) => ({
    key: `c${n}`, kind: 'IDEA', sourceSegments: [segment], selected: true, task: null,
    idea: { title: '아 졸려', content: '', category: 'OTHER', parentKey: null },
  })
  const retitle = (key, title) => (items) => items.map((item) => (
    item.key === key ? { ...item, task: { ...item.task, title } } : item
  ))

  async function toResult() {
    respond('create', ok(classified(), 201))
    respond('extract', ok(extracted))
    const view = mount()
    await startFlow(view.result)
    expect(view.result.current.state.phase).toBe('result')
    return view
  }

  it('편집은_400ms_모아_한_번에_쓴다', async () => {
    const { result } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '안건 1')) })
    await act(async () => { vi.advanceTimersByTime(200) })
    await act(async () => { result.current.setItems(retitle('i1', '안건 2')) })
    await act(async () => { vi.advanceTimersByTime(399) })
    expect(readResultDraft(ACCOUNT).edits).toEqual({})

    await act(async () => { vi.advanceTimersByTime(1) })
    const draft = readResultDraft(ACCOUNT)
    expect(draft.dumpId).toBe('d1')
    expect(draft.edits.i1.task.title).toBe('안건 2')
    expect(Object.keys(draft.edits)).toEqual(mock.items.map((item) => item.key))
    expect(draft.added).toEqual([])
  })

  it('구제_항목은_added에_가고_nextClientKey가_넘어간다', async () => {
    const { result } = await toResult()
    expect(result.current.state.nextClientKey).toBe(1)
    await act(async () => { result.current.setItems((items) => [...items, rescued(1, 2)]) })
    expect(result.current.state.nextClientKey).toBe(2)
    await act(async () => { result.current.setItems((items) => [...items, rescued(2, 12)]) })
    expect(result.current.state.nextClientKey).toBe(3)

    await act(async () => { vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS) })
    const draft = readResultDraft(ACCOUNT)
    expect(draft.added.map((item) => item.key)).toEqual(['c1', 'c2'])
    expect(draft.nextClientKey).toBe(3)
    expect(draft.edits.c1).toBeUndefined()
  })

  it('복원으로_비운_지난_마감은_편집_없이도_곧바로_남아_알림이_되풀이되지_않는다', async () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0)
    vi.setSystemTime(restoredAt)
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    respond('get', ok({ ...classified(), ...extracted }), ok({ ...classified(), ...extracted }))
    const first = mount()
    await flush()
    expect(first.result.current.state.restoredCleared).toBe(2)
    expect(readResultDraft(ACCOUNT).edits.i8.task).toMatchObject({ deadlineMode: 'NONE', deadline: null })
    first.unmount()

    const second = mount()
    await flush()
    expect(second.result.current.state).toMatchObject({ phase: 'result', restoredCleared: 0 })
  })

  it('버린_뒤에는_모아_둔_편집을_쓰지_않는다', async () => {
    const { result } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '버릴 편집')) })
    await act(async () => { result.current.reset() })
    await act(async () => { vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS * 2) })
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('화면을_떠나면_모아_둔_편집을_바로_쓴다', async () => {
    const { result, unmount } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '떠나기 직전 편집')) })
    unmount()
    expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('떠나기 직전 편집')
  })

  it('페이지가_닫히거나_숨으면_모아_둔_편집을_바로_쓴다', async () => {
    const { result } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '닫기 직전')) })
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('닫기 직전')

    await act(async () => { result.current.setItems(retitle('i1', '숨기 직전')) })
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('닫기 직전')
    visibility.mockReturnValue('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('숨기 직전')
    visibility.mockRestore()
  })

  it('로그아웃이_지운_초안은_모아_둔_편집이_되살리지_않는다', async () => {
    const { result, unmount } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '로그아웃 직전')) })
    clearResultDraft(ACCOUNT)
    await act(async () => { vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS) })
    expect(readResultDraft(ACCOUNT)).toBeNull()

    await act(async () => { result.current.setItems(retitle('i1', '한 번 더')) })
    unmount()
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('다른_덤프의_초안은_덮어쓰지_않는다', async () => {
    const { result } = await toResult()
    await act(async () => { result.current.setItems(retitle('i1', '이 덤프 편집')) })
    writeResultDraft(ACCOUNT, { dumpId: 'other', edits: {}, added: [], nextClientKey: 1 })
    await act(async () => { vi.advanceTimersByTime(DRAFT_WRITE_DELAY_MS) })
    expect(readResultDraft(ACCOUNT).dumpId).toBe('other')
  })

  it('확정이_실패해도_방금_편집은_초안에_남는다', async () => {
    const { result } = await toResult()
    respond('confirm', reject({ code: 'ERR_NETWORK' }))
    await act(async () => { result.current.setItems(retitle('i1', '확정 직전 편집')) })
    await act(async () => { result.current.confirm() })
    await flush()
    expect(result.current.state).toMatchObject({ phase: 'result', error: { kind: 'network' } })
    expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('확정 직전 편집')
  })
})

describe('정리와 버리기', () => {
  it('reset은_결과_초안을_지우고_input', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', ok(extracted))
    const { result } = mount()
    await startFlow(result)
    await act(async () => { result.current.reset() })
    expect(result.current.state.phase).toBe('input')
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('언마운트_뒤_늦은_응답은_무시', async () => {
    const create = deferred()
    respond('create', create.promise)
    const { result, unmount } = mount()
    await startFlow(result)
    unmount()

    await act(async () => { create.resolve(ok(classified(), 201)) })
    await flush()

    expect(extractCalls()).toHaveLength(0)
    expect(readResultDraft(ACCOUNT)).toBeNull()
    // jsdom은 localStorage를 쓸 때마다 storage 이벤트용 0ms 타이머를 건다. 그것만 흘려보내고 막대 타이머가 남았는지 센다.
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('언마운트_뒤_늦은_성공은_보내는_중_표식을_남긴다', async () => {
    const create = deferred()
    respond('create', create.promise)
    const { result, unmount } = mount()
    await startFlow(result)
    unmount()

    await act(async () => { create.resolve(ok(classified(), 201)) })
    await flush()

    expect(readPendingDump(ACCOUNT)).toMatchObject({ requestId: requestIds()[0] })
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
  })

  it('언마운트_뒤_온_뽑기_환불도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 201))
    const extract = deferred()
    respond('extract', extract.promise)
    const { result, unmount } = mount()
    await startFlow(result)
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(1)
    unmount()

    await act(async () => { extract.reject(httpError(410, { code: 'EXTRACT_EXHAUSTED', refunded: true })) })
    await flush()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(2)
  })

  it('언마운트_뒤_온_분류_환불도_사용량을_새로_읽는다', async () => {
    const create = deferred()
    respond('create', create.promise)
    const { result, unmount } = mount()
    await startFlow(result)
    unmount()

    await act(async () => { create.reject(httpError(502, { code: 'AI_CLASSIFY_FAILED', refunded: true })) })
    await flush()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
  })

  it('화면을_떠난_뒤_기다리다_본_환불도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }))
    const get = deferred()
    respond('get', get.promise)
    const { result, rerender } = mount()
    await startFlow(result)
    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs) })
    await flush()
    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(1)

    rerender({ accountKey: 'other@example.com' })
    await act(async () => { get.resolve(ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true }))) })
    await flush()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledTimes(2)
    expect(result.current.state.phase).toBe('input')
  })

  it('기다리는_중_reset은_대기를_멈추고_타이머를_남기지_않는다', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }))
    const { result } = mount()
    await startFlow(result)
    expect(result.current.state.phase).toBe('extracting')

    await act(async () => { result.current.reset() })
    await flush()
    await act(async () => { vi.advanceTimersByTime(EXTRACT_POLL.intervalMs * 3) })
    await flush()

    expect(mocks.get).not.toHaveBeenCalled()
    expect(result.current.state.phase).toBe('input')
    expect(result.current.state.error).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
