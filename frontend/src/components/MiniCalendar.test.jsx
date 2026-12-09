// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MiniCalendar from './MiniCalendar'
import { TOAST_EVENT } from '../services/notifyToast'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    API_BASE_URL: 'https://api.test/api',
    default: { get: mocks.get, post: mocks.post },
  }
})

const pad2 = (n) => String(n).padStart(2, '0')

// 백엔드 LocalDateTime 직렬화 모양("YYYY-MM-DDTHH:mm:ss", 오프셋 없음)
function localDateTime(day, hour = 9) {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(day)}T${pad2(hour)}:00:00`
}

const month = new Date().getMonth() + 1
const EVENT = {
  id: 'g-1',
  summary: '회의',
  memo: '주간 회의',
  start: localDateTime(16, 10),
  end: localDateTime(16, 11),
}
const IMPORTED_TASK = { taskId: 7, title: '회의', deadline: EVENT.end, startTime: EVENT.start, endTime: EVENT.end }

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

// 날짜 버튼은 일정을 받기 전에도 있다 — 일정이 붙은 뒤(이름에 "일정 n개")에 눌러야 고정된다
async function openPinned() {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${month}월 16일.*일정`) }))
  return screen.getByRole('group', { name: `${month}월 16일 일정` })
}

const importButton = (pinned) => within(pinned).getByRole('button', { name: /태스크로|가져오는/ })

