/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import cases from '../../../backend/src/test/resources/dump-v2/dump-item-cases.json'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  dispatchAiUsed: vi.fn(),
  announce: vi.fn(),
  user: null,
  aiUsage: null,
}))

vi.mock('../services/api', () => ({
  default: { post: mocks.post, get: mocks.get },
  getApiErrorMessage: (error, fallback = '요청을 처리하지 못했어요.') => error?.response?.data?.error ?? fallback,
}))
vi.mock('../hooks/useAiUsage', () => ({ default: () => mocks.aiUsage, dispatchAiUsed: mocks.dispatchAiUsed }))
vi.mock('../utils/announce', () => ({ announce: mocks.announce }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))

import BrainDumpPage from './BrainDumpPage'
import { readDraft, writeDraft } from '../services/brainDumpDraft'
import { readPendingDump, textHash, writePendingDump } from '../services/brainDumpPending'
import { readResultDraft, writeResultDraft } from '../services/brainDumpResultDraft'
import { PLANET_SPRITES, spriteFor } from '../shop/registry'
import { BAR_TICK_MS, EXTRACT_WINDOW_MS } from '../utils/dumpFlow'
import { toClientItems, toConfirmItems, todayDeadline } from '../utils/dumpItems'

const { mock } = cases
const ACCOUNT = 'a@example.com'
const TEXT = mock.text
const NOW = new Date(mock.now)
const HINT = '할 일과 아이디어로 나뉘어 정리되며, 결과 화면에서 항목마다 바꿀 수 있어요.'
const OVER_NOTICE = '1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.'
const PLACEHOLDER = [
  '떠오르는 대로 적어 보세요.',
  '',
  '예)',
  '내일 오전까지 기획서 초안 보내기',
  '금요일에 엄마 생신 선물 사기',
  '주말에 대청소',
  '여행 사진으로 블로그 연재를 해 보면 어떨까',
].join('\n')

const classified = (over = {}) => ({
  dumpId: 'd1',
  stage: 'CLASSIFIED',
  text: TEXT,
  segments: mock.segments,
  extractAttempts: 0,
  createdAt: mock.now,
  ...over,
})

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
function next(name) {
  const result = routes[name].shift()
  if (result === undefined) return new Promise(() => {})
  if (typeof result === 'function') return result()
  return result instanceof Promise ? result : Promise.resolve(result)
}
// 거절은 요청 때 만든다 — 미리 만들어 두면 처리기가 붙기 전에 unhandled rejection이 된다.
const fail = (status, data) => () => Promise.reject(httpError(status, data))

const calls = (match) => mocks.post.mock.calls.filter(([url]) => match(url))
const createCalls = () => calls((url) => url === '/brain-dump/v2')
const extractCalls = () => calls((url) => url.endsWith('/extract'))

const flush = () => act(async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
})

function page() {
  return (
    <MemoryRouter initialEntries={['/brain-dump']}>
      <Routes>
        <Route path="/brain-dump" element={<BrainDumpPage />} />
      </Routes>
    </MemoryRouter>
  )
}
const renderPage = () => render(page())

const input = () => screen.getByRole('textbox', { name: '브레인덤프' })
const type = (value) => fireEvent.change(input(), { target: { value } })
const goButton = () => screen.getByRole('button', { name: /^정리하기/ })
const heading = () => screen.getByRole('heading', { name: '브레인덤프', level: 1 })
const bar = () => screen.getByRole('progressbar')
const cellsWith = (attr) => Array.from(bar().children).flatMap((cell, i) => (cell.hasAttribute(attr) ? [i + 1] : []))
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const logLines = () => within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.textContent)
const stage = (container) => container.querySelector('.dump-pstage')

async function submit(text = TEXT) {
  type(text)
  fireEvent.click(goButton())
  await flush()
}

beforeAll(() => {
  // jsdom은 dialog의 showModal/close를 구현하지 않는다
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open') }
  }
})

