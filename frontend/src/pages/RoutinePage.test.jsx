/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import RoutinePage from './RoutinePage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: mocks }
})

const routine = {
  routineId: 7,
  name: '아침 스트레칭',
  description: '천천히',
  enabled: true,
  repeatType: 'WEEKLY',
  daysOfWeek: [1],
  daysOfMonth: [],
  monthlyWeekOrdinal: 1,
  monthlyWeekDay: 1,
  runOnLastDayIfMissing: false,
  routineStartTime: '06:30:00',
  routineEndTime: '07:00:00',
  startDate: '2026-09-12',
  endDate: null,
  category: 'WORK',
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('RoutinePage', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue({ data: [routine] })
    mocks.post.mockReset().mockResolvedValue({ data: {} })
    mocks.patch.mockReset().mockResolvedValue({ data: {} })
    mocks.delete.mockReset().mockResolvedValue({ data: {} })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('루틴 편집·활성 토글·삭제 취소 정책을 유지한다', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<RoutinePage />)

    const edit = await screen.findByRole('button', { name: /아침 스트레칭/ })
    expect(edit).toHaveClass('btn-refined')
    fireEvent.click(edit)
    expect(screen.getByRole('textbox', { name: '루틴명 *' })).toHaveValue('아침 스트레칭')

    const toggle = screen.getByRole('button', { name: '끄기' })
    expect(toggle).toHaveClass('btn-refined')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7/enabled', { enabled: false }))

    const remove = screen.getByRole('button', { name: '삭제' })
    expect(remove).toHaveClass('btn-refined', 'btn-refined-danger')
    fireEvent.click(remove)
    expect(confirmSpy).toHaveBeenCalledWith('이 루틴을 삭제할까요? 이미 생성된 태스크는 남아 있어요.')
    expect(mocks.delete).not.toHaveBeenCalled()
  })

  it('창 focus가 오면 다시 받아 목록에 반영한다', async () => {
    render(<RoutinePage />)
    await screen.findByRole('button', { name: /아침 스트레칭/ })
    mocks.get.mockResolvedValue({ data: [routine, { ...routine, routineId: 8, name: '저녁 산책' }] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(await screen.findByRole('button', { name: /저녁 산책/ })).toBeInTheDocument()
  })

  it('편집 중인 폼은 자동 갱신에 덮이지 않는다', async () => {
    render(<RoutinePage />)
    fireEvent.click(await screen.findByRole('button', { name: /아침 스트레칭/ }))
    const name = screen.getByRole('textbox', { name: '루틴명 *' })
    fireEvent.change(name, { target: { value: '고치는 중' } })
    mocks.get.mockResolvedValue({ data: [{ ...routine, name: '서버에서 바뀜' }] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(screen.getByRole('button', { name: /서버에서 바뀜/ })).toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: '루틴명 *' })).toHaveValue('고치는 중')
  })

  it('활성 토글 요청 뒤에 도착한 옛 자동 갱신 응답은 화면을 되돌리지 않는다', async () => {
    render(<RoutinePage />)
    await screen.findByRole('button', { name: /아침 스트레칭/ })
    let resolveAuto
    mocks.get
      .mockImplementationOnce(() => new Promise((resolve) => { resolveAuto = resolve }))
      .mockResolvedValue({ data: [{ ...routine, enabled: false }] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })

    fireEvent.click(screen.getByRole('button', { name: '끄기' }))
    expect(await screen.findByRole('button', { name: '켜기' })).toBeInTheDocument()

    await act(async () => { resolveAuto({ data: [routine] }) })
    expect(screen.getByRole('button', { name: '켜기' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '끄기' })).not.toBeInTheDocument()
  })

  it('반복·시간·시작/종료일 payload를 보존하고 선택 상태와 44px 조작 영역을 노출한다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('아직 루틴이 없어요')

    expect(screen.getByRole('heading', { level: 1, name: '루틴' })).toHaveClass('page-refined-heading')
    expect(screen.getByRole('textbox', { name: '루틴명 *' })).toHaveClass('input-refined')
    expect(screen.getByRole('textbox', { name: '메모' })).toHaveClass('input-refined')
    expect(screen.getByRole('checkbox', { name: '루틴 켜기' }).closest('label')).toHaveClass('min-h-[max(44px,2.75rem)]')

    const weekly = screen.getByRole('button', { name: '요일', exact: true })
    expect(weekly).toHaveClass('btn-refined')
    expect(weekly).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(weekly)
    expect(weekly).toHaveAttribute('aria-pressed', 'true')

    const monday = screen.getByRole('button', { name: '월', exact: true })
    expect(monday).toHaveClass('btn-refined')
    expect(monday).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(monday)
    expect(monday).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(screen.getByRole('textbox', { name: '루틴명 *' }), { target: { value: '주간 정리' } })
    fireEvent.click(screen.getByRole('checkbox', { name: '시작 시간 지정' }))
    fireEvent.change(screen.getByLabelText('시작 시간', { selector: 'input' }), { target: { value: '08:00' } })
    fireEvent.click(screen.getByRole('checkbox', { name: '종료 시간도 지정' }))
    fireEvent.change(screen.getByLabelText('종료 시간', { selector: 'input' }), { target: { value: '09:00' } })
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-09-15' } })
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-10-15' } })
    fireEvent.click(screen.getByRole('button', { name: '건강', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: '추가', exact: true }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/routines', expect.objectContaining({
      name: '주간 정리',
      category: 'HEALTH',
      repeatType: 'WEEKLY',
      daysOfWeek: [1],
      createTime: '08:00',
      routineStartTime: '08:00',
      routineEndTime: '09:00',
      startDate: '2026-09-15',
      endDate: '2026-10-15',
    })))
  })

  it('7열 월간 날짜는 밀집 예외를 유지하고 5열 주차는 일반 조작 크기를 적용한다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('아직 루틴이 없어요')

    fireEvent.click(screen.getByRole('button', { name: '날짜', exact: true }))
    const firstDay = screen.getByRole('button', { name: '1', exact: true })
    expect(firstDay).not.toHaveClass('btn-refined')
    expect(firstDay).toHaveClass('h-8')
    expect(firstDay).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: '주차', exact: true }))
    const firstWeek = screen.getByRole('button', { name: '첫째', exact: true })
    expect(firstWeek).toHaveClass('btn-refined')
    expect(firstWeek).toHaveAttribute('aria-pressed', 'true')
    expect(firstWeek.parentElement).toHaveClass('flex', 'flex-wrap')
  })

  it('카테고리를 고르지 않으면 추가 버튼이 비활성이다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('아직 루틴이 없어요')

    fireEvent.change(screen.getByRole('textbox', { name: '루틴명 *' }), { target: { value: '주간 정리' } })
    expect(screen.getByRole('button', { name: '추가', exact: true })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '루틴', exact: true })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '건강', exact: true }))
    expect(screen.getByRole('button', { name: '추가', exact: true })).toBeEnabled()
  })

  it('불러오기에 실패하면 빈 상태 대신 실패 문구와 다시 시도를 보여준다', async () => {
    mocks.get.mockRejectedValueOnce(new Error('boom'))
    render(<RoutinePage />)
    expect(await screen.findByText('루틴을 불러오지 못했어요.')).toBeInTheDocument()
    expect(screen.queryByText('아직 루틴이 없어요')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('button', { name: /아침 스트레칭/ })).toBeInTheDocument()
    expect(screen.queryByText('루틴을 불러오지 못했어요.')).not.toBeInTheDocument()
  })

  it('KST 오전 8시에도 시작일 기본값은 로컬 날짜다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 로컬 12월 11일 08:00. 한국에서는 UTC로 12월 10일이다.
    vi.setSystemTime(new Date(2026, 11, 11, 8, 0, 0))
    try {
      mocks.get.mockResolvedValue({ data: [] })
      render(<RoutinePage />)
      await screen.findByText('아직 루틴이 없어요')
      expect(screen.getByLabelText('시작일')).toHaveValue('2026-12-11')
    } finally {
      vi.useRealTimers()
    }
  })

  it('목록 행에 루틴 카테고리 칩을 보여준다', async () => {
    render(<RoutinePage />)
    const row = await screen.findByRole('button', { name: /아침 스트레칭/ })
    expect(within(row).getByText('업무')).toBeInTheDocument()
  })

  async function editAndSave(routineData, pickLabel) {
    mocks.get.mockResolvedValue({ data: [routineData] })
    render(<RoutinePage />)
    fireEvent.click(await screen.findByRole('button', { name: /아침 스트레칭/ }))
    if (pickLabel) fireEvent.click(screen.getByRole('button', { name: pickLabel, exact: true }))
    fireEvent.click(screen.getByRole('button', { name: '수정', exact: true }))
  }

  it('카테고리를 바꿔 저장하면 확인 창이 뜨고 예는 applyCategoryToPast true', async () => {
    await editAndSave(routine, '건강')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('이전에 실행했던 루틴의 카테고리도 수정할까요?')).toBeInTheDocument()
    expect(within(dialog).getByText('업무 → 건강')).toBeInTheDocument()
    expect(mocks.patch).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: '예' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7', expect.objectContaining({
      category: 'HEALTH',
      applyCategoryToPast: true,
    })))
  })

  it('아니오는 applyCategoryToPast false', async () => {
    await editAndSave(routine, '건강')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '아니오' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7', expect.objectContaining({
      category: 'HEALTH',
      applyCategoryToPast: false,
    })))
  })

  it('확인 창을 선택 없이 닫으면 저장하지 않는다', async () => {
    await editAndSave(routine, '건강')
    const dialog = await screen.findByRole('dialog')
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('카테고리를 바꾸지 않으면 확인 창 없이 저장한다', async () => {
    await editAndSave(routine, null)
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7', expect.objectContaining({
      category: 'WORK',
      applyCategoryToPast: false,
    })))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('미분류 루틴은 예전 라벨을 루틴으로 표시한다', async () => {
    await editAndSave({ ...routine, category: null }, '건강')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('루틴 → 건강')).toBeInTheDocument()
  })
})
