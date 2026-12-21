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
  showToast: vi.fn(),
  saveUserSettings: vi.fn(),
  userSettings: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60] },
  settingsListeners: new Set(),
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: {
      get: mocks.get,
      post: mocks.post,
      patch: mocks.patch,
      delete: mocks.delete,
    },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { email: 'tester@example.com' } }),
}))

vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}))

vi.mock('../services/userSettings', () => ({
  getUserSettings: () => mocks.userSettings,
  saveUserSettings: (...args) => mocks.saveUserSettings(...args),
  subscribeUserSettings: (fn) => {
    mocks.settingsListeners.add(fn)
    return () => mocks.settingsListeners.delete(fn)
  },
}))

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
  nextRunAt: '2026-09-14T06:30:00',
  category: 'WORK',
}

const disabledRoutine = {
  ...routine,
  routineId: 9,
  name: '주말 독서',
  enabled: false,
  category: 'STUDY',
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('RoutinePage', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mocks.settingsListeners.clear()
    mocks.userSettings = { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60] }
    mocks.get.mockReset().mockResolvedValue({ data: [routine] })
    mocks.post.mockReset().mockResolvedValue({ data: {} })
    mocks.patch.mockReset().mockResolvedValue({ data: {} })
    mocks.delete.mockReset().mockResolvedValue({ data: {} })
    mocks.showToast.mockReset()
    mocks.saveUserSettings.mockReset().mockImplementation(async (patch) => {
      mocks.userSettings = { ...mocks.userSettings, ...patch }
      mocks.settingsListeners.forEach((fn) => fn(mocks.userSettings))
      return mocks.userSettings
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('활동 시간 한 줄(E1)을 보여주고 변경 ㉮ 창에서 자정 넘김 2단계 저장과 토스트를 처리한다', async () => {
    render(<RoutinePage />)

    expect(await screen.findByText('09:00 ~ 22:00')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '변경' }))

    const dialog = screen.getByRole('dialog', { name: '활동 시간' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')

    fireEvent.change(within(dialog).getByLabelText('시작'), { target: { value: '22' } })
    fireEvent.change(within(dialog).getByLabelText('종료'), { target: { value: '6' } })

    // 첫 번째 저장 클릭은 자정 넘김 안내 표시
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(within(dialog).getByText('22시부터 다음날 새벽 6시까지로 설정돼요.')).toBeInTheDocument()
    expect(mocks.saveUserSettings).not.toHaveBeenCalled()

    // 두 번째 저장 클릭으로 확정
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.saveUserSettings).toHaveBeenCalledWith({
      routineStartHour: 22,
      routineEndHour: 6,
    }))
    expect(mocks.showToast).toHaveBeenCalledWith('활동 시간을 저장했어요.', 'success')
    expect(screen.getByText('22:00 ~ 06:00')).toBeInTheDocument()
  })

  it('목록 행은 스위치와 수정만 두고 삭제는 수정 창 안 확인창으로 처리한다', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    render(<RoutinePage />)

    await screen.findByText('아침 스트레칭')
    expect(screen.getByRole('heading', { level: 1, name: '루틴' })).toHaveClass('sr-only')
    expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument()

    // 스위치 토글
    const sw = screen.getByRole('switch', { name: '아침 스트레칭 켜기/끄기' })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(sw)
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7/enabled', { enabled: false }))

    // 수정 모달 → 삭제 → ㉮ 확인창
    fireEvent.click(screen.getByRole('button', { name: '아침 스트레칭 수정' }))
    const editDialog = screen.getByRole('dialog', { name: '루틴 수정' })
    expect(editDialog.firstElementChild).toHaveClass('px-dlg')
    expect(within(editDialog).getByLabelText('루틴명')).toHaveValue('아침 스트레칭')

    expect(within(editDialog).getByRole('button', { name: '삭제' })).toHaveClass('px-btn-sec', 'px-btn-sec-danger')
    fireEvent.click(within(editDialog).getByRole('button', { name: '삭제' }))
    const confirmDialog = screen.getByRole('dialog', { name: '루틴 삭제' })
    expect(within(confirmDialog).getByText('이 루틴을 삭제할까요? 이미 생성된 태스크는 남아 있어요.')).toBeInTheDocument()

    fireEvent.click(within(confirmDialog).getByRole('button', { name: '취소' }))
    expect(mocks.delete).not.toHaveBeenCalled()

    fireEvent.click(within(editDialog).getByRole('button', { name: '삭제' }))
    const confirmDialog2 = screen.getByRole('dialog', { name: '루틴 삭제' })
    fireEvent.click(within(confirmDialog2).getByRole('button', { name: '삭제' }))
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/routines/7'))
    expect(confirmSpy).not.toHaveBeenCalled()
  })

  it('꺼진 루틴은 접기 묶음에 모으고 펼치면 수정·스위치를 노출한다', async () => {
    mocks.get.mockResolvedValue({ data: [routine, disabledRoutine] })
    render(<RoutinePage />)

    await screen.findByText('아침 스트레칭')
    expect(screen.queryByText('주말 독서')).not.toBeInTheDocument()

    const foldBtn = screen.getByRole('button', { name: /꺼진 루틴 1개/ })
    expect(foldBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(foldBtn)
    expect(foldBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('주말 독서')).toBeInTheDocument()
  })

  it('창 focus가 오면 목록을 다시 받고 열린 모달 입력은 덮지 않는다', async () => {
    render(<RoutinePage />)
    await screen.findByText('아침 스트레칭')

    fireEvent.click(screen.getByRole('button', { name: '아침 스트레칭 수정' }))
    const nameInput = screen.getByLabelText('루틴명')
    fireEvent.change(nameInput, { target: { value: '고치는 중' } })

    mocks.get.mockResolvedValue({ data: [{ ...routine, name: '서버에서 바뀜' }] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(screen.getByText('서버에서 바뀜')).toBeInTheDocument())
    expect(screen.getByLabelText('루틴명')).toHaveValue('고치는 중')
  })

  it('활성 토글 뒤에 도착한 옛 자동 갱신 응답은 화면을 되돌리지 않는다', async () => {
    render(<RoutinePage />)
    await screen.findByText('아침 스트레칭')
    let resolveAuto
    mocks.get
      .mockImplementationOnce(() => new Promise((resolve) => { resolveAuto = resolve }))
      .mockResolvedValue({ data: [{ ...routine, enabled: false }] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })

    fireEvent.click(screen.getByRole('switch', { name: '아침 스트레칭 켜기/끄기' }))
    expect(await screen.findByRole('button', { name: /꺼진 루틴 1개/ })).toBeInTheDocument()

    await act(async () => { resolveAuto({ data: [routine] }) })
    expect(screen.getByRole('button', { name: /꺼진 루틴 1개/ })).toBeInTheDocument()
  })

  it('새 루틴 ㉮ 창에서 반복·시각·기간 payload를 저장하고 임시저장 복원을 지원한다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('등록된 루틴이 없어요.')
    expect(screen.queryByText(/등록해보세요/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ 새 루틴' }))
    const dialog = screen.getByRole('dialog', { name: '새 루틴' })
    expect(within(dialog).getByRole('button', { name: '루틴 만들기' })).toBeDisabled()

    fireEvent.change(within(dialog).getByLabelText('루틴명'), { target: { value: '주간 정리' } })
    expect(within(dialog).getByRole('button', { name: '루틴 만들기' })).toBeDisabled()
    expect(within(dialog).queryByRole('button', { name: '루틴', exact: true })).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '건강', exact: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: '요일', exact: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: '월', exact: true }))

    fireEvent.click(within(dialog).getByRole('checkbox', { name: '시작 시각 지정' }))
    fireEvent.change(within(dialog).getByLabelText('시작 시각'), { target: { value: '08:00' } })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '마감 시각 지정' }))
    fireEvent.change(within(dialog).getByLabelText('마감 시각'), { target: { value: '09:00' } })
    fireEvent.change(within(dialog).getByLabelText('시작일'), { target: { value: '2026-09-15' } })
    fireEvent.change(within(dialog).getByLabelText(/종료일/), { target: { value: '2026-10-15' } })

    // 닫기 경고 → 닫기 → 다시 열면 임시저장 복원
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    const guardDlg = screen.getByRole('dialog', { name: '저장하지 않은 내용' })
    fireEvent.click(within(guardDlg).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog', { name: '새 루틴' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ 새 루틴' }))
    const reopened = screen.getByRole('dialog', { name: '새 루틴' })
    expect(within(reopened).getByText('임시저장한 내용을 불러왔어요.')).toBeInTheDocument()
    expect(within(reopened).getByLabelText('루틴명')).toHaveValue('주간 정리')

    fireEvent.click(within(reopened).getByRole('button', { name: '루틴 만들기' }))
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

  it('종료일 지우기는 이름표 줄 글자 링크이고, 겹친 44 영역이 아래 종료일 칸 클릭을 가져가지 않게 칸이 relative다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('등록된 루틴이 없어요.')

    fireEvent.click(screen.getByRole('button', { name: '+ 새 루틴' }))
    const dialog = screen.getByRole('dialog', { name: '새 루틴' })
    const endDate = within(dialog).getByLabelText(/종료일/)
    fireEvent.change(endDate, { target: { value: '2026-10-15' } })

    const clear = within(dialog).getByRole('button', { name: '종료일 지우기' })
    expect(clear).toHaveClass('px-tbtn', 'px-tbtn-inline')
    expect(endDate).toHaveClass('relative')
    fireEvent.click(clear)
    expect(endDate).toHaveValue('')
  })

  it('월간 날짜와 주차 반복 칸과 말일 체크를 제공한다', async () => {
    mocks.get.mockResolvedValue({ data: [] })
    render(<RoutinePage />)
    await screen.findByText('등록된 루틴이 없어요.')

    fireEvent.click(screen.getByRole('button', { name: '+ 새 루틴' }))
    const dialog = screen.getByRole('dialog', { name: '새 루틴' })

    fireEvent.click(within(dialog).getByRole('button', { name: '날짜', exact: true }))
    const firstDay = within(dialog).getByRole('button', { name: '1', exact: true })
    expect(firstDay).toHaveClass('px-cell')
    expect(firstDay).toHaveAttribute('aria-pressed', 'false')
    expect(within(dialog).getByRole('checkbox', { name: '없는 날짜는 말일에 실행' })).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '주차', exact: true }))
    const firstWeek = within(dialog).getByRole('button', { name: '첫째', exact: true })
    expect(firstWeek).toHaveClass('px-cell')
    // 고르는 칸 글자는 .px-cell의 13 그대로다(스펙 §6.1) — 글자 크기를 덮어쓰지 않는다
    expect(firstWeek.className).not.toMatch(/\btext-(xs|sm|\[)/)
    expect(firstWeek).toHaveAttribute('aria-pressed', 'true')
  })

  it('불러오기 실패 시 빈 상태 대신 실패 문구와 다시 시도를 보여준다', async () => {
    mocks.get.mockRejectedValueOnce(new Error('boom'))
    render(<RoutinePage />)
    expect(await screen.findByText('루틴을 불러오지 못했어요.')).toBeInTheDocument()
    expect(screen.queryByText('등록된 루틴이 없어요.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('아침 스트레칭')).toBeInTheDocument()
  })

  async function editAndSave(routineData, pickLabel) {
    mocks.get.mockResolvedValue({ data: [routineData] })
    render(<RoutinePage />)
    fireEvent.click(await screen.findByRole('button', { name: `${routineData.name} 수정` }))
    const dialog = screen.getByRole('dialog', { name: '루틴 수정' })
    if (pickLabel) fireEvent.click(within(dialog).getByRole('button', { name: pickLabel, exact: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: '저장', exact: true }))
  }

  it('카테고리를 바꿔 저장하면 확인 창이 뜨고 예/아니오/Esc를 구분한다', async () => {
    await editAndSave(routine, '건강')
    const confirmDlg = await screen.findByRole('dialog', { name: '카테고리 변경' })
    expect(within(confirmDlg).getByText('이전에 실행했던 루틴의 카테고리도 수정할까요?')).toBeInTheDocument()
    expect(within(confirmDlg).getByText('업무 → 건강')).toBeInTheDocument()
    expect(mocks.patch).not.toHaveBeenCalled()

    // Esc로 닫으면 저장하지 않는다
    fireEvent(confirmDlg, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '카테고리 변경' })).not.toBeInTheDocument())
    expect(mocks.patch).not.toHaveBeenCalled()

    // 다시 저장 → 예 = applyCategoryToPast: true
    fireEvent.click(within(screen.getByRole('dialog', { name: '루틴 수정' })).getByRole('button', { name: '저장' }))
    const confirmDlg2 = await screen.findByRole('dialog', { name: '카테고리 변경' })
    fireEvent.click(within(confirmDlg2).getByRole('button', { name: '예' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7', expect.objectContaining({
      category: 'HEALTH',
      applyCategoryToPast: true,
    })))
  })

  it('카테고리 변경 확인창 아니오는 applyCategoryToPast false로 저장한다', async () => {
    await editAndSave({ ...routine, category: null }, '건강')
    const confirmDlg = await screen.findByRole('dialog', { name: '카테고리 변경' })
    expect(within(confirmDlg).getByText('루틴 → 건강')).toBeInTheDocument()
    fireEvent.click(within(confirmDlg).getByRole('button', { name: '아니오' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/routines/7', expect.objectContaining({
      category: 'HEALTH',
      applyCategoryToPast: false,
    })))
  })
})