beforeEach(() => {
  // 흐름이 만료 판정·임시 저장에 쓰는 시계만 고정한다. 타이머는 진짜라 waitFor가 돈다.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  routes = { create: [], extract: [], get: [], confirm: [] }
  mocks.post.mockReset().mockImplementation((url) => {
    if (url === '/brain-dump/v2') return next('create')
    if (url.endsWith('/extract')) return next('extract')
    if (url.endsWith('/confirm-v2')) return next('confirm')
    throw new Error(`unexpected POST ${url}`)
  })
  mocks.get.mockReset().mockImplementation(() => next('get'))
  mocks.dispatchAiUsed.mockReset()
  mocks.announce.mockReset()
  mocks.user = { email: ACCOUNT, equipments: {} }
  mocks.aiUsage = {
    usage: { used: 32, remaining: 68, limit: 100 },
    loading: false,
    refresh: vi.fn(),
    hasEnough: vi.fn((cost) => cost <= 68),
  }
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('입력', () => {
  it('입력_칸_이름은_브레인덤프이고_화면에_쏟아내기가_없다', () => {
    renderPage()
    expect(input()).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('쏟아내기')
    expect(document.querySelectorAll('label')).toHaveLength(0)
    for (const el of document.querySelectorAll('[aria-label]')) expect(el.getAttribute('aria-label')).not.toContain('쏟아내기')
  })

  it('placeholder가_예시_네_줄을_담는다', () => {
    renderPage()
    expect(input()).toHaveAttribute('placeholder', PLACEHOLDER)
  })

  it('정리하기_버튼은_px-btn-lg이고_이름에_5점이_있다', () => {
    renderPage()
    const button = goButton()
    expect(button).toHaveClass('px-btn', 'px-btn-lg')
    expect(button).toHaveAccessibleName('정리하기, AI 5점 사용')
    expect(button).toHaveTextContent(/^정리하기5점$/)
    const cost = within(button).getByText('5점')
    expect(cost).toHaveAttribute('aria-hidden', 'true')
    expect(cost).toHaveClass('text-xs', 'gap-1')
    const icons = button.querySelectorAll('svg')
    expect(icons).toHaveLength(1)
    expect(icons[0]).toHaveAttribute('viewBox', '0 0 16 16')
    expect(icons[0]).toHaveAttribute('width', '16')
  })

  it('글자_수는_안내_줄_오른쪽_끝이고_정리하기는_그_아래_줄이다', () => {
    renderPage()
    const count = screen.getByText('0/1,500')
    const hint = screen.getByText(HINT)
    expect(count.parentElement).toBe(hint.parentElement)
    expect(count.parentElement.lastElementChild).toBe(count)
    expect(count.parentElement).not.toContainElement(goButton())
    expect(count.parentElement.compareDocumentPosition(goButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('입력칸에_maxLength가_없고_글자수_n/1,500', () => {
    renderPage()
    expect(input()).not.toHaveAttribute('maxlength')
    expect(screen.getByText('0/1,500')).toBeInTheDocument()

    type('  할 일 세 개 \n')
    expect(screen.getByText('7/1,500')).toBeInTheDocument()

    type('가'.repeat(1234))
    expect(screen.getByText('1,234/1,500')).toBeInTheDocument()
  })

  it('1501자면_버튼이_막히고_한도문구가_alert', () => {
    renderPage()
    const box = input()
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 2400 })
    type('가'.repeat(1501))

    expect(goButton()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent(OVER_NOTICE)
    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
    expect(screen.getByText('1,501/1,500')).toHaveClass('is-over')
    expect(box).toHaveValue('가'.repeat(1501))
    expect(box.scrollTop).toBe(2400)
    fireEvent.click(goButton())
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('정확히_1500자면_버튼이_열린다', () => {
    renderPage()
    type(`  ${'가'.repeat(1500)}\n `)
    expect(screen.getByText('1,500/1,500')).not.toHaveClass('is-over')
    expect(goButton()).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('비용은_5점_버튼은_정리하기', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('브레인덤프')
    expect(screen.getByText('5점')).toBeInTheDocument()
    expect(goButton()).toBeDisabled()
    type('   \n')
    expect(goButton()).toBeDisabled()
    type(TEXT)
    expect(goButton()).toBeEnabled()
  })

  it('점수가_모자라면_버튼을_막고_안내한다', () => {
    mocks.aiUsage = { ...mocks.aiUsage, usage: { used: 96, remaining: 4, limit: 100 }, hasEnough: vi.fn(() => false) }
    renderPage()
    type(TEXT)
    expect(goButton()).toBeDisabled()
    expect(screen.getByText('사용 가능 횟수를 모두 사용했어요.')).toBeInTheDocument()
    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  })

  it('v1_초안_복원과_3000자_넘는_글은_저장하지_않는다', () => {
    writeDraft(ACCOUNT, '  복구할 원문\n')
    renderPage()
    expect(input()).toHaveValue('  복구할 원문\n')

    type('새 원문')
    expect(readDraft(ACCOUNT).rawText).toBe('새 원문')
    type('가'.repeat(3001))
    expect(readDraft(ACCOUNT).rawText).toBe('새 원문')
    type('가'.repeat(3000))
    expect(readDraft(ACCOUNT).rawText).toBe('가'.repeat(3000))
  })

  it('보내기_전에_보낼_글을_v1_초안에_남겨_새로고침_뒤_같은_requestId로_보낸다', async () => {
    const spaced = `${' '.repeat(2000)}${'가'.repeat(1400)}`
    const first = renderPage()
    await submit(spaced)
    expect(readDraft(ACCOUNT).rawText).toBe('가'.repeat(1400))
    first.unmount()

    renderPage()
    expect(input()).toHaveValue('가'.repeat(1400))
    fireEvent.click(goButton())
    await flush()
    const ids = createCalls().map(([, body]) => body.requestId)
    expect(ids).toHaveLength(2)
    expect(ids[1]).toBe(ids[0])
    expect(readPendingDump(ACCOUNT).requestId).toBe(ids[0])
  })
})

describe('처리', () => {
  it('처리중_행성_라벨_막대_로그', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const create = deferred()
    respond('create', create.promise)
    const { container } = renderPage()
    await submit(`  ${TEXT}\n`)

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(stage(container)).toHaveClass('is-run')
    expect(screen.getByText('정리하는 중')).toBeInTheDocument()
    expect(bar()).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByRole('list')).not.toHaveAttribute('aria-live')
    expect(logLines()).toEqual(['문장을 나누는 중…'])
    expect(mocks.announce).toHaveBeenCalledWith('정리하는 중')
    expect(createCalls()[0][1]).toEqual({ rawText: TEXT, requestId: expect.any(String) })

    await act(async () => { vi.advanceTimersByTime(BAR_TICK_MS.classify) })
    expect(bar()).toHaveAttribute('aria-valuenow', '1')
    expect(cellsWith('data-head')).toEqual([1])

    await act(async () => { create.resolve(ok(classified(), 201)) })
    await flush()
    expect(bar()).toHaveAttribute('aria-valuenow', '8')
    expect(logLines()).toEqual(['문장 14개로 나눴어요', '할 일 5 · 아이디어 5 · 둘 다 1', '할 일과 아이디어를 뽑는 중…'])
    expect(stage(container)).toHaveClass('is-run')
  })

  it('정리하기를_누르면_사라진_단추_대신_제목으로_포커스를_옮긴다', async () => {
    renderPage()
    type(TEXT)
    goButton().focus()
    fireEvent.click(goButton())
    await waitFor(() => expect(heading()).toHaveFocus())
  })
})

describe('오류', () => {
  it('뽑기_실패는_9~20_경고와_다시시도_1번_남음', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false, error: '항목을 뽑다가 멈췄어요.' }))
    renderPage()
    await submit()

    expect(screen.getByText('정리하다 멈췄어요')).toBeInTheDocument()
    expect(cellsWith('data-on')).toEqual(range(1, 8))
    expect(cellsWith('data-warn')).toEqual(range(9, 20))
    expect(logLines().at(-1)).toBe('항목을 뽑다가 멈췄어요')
    expect(screen.getByRole('alert')).toHaveTextContent('다시 시도해도 점수는 그대로예요.')

    const retry = screen.getByRole('button', { name: '다시 시도 (1번 남음)' })
    retry.focus()
    fireEvent.click(retry)
    await flush()
    expect(extractCalls()).toHaveLength(2)
    expect(createCalls()).toHaveLength(1)
    expect(screen.getByText('정리하는 중')).toBeInTheDocument()
    await waitFor(() => expect(heading()).toHaveFocus())
  })

  it('분류_실패_환불이면_점수는_돌려드렸어요', async () => {
    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true, error: '문장을 나누다가 멈췄어요. 점수는 돌려드렸어요.' }))
    renderPage()
    await submit()

    expect(cellsWith('data-warn')).toEqual(range(1, 8))
    expect(cellsWith('data-on')).toEqual([])
    expect(logLines()).toEqual(['문장을 나누다가 멈췄어요'])
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent('점수는 돌려드렸어요.')
    expect(screen.queryByText('다시 시도해도 점수는 그대로예요.')).not.toBeInTheDocument()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()
  })

  it('분류가_환불_없이_끊기면_안내_없이_다시_시도', async () => {
    respond('create', () => Promise.reject({ code: 'ECONNABORTED' }))
    renderPage()
    await submit()

    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
    expect(screen.queryByText('점수는 돌려드렸어요.')).not.toBeInTheDocument()
    expect(screen.queryByText('다시 시도해도 점수는 그대로예요.')).not.toBeInTheDocument()
  })

  it('서버가_까닭을_답한_분류_실패는_그_문구를_안내한다', async () => {
    respond('create', fail(409, { code: 'REQUEST_ID_REUSED', error: '이미 쓴 요청이에요. 새로 쏟아내 주세요.' }))
    renderPage()
    await submit()
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('이미 쓴 요청이에요. 새로 쏟아내 주세요.')
  })

  it('한도_초과면_입력칸으로_돌아가_글과_까닭을_보이고_사용량을_새로_읽는다', async () => {
    const LIMIT = '오늘 쓸 수 있는 AI 사용량을 모두 썼어요.'
    respond('create', fail(429, { code: 'AI_USAGE_LIMIT_EXCEEDED', error: LIMIT }))
    renderPage()
    await submit(`  ${TEXT}\n`)

    expect(input()).toHaveValue(`  ${TEXT}\n`)
    expect(screen.getByRole('alert')).toHaveTextContent(LIMIT)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
    expect(mocks.dispatchAiUsed).toHaveBeenCalledOnce()

    type(`${TEXT} 고침`)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('길이_초과면_입력칸으로_돌아가_까닭을_보인다', async () => {
    respond('create', fail(400, { code: 'DUMP_TOO_LONG', error: OVER_NOTICE }))
    renderPage()
    await submit()

    expect(input()).toHaveValue(TEXT)
    expect(screen.getByRole('alert')).toHaveTextContent(OVER_NOTICE)
    expect(goButton()).toBeEnabled()
    expect(mocks.dispatchAiUsed).not.toHaveBeenCalled()
  })

  it('보내는_중_표식과_같은_글이면_점수가_모자라도_다시_보낼_수_있다', async () => {
    const first = renderPage()
    await submit()
    const [sentId] = createCalls().map(([, body]) => body.requestId)
    first.unmount()

    mocks.aiUsage = { ...mocks.aiUsage, usage: { used: 100, remaining: 0, limit: 100 }, hasEnough: vi.fn(() => false) }
    renderPage()
    expect(input()).toHaveValue(TEXT)
    expect(goButton()).toBeEnabled()
    expect(screen.queryByText('사용 가능 횟수를 모두 사용했어요.')).not.toBeInTheDocument()

    type(`${TEXT} 다른 글`)
    expect(goButton()).toBeDisabled()
    type(TEXT)
    fireEvent.click(goButton())
    await flush()
    expect(createCalls().map(([, body]) => body.requestId)).toEqual([sentId, sentId])
  })

  it('두번째_실패는_막대_전체_경고_처음부터_다시_5점_적은글', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true, error: '정리하지 못했어요. 점수는 돌려드렸어요.' }))
    const { container } = renderPage()
    await submit()

    expect(cellsWith('data-warn')).toEqual(range(1, 20))
    expect(cellsWith('data-on')).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent('정리하지 못했어요. 점수는 돌려드렸어요.')
    expect(screen.getByRole('button', { name: '처음부터 다시 (5점)' })).toBeEnabled()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('정리하다 멈췄어요')).not.toBeInTheDocument()
    expect(screen.getByText('적은 글')).toBeInTheDocument()
    expect(container.querySelector('.dump-keep').textContent).toBe(TEXT)
    expect(stage(container)).not.toHaveClass('is-run')
  })

  it('처음부터_다시는_새_requestId로_v2', async () => {
    respond('create', ok(classified(), 201))
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }))
    renderPage()
    await submit()

    const restart = screen.getByRole('button', { name: '처음부터 다시 (5점)' })
    restart.focus()
    fireEvent.click(restart)
    await flush()

    const bodies = createCalls().map(([, body]) => body)
    expect(bodies).toHaveLength(2)
    expect(bodies[1].rawText).toBe(TEXT)
    expect(bodies[1].requestId).not.toBe(bodies[0].requestId)
    expect(screen.getByText('정리하는 중')).toBeInTheDocument()
    await waitFor(() => expect(heading()).toHaveFocus())
  })

  it('점수가_모자라면_처음부터_다시를_막는다', async () => {
    mocks.aiUsage = { ...mocks.aiUsage, usage: { used: 100, remaining: 0, limit: 100 }, hasEnough: vi.fn(() => false) }
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })))
    renderPage()
    await flush()

    const restart = screen.getByRole('button', { name: '처음부터 다시 (5점)' })
    expect(restart).toBeDisabled()
    expect(screen.getByText('사용 가능 횟수를 모두 사용했어요.')).toBeInTheDocument()
    fireEvent.click(restart)
    await flush()
    expect(createCalls()).toHaveLength(0)
  })

  it('처음부터_다시를_보내던_표식이_있으면_점수가_모자라도_같은_id로_다시_보낸다', async () => {
    mocks.aiUsage = { ...mocks.aiUsage, usage: { used: 100, remaining: 0, limit: 100 }, hasEnough: vi.fn(() => false) }
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    writePendingDump(ACCOUNT, { requestId: 'restart-1', textHash: textHash(TEXT) })
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })))
    renderPage()
    await flush()

    const restart = screen.getByRole('button', { name: '처음부터 다시 (5점)' })
    expect(restart).toBeEnabled()
    expect(screen.queryByText('사용 가능 횟수를 모두 사용했어요.')).not.toBeInTheDocument()
    fireEvent.click(restart)
    await flush()
    expect(createCalls().map(([, body]) => body.requestId)).toEqual(['restart-1'])
  })

  it('24시간_지난_덤프는_만료_문구와_처음부터_다시', async () => {
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    vi.setSystemTime(NOW.getTime() + EXTRACT_WINDOW_MS + 60_000)
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })))
    const { container } = renderPage()
    await flush()

    expect(screen.getByRole('alert')).toHaveTextContent('정리할 수 있는 시간이 지났어요.')
    expect(cellsWith('data-warn')).toEqual(range(1, 20))
    expect(screen.getByRole('button', { name: '처음부터 다시 (5점)' })).toBeInTheDocument()
    expect(container.querySelector('.dump-keep').textContent).toBe(TEXT)
    expect(extractCalls()).toHaveLength(0)
  })
})