describe('MiniCalendar', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue({ data: [] })
    mocks.post.mockReset().mockResolvedValue({ data: {} })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('머리 띠에 "YYYY. M"을 보이고 이전·다음 달로 이동하며 그 달 일정을 다시 불러온다', async () => {
    const now = new Date()
    render(<MiniCalendar />)
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
    expect(screen.getByText(`${now.getFullYear()}. ${now.getMonth() + 1}`)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '이전 달' }))
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    expect(screen.getByText(`${prev.getFullYear()}. ${prev.getMonth() + 1}`)).toBeInTheDocument()
    await waitFor(() => expect(mocks.get).toHaveBeenLastCalledWith('/calendar/events', {
      params: {
        timeMin: prev.toISOString(),
        timeMax: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      },
    }))

    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    expect(screen.getByText(`${now.getFullYear()}. ${now.getMonth() + 1}`)).toBeInTheDocument()
  })

  it('가져오기는 기존 잠금 payload로 POST하고, 다시 불러오기 전에도 "태스크로 가져왔어요"가 된다', async () => {
    const onTaskAdded = vi.fn()
    mocks.get.mockResolvedValue({ data: [EVENT] })
    render(<MiniCalendar onTaskAdded={onTaskAdded} />)

    const pinned = await openPinned()
    const add = importButton(pinned)
    expect(add).toHaveTextContent('+ 태스크로 가져오기')
    fireEvent.click(add)

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/tasks', {
      title: '회의',
      description: '주간 회의',
      deadline: EVENT.end,
      estimatedMinutes: 60,
      startTime: EVENT.start,
      endTime: EVENT.end,
      isLocked: true,
    }))
    expect(onTaskAdded).toHaveBeenCalledTimes(1)

    // tasks prop은 그대로(부모가 아직 다시 불러오지 않음)여도 완료 상태다
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent(/^태스크로 가져왔어요$/))
    expect(importButton(pinned)).toBeDisabled()
    fireEvent.click(importButton(pinned))
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('가져온 뒤 닫았다 다시 열거나 달을 오가도 다시 가져올 수 없다', async () => {
    mocks.get.mockResolvedValue({ data: [EVENT] })
    render(<MiniCalendar onTaskAdded={vi.fn()} />)

    fireEvent.click(importButton(await openPinned()))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(document, { key: 'Escape' })
    let pinned = await openPinned()
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent('태스크로 가져왔어요'))

    fireEvent.click(screen.getByRole('button', { name: '다음 달' }))
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }))
    pinned = await openPinned()
    expect(importButton(pinned)).toHaveTextContent('태스크로 가져왔어요')
    fireEvent.click(importButton(pinned))
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('새로고침 뒤: 같은 제목·시각의 태스크가 있으면 "태스크로 가져왔어요"이고 눌러도 POST하지 않는다', async () => {
    mocks.get.mockResolvedValue({ data: [EVENT] })
    render(<MiniCalendar tasks={[IMPORTED_TASK]} onTaskAdded={vi.fn()} />)

    const pinned = await openPinned()
    const done = importButton(pinned)
    expect(done).toHaveTextContent(/^태스크로 가져왔어요$/)
    expect(done).toBeDisabled()
    fireEvent.click(done)
    act(() => { done.click() })
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('진행 중 연타는 POST 한 번이다(같은 틱 두 번 눌러도)', async () => {
    const pending = deferred()
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockReturnValue(pending.promise)
    const onTaskAdded = vi.fn()
    render(<MiniCalendar onTaskAdded={onTaskAdded} />)

    const pinned = await openPinned()
    const add = importButton(pinned)
    // 다시 그리기 전(disabled가 붙기 전)에 두 번 누른다
    act(() => { add.click(); add.click() })
    expect(importButton(pinned)).toHaveTextContent('가져오는 중…')
    expect(importButton(pinned)).toBeDisabled()
    fireEvent.click(importButton(pinned))

    // 진행 중에 닫았다 다시 열어도 진행 중이다
    fireEvent.keyDown(document, { key: 'Escape' })
    const reopened = await openPinned()
    expect(importButton(reopened)).toHaveTextContent('가져오는 중…')
    act(() => { importButton(reopened).click() })
    expect(mocks.post).toHaveBeenCalledTimes(1)

    await act(async () => { pending.resolve({ data: {} }) })
    expect(importButton(reopened)).toHaveTextContent('태스크로 가져왔어요')
    expect(mocks.post).toHaveBeenCalledTimes(1)
    expect(onTaskAdded).toHaveBeenCalledTimes(1)
  })

  it('가져오기 실패는 alert 대신 알림(toast)으로 알리고 다시 시도할 수 있다', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const toasts = []
    const onToast = (event) => toasts.push(event.detail)
    window.addEventListener(TOAST_EVENT, onToast)
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockRejectedValueOnce({ response: { status: 400, data: { error: '제목이 너무 길어요' } } })
    render(<MiniCalendar onTaskAdded={vi.fn()} />)

    const pinned = await openPinned()
    fireEvent.click(importButton(pinned))
    await waitFor(() => expect(toasts).toEqual([{ message: '제목이 너무 길어요', type: 'error' }]))
    expect(alertSpy).not.toHaveBeenCalled()
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent('+ 태스크로 가져오기'))
    expect(importButton(pinned)).toBeEnabled()

    fireEvent.click(importButton(pinned))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2))
    window.removeEventListener(TOAST_EVENT, onToast)
  })

  it('응답 없음·5xx 실패는 서버가 저장했을 수 있어 다시 불러온 뒤에야 잠금을 풀고, 저장됐으면 "가져왔어요"가 된다', async () => {
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockRejectedValueOnce({ response: { status: 504, data: {} } })
    const refetch = deferred()
    const onTaskAdded = vi.fn(() => refetch.promise)
    function Parent() {
      const [tasks, setTasks] = useState([])
      return (
        <MiniCalendar
          tasks={tasks}
          onTaskAdded={() => onTaskAdded().then(() => setTasks([IMPORTED_TASK]))}
        />
      )
    }
    render(<Parent />)

    const pinned = await openPinned()
    fireEvent.click(importButton(pinned))
    await waitFor(() => expect(onTaskAdded).toHaveBeenCalledTimes(1))
    // 다시 불러오는 동안은 여전히 진행 중이라 다시 누를 수 없다
    expect(importButton(pinned)).toHaveTextContent('가져오는 중…')
    act(() => { importButton(pinned).click() })
    expect(mocks.post).toHaveBeenCalledTimes(1)

    await act(async () => { refetch.resolve() })
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent(/^태스크로 가져왔어요$/))
    expect(mocks.post).toHaveBeenCalledTimes(1)
  })

  it('애매한 실패 뒤 다시 불러오기도 실패하면 잠긴 채(진행 중)로 두고, 나중에 부모가 다시 불러오기에 성공하면(syncKey) 그때 푼다', async () => {
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockRejectedValueOnce(new Error('Network Error'))
    const onTaskAdded = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('again'))
    const view = render(<MiniCalendar tasks={[]} syncKey={1} onTaskAdded={onTaskAdded} />)

    const pinned = await openPinned()
    fireEvent.click(importButton(pinned))
    await waitFor(() => expect(onTaskAdded).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(importButton(pinned)).toHaveTextContent('가져오는 중…')
    expect(importButton(pinned)).toBeDisabled()
    act(() => { importButton(pinned).click() })
    expect(mocks.post).toHaveBeenCalledTimes(1)

    // 같은 syncKey로 다시 그려도(목록만 바뀜) 풀지 않는다
    view.rerender(<MiniCalendar tasks={[{ taskId: 1, title: '다른 일' }]} syncKey={1} onTaskAdded={onTaskAdded} />)
    expect(importButton(pinned)).toHaveTextContent('가져오는 중…')

    // 다시 불러오기 성공 — 서버에 없었으면 다시 가져올 수 있다
    view.rerender(<MiniCalendar tasks={[]} syncKey={2} onTaskAdded={onTaskAdded} />)
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent('+ 태스크로 가져오기'))
    expect(importButton(pinned)).toBeEnabled()
  })

  it('400 같은 분명한 실패는 다시 불러오지 않는다', async () => {
    const onTaskAdded = vi.fn()
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockRejectedValueOnce({ response: { status: 400, data: { error: '제목이 너무 길어요' } } })
    render(<MiniCalendar onTaskAdded={onTaskAdded} />)

    const pinned = await openPinned()
    fireEvent.click(importButton(pinned))
    await waitFor(() => expect(importButton(pinned)).toHaveTextContent('+ 태스크로 가져오기'))
    expect(onTaskAdded).not.toHaveBeenCalled()
  })

  it('실패 응답에 문구가 없으면 기본 문구로 알린다', async () => {
    const toasts = []
    const onToast = (event) => toasts.push(event.detail.message)
    window.addEventListener(TOAST_EVENT, onToast)
    mocks.get.mockResolvedValue({ data: [EVENT] })
    mocks.post.mockRejectedValueOnce(new Error('network'))
    render(<MiniCalendar onTaskAdded={vi.fn()} />)

    fireEvent.click(importButton(await openPinned()))
    await waitFor(() => expect(toasts).toEqual(['태스크 추가에 실패했어요']))
    window.removeEventListener(TOAST_EVENT, onToast)
  })

  it('캘린더 권한 안내는 상자 없이 점선 + 글자 + .px-btn이다', async () => {
    mocks.get.mockRejectedValue({ response: { data: { code: 'CALENDAR_PERMISSION_REQUIRED' } } })
    render(<MiniCalendar />)

    const message = await screen.findByText('Google Calendar 일정을 보려면 캘린더 읽기 권한이 필요해요.')
    expect(message.closest('.px-dots')).toBeInTheDocument()
    expect(message.closest('.surface-refined')).not.toBeInTheDocument()
    const button = screen.getByRole('button', { name: '권한 허용하기' })
    expect(button).toHaveClass('px-btn')
  })

  it('권한 갱신이 필요하면 갱신 문구와 버튼을 보인다', async () => {
    mocks.get.mockRejectedValue({ response: { data: { code: 'GOOGLE_CALENDAR_RECONNECT_REQUIRED' } } })
    render(<MiniCalendar />)

    expect(await screen.findByText('Google Calendar 권한 갱신이 필요해요.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '권한 갱신하기' })).toHaveClass('px-btn')
  })
})