describe('행성과 계정', () => {
  it('행성은_장착_코드를_따르고_오류에선_rest', async () => {
    mocks.user = { email: ACCOUNT, equipments: { PLANET: 'planet.ringed' } }
    const create = deferred()
    respond('create', create.promise)
    const { container } = renderPage()
    await submit()

    const ringed = spriteFor(PLANET_SPRITES, 'planet.ringed')
    expect(ringed.img).not.toBe(PLANET_SPRITES.default.img)
    expect(stage(container).querySelector('img')).toHaveAttribute('src', ringed.img)
    expect(stage(container)).toHaveClass('is-run')

    await act(async () => { create.reject(httpError(502, { code: 'AI_CLASSIFY_FAILED', refunded: true })) })
    await flush()
    expect(screen.getByText('정리하다 멈췄어요')).toBeInTheDocument()
    expect(stage(container)).not.toHaveClass('is-run')
    expect(stage(container).querySelector('img')).toHaveAttribute('src', ringed.img)
  })

  it('계정이_바뀌면_다시_그린다', async () => {
    writeDraft(ACCOUNT, 'A 원문')
    writeDraft('b@example.com', 'B 원문')
    const create = deferred()
    respond('create', create.promise)
    const view = renderPage()
    expect(input()).toHaveValue('A 원문')
    fireEvent.click(goButton())
    await flush()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()

    mocks.user = { email: 'b@example.com', equipments: {} }
    view.rerender(page())
    expect(input()).toHaveValue('B 원문')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()

    await act(async () => { create.resolve(ok(classified(), 201)) })
    await flush()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(input()).toHaveValue('B 원문')
    expect(extractCalls()).toHaveLength(0)
  })
})

describe('복원', () => {
  it('복원하는_동안_불러오는_중이고_입력칸은_보이지_않는다', async () => {
    writeDraft(ACCOUNT, 'v1 원문')
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    const get = deferred()
    respond('get', get.promise)
    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('불러오는 중이에요.')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()

    await act(async () => { get.resolve(ok({ ...classified(), stage: 'CONFIRMED' })) })
    await flush()
    expect(input()).toHaveValue('v1 원문')
    expect(screen.queryByText('불러오는 중이에요.')).not.toBeInTheDocument()
  })
})

describe('결과', () => {
  const extracted = (over = {}) => ok({ dumpId: 'd1', stage: 'EXTRACTED', items: mock.items, truncated: false, ...over })
  const makeButton = () => screen.getByRole('button', { name: /^만들기 \(\d+\)$/ })
  const rowOf = (title) => screen.getByRole('checkbox', { name: `${title} 고르기` }).closest('.dump-it')

  async function toResult(over) {
    respond('create', ok(classified(), 201))
    respond('extract', extracted(over))
    const view = renderPage()
    await submit()
    return view
  }

  it('지난_마감_알림은_결과에서만_보인다', async () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0)
    vi.setSystemTime(restoredAt)
    writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })
    respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })))
    respond('extract', extracted())
    renderPage()
    await flush()

    expect(screen.getByRole('status')).toHaveTextContent('지난 마감 2개를 비웠어요.')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.getByText('항목 10개')).toBeInTheDocument()

    respond('confirm', ok({ tasks: [], ideas: [] }, 201))
    fireEvent.click(makeButton())
    await flush()
    expect(screen.queryByText('지난 마감 2개를 비웠어요.')).not.toBeInTheDocument()
  })

  it('결과_도착_항목수와_만들기_N', async () => {
    const { container } = await toResult()

    expect(screen.getByText('항목 10개')).toBeInTheDocument()
    expect(screen.getByText('만들 항목 선택')).toBeInTheDocument()
    expect(screen.getByText('적은 글')).toBeInTheDocument()
    expect(screen.getByText('할 일·아이디어에 넣지 않은 문장이에요.')).toBeInTheDocument()
    expect(container.querySelector('.dump-res > .dump-ocol')).toBeInTheDocument()
    expect(screen.getByText('할 일 5 · 아이디어 6')).toHaveClass('font-dungeon')
    expect(makeButton()).toHaveTextContent('만들기 (10)')
    expect(screen.getByRole('button', { name: '전체 해제' })).toBeInTheDocument()
    expect(screen.queryByText('할 일이 많아 20개까지만 정리했어요')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: '모임 공지 초안 쓰기 고르기' }))
    expect(makeButton()).toHaveTextContent('만들기 (9)')
    expect(screen.getByText('할 일 4 · 아이디어 5')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '전체 선택' }))
    expect(makeButton()).toHaveTextContent('만들기 (10)')
    fireEvent.click(screen.getByRole('button', { name: '전체 해제' }))
    expect(makeButton()).toHaveTextContent('만들기 (0)')
    expect(makeButton()).toBeDisabled()
  })

  it('펼친_항목의_근거를_칠하고_가리키면_미리_칠한다', async () => {
    const { container } = await toResult()
    const marked = () => Array.from(container.querySelectorAll('.dump-hl')).map((span) => span.textContent)
    expect(marked()).toEqual([])

    fireEvent.click(rowOf('회의 안건 정리하기').querySelector('.dump-ttl'))
    expect(marked()).toHaveLength(2)
    fireEvent.mouseEnter(rowOf('개발 일지 블로그 연재'))
    expect(marked()).toEqual(['블로그에 개발 일지 연재하면 재밌을 듯'])
    fireEvent.mouseLeave(rowOf('개발 일지 블로그 연재'))
    expect(marked()).toHaveLength(2)
  })

  it('항목으로_누르면_c1이_펼쳐진다', async () => {
    await toResult()
    fireEvent.click(screen.getByRole('button', { name: "'아 졸려' 항목으로" }))

    const title = screen.getByRole('textbox', { name: '아이디어 제목' })
    expect(title).toHaveValue('아 졸려')
    expect(title).toHaveFocus()
    expect(screen.queryByRole('button', { name: "'아 졸려' 항목으로" })).not.toBeInTheDocument()
    expect(screen.getByText('항목 11개')).toBeInTheDocument()
    expect(makeButton()).toHaveTextContent('만들기 (11)')
    // 문장 순서 자리(1번 근거 다음)에 들어간다
    const order = Array.from(document.querySelectorAll('.dump-rows [role="checkbox"]'))
      .map((box) => box.getAttribute('aria-label'))
    expect(order.slice(0, 3)).toEqual(['회의 안건 정리하기 고르기', '아 졸려 고르기', '엄마 생신 선물 사기 고르기'])

    fireEvent.click(screen.getByRole('button', { name: "'요즘 왜 이렇게 피곤하지' 항목으로" }))
    respond('confirm', ok({ tasks: [], ideas: [] }, 201))
    fireEvent.click(makeButton())
    await flush()
    const [, body] = mocks.post.mock.calls.find(([url]) => url.endsWith('/confirm-v2'))
    expect(body.items.filter((item) => item.key.startsWith('c')).map((item) => item.key)).toEqual(['c1', 'c2'])
  })

  it('truncated면_잘림_안내', async () => {
    await toResult({ truncated: true })
    expect(screen.getByText('할 일이 많아 20개까지만 정리했어요')).toHaveClass('is-warn')
  })

  it('만들기는_toConfirmItems_본문', async () => {
    await toResult()
    fireEvent.click(screen.getByRole('checkbox', { name: '엄마 생신 선물 사기 고르기' }))
    fireEvent.click(rowOf('세탁소에서 코트 찾기').querySelector('.dump-ttl'))
    fireEvent.click(screen.getByRole('button', { name: '오늘까지' }))
    respond('confirm', ok({ tasks: [{}, {}, {}, {}], ideas: [{}, {}, {}, {}, {}, {}] }, 201))
    fireEvent.click(makeButton())
    await flush()

    const confirmCalls = mocks.post.mock.calls.filter(([url]) => url.endsWith('/confirm-v2'))
    expect(confirmCalls).toHaveLength(1)
    const expected = toClientItems(mock.items, NOW).map((item) => {
      if (item.key === 'i2') return { ...item, selected: false }
      if (item.key === 'i9') return { ...item, task: { ...item.task, deadlineMode: 'TODAY', deadline: todayDeadline(NOW) } }
      return item
    })
    expect(confirmCalls[0][0]).toBe('/brain-dump/d1/confirm-v2')
    expect(confirmCalls[0][1]).toEqual({ items: toConfirmItems(expected, NOW) })
  })

  it('완료는_할일보기가_dashboard_tab_all', async () => {
    await toResult()
    respond('confirm', ok({ tasks: [{}, {}, {}, {}, {}], ideas: [{}, {}, {}, {}, {}, {}] }, 201))
    makeButton().focus()
    fireEvent.click(makeButton())
    await flush()

    expect(screen.getByText('할 일 5 · 아이디어 6 만들었어요')).toBeInTheDocument()
    expect(mocks.announce).toHaveBeenCalledWith('할 일 5 · 아이디어 6 만들었어요')
    expect(screen.getByRole('link', { name: '할 일 보기' })).toHaveAttribute('href', '/dashboard?tab=all')
    expect(screen.getByRole('link', { name: '아이디어 보기' })).toHaveAttribute('href', '/ideas')
    expect(screen.queryByRole('button', { name: /^만들기/ })).not.toBeInTheDocument()
    expect(readResultDraft(ACCOUNT)).toBeNull()
    await waitFor(() => expect(heading()).toHaveFocus())

    fireEvent.click(screen.getByRole('button', { name: '새로 쓰기' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(input()).toHaveValue('')
  })

  it('이미_만든_정리면_완료로', async () => {
    await toResult()
    respond('confirm', fail(409, { code: 'DUMP_ALREADY_CONFIRMED', error: '이미 만든 정리예요.' }))
    fireEvent.click(makeButton())
    await flush()
    expect(screen.getByText('할 일 5 · 아이디어 6 만들었어요')).toBeInTheDocument()
  })

  it('항목_검증_실패는_그_항목을_펼치고_alert', async () => {
    await toResult()
    const message = '마감일시는 현재 시간 이후로 설정해야 합니다.'
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i8', field: 'task.deadline', error: message }))
    fireEvent.click(makeButton())
    await flush()

    const row = rowOf('도서관 책 반납')
    expect(row).toHaveClass('is-sel')
    expect(within(row).getByRole('textbox', { name: '할 일 제목' })).toHaveValue('도서관 책 반납')
    expect(within(row).getByRole('alert')).toHaveTextContent(message)
    expect(within(row).getByLabelText('마감 시간')).toHaveFocus()
    expect(makeButton()).toBeEnabled()

    fireEvent.click(within(row).getByRole('button', { name: '언젠가' }))
    expect(within(row).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('항목_검증_실패가_제목이면_제목_칸에_초점', async () => {
    await toResult()
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i7', field: 'idea.title', error: '아이디어 제목을 입력해주세요.' }))
    fireEvent.click(makeButton())
    await flush()
    const row = rowOf('모임 공지 초안 쓰기')
    expect(within(row).getByRole('textbox', { name: '아이디어 제목' })).toHaveFocus()
    expect(within(row).getByRole('textbox', { name: '아이디어 제목' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('없는_항목의_검증_실패는_만들기_줄에_알린다', async () => {
    const { container } = await toResult()
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'zz', field: 'key', error: '항목 키가 올바르지 않습니다.' }))
    fireEvent.click(makeButton())
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('항목 키가 올바르지 않습니다.')
    expect(container.querySelector('.dump-mkbar [role="alert"]')).toBeInTheDocument()
    expect(container.querySelector('.dump-it.is-sel')).toBeNull()
  })

  it('확정_중에는_결과_조작을_막는다', async () => {
    await toResult()
    const pending = deferred()
    respond('confirm', pending.promise)
    fireEvent.click(makeButton())
    await flush()

    expect(screen.getByRole('checkbox', { name: '회의 안건 정리하기 고르기' })).toBeDisabled()
    expect(within(rowOf('회의 안건 정리하기')).getByRole('button', { name: '아이디어' })).toBeDisabled()
    expect(screen.getByRole('button', { name: "'아 졸려' 항목으로" })).toBeDisabled()
    expect(screen.getByRole('button', { name: '전체 해제' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '새로 쓰기' })).toBeDisabled()
    expect(makeButton()).toBeDisabled()

    await act(async () => { pending.reject(httpError(500, { error: '요청을 처리하지 못했어요.' })) })
    await flush()
    expect(screen.getByRole('checkbox', { name: '회의 안건 정리하기 고르기' })).toBeEnabled()
    expect(makeButton()).toBeEnabled()
  })

  it('항목이_아닌_확정_실패는_만들기_줄에_알린다', async () => {
    await toResult()
    respond('confirm', fail(500, { error: '요청을 처리하지 못했어요.' }))
    fireEvent.click(makeButton())
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('요청을 처리하지 못했어요.')
    expect(makeButton()).toBeEnabled()
  })

  it('새로_쓰기는_확인창을_거친다', async () => {
    await toResult()
    fireEvent.click(screen.getByRole('button', { name: '새로 쓰기' }))
    const dialog = screen.getByRole('dialog', { name: '새로 쓰기' })
    expect(within(dialog).getByText('정리한 항목은 저장되지 않아요.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '닫기' })).toHaveFocus()

    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('항목 10개')).toBeInTheDocument()
    expect(readResultDraft(ACCOUNT)).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '새로 쓰기' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '새로 쓰기' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(input()).toHaveValue('')
    expect(readResultDraft(ACCOUNT)).toBeNull()
  })

  it('편집은_결과_초안에_저장된다', async () => {
    await toResult()
    fireEvent.click(rowOf('회의 안건 정리하기').querySelector('.dump-ttl'))
    fireEvent.change(screen.getByRole('textbox', { name: '할 일 제목' }), { target: { value: '회의 안건 다듬기' } })
    fireEvent.click(screen.getByRole('button', { name: "'아 졸려' 항목으로" }))

    await waitFor(() => expect(readResultDraft(ACCOUNT).edits.i1.task.title).toBe('회의 안건 다듬기'))
    const draft = readResultDraft(ACCOUNT)
    expect(draft.added.map((item) => item.key)).toEqual(['c1'])
    expect(draft.nextClientKey).toBe(2)
  })
})
