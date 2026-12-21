/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AchievementsPage from './AchievementsPage'
import MyPage from './MyPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  refreshCoins: vi.fn(),
  showToast: vi.fn(),
  equipments: {},
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: {
      get: mocks.get,
      patch: mocks.patch,
      put: mocks.put,
      delete: mocks.delete,
    },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    refreshCoins: mocks.refreshCoins,
    user: { email: 'tester@example.com', equipments: mocks.equipments },
  }),
}))

vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}))

const profile = {
  nickname: '계피',
  email: 'tester@example.com',
  picture: null,
  bio: '아침형 인간이 되는 중.',
}

const achievementsData = {
  achievedCount: 2,
  totalCount: 12,
  items: [
    {
      code: 'task.first',
      title: '첫 할 일 완료',
      icon: 'sprout',
      current: 1,
      target: 1,
      unit: '',
      achieved: true,
      achievedAt: '2026-06-02T09:00:00',
      rewardItemCode: 'sticker.ach.sprout',
      rewardItemName: '새싹 배지',
      rewardSlot: 'STICKER',
    },
    {
      code: 'task.done_500',
      title: '할 일 500개 완료',
      icon: 'target',
      current: 500,
      target: 500,
      unit: '',
      achieved: true,
      achievedAt: '2026-11-30T21:00:00',
      rewardItemCode: 'planet.ach.aurora',
      rewardItemName: '오로라 행성',
      rewardSlot: 'PLANET',
    },
    {
      code: 'streak.30',
      title: '30일 연속 완료',
      icon: 'calendar',
      current: 12,
      target: 30,
      unit: '',
      achieved: false,
      achievedAt: null,
      rewardItemCode: 'planet.ach.comet',
      rewardItemName: '혜성 행성',
      rewardSlot: 'PLANET',
    },
    {
      code: 'pomo.50h',
      title: '뽀모도로 누적 50시간',
      icon: 'tomato',
      current: 21,
      target: 50,
      unit: '시간',
      achieved: false,
      achievedAt: null,
      rewardItemCode: 'planet.ach.chrono',
      rewardItemName: '시계 행성',
      rewardSlot: 'PLANET',
    },
  ],
  newlyAchieved: [],
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MyPage />
    </MemoryRouter>,
  )
}

describe('MyPage (mypage_v2)', () => {
  beforeEach(() => {
    mocks.equipments = {}
    mocks.get.mockReset().mockImplementation((url) => {
      if (url === '/me/profile') return Promise.resolve({ data: profile })
      if (url === '/tasks/overdue') return Promise.resolve({ data: [] })
      if (url === '/me/settings') return Promise.resolve({ data: { aiMemory: '운동은 오전에 계획해줘.' } })
      if (url === '/me/achievements') return Promise.resolve({ data: achievementsData })
      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    mocks.patch.mockReset().mockImplementation((url, body) => {
      if (url === '/me/profile') return Promise.resolve({ data: { ...profile, bio: body.bio } })
      if (url === '/me/settings') return Promise.resolve({ data: { aiMemory: body.aiMemory } })
      return Promise.resolve({ data: {} })
    })
    mocks.put.mockReset().mockResolvedValue({ data: { message: '장착했어요.' } })
    mocks.delete.mockReset().mockResolvedValue({ data: { message: '기본으로 되돌렸어요.' } })
    mocks.refreshCoins.mockReset().mockResolvedValue(undefined)
    mocks.showToast.mockReset()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('유일한 .px-frame 프로필 상자와 통계 링크를 그리고 레거시·탈퇴·AI 코칭 문구를 제거한다', async () => {
    renderPage()

    const heading = await screen.findByRole('heading', { level: 1, name: '마이페이지' })
    expect(heading).toHaveClass('sr-only')

    const profileSection = screen.getByRole('region', { name: '프로필' })
    expect(profileSection).toHaveClass('px-frame')
    // 바깥 2px 테두리를 좌우 여백 2로 안에 들여 보이는 가장자리를 타일(.px-tile margin 2)과 맞춘다
    expect(profileSection).toHaveClass('mx-[2px]')
    // 타일 사이: 간격 8 + 여백 2·2 − 테두리 2·2 = 보이는 8(앱 타일 띠와 같다)
    expect(screen.getByRole('navigation', { name: '내 기록' })).toHaveClass('gap-2')
    expect(within(profileSection).getByText('계피')).toBeInTheDocument()
    expect(within(profileSection).getByText('tester@example.com')).toBeInTheDocument()
    expect(profileSection.querySelector('.rounded-full')).toBeNull()

    const achLink = screen.getByRole('link', { name: /업적/ })
    expect(achLink).toHaveAttribute('href', '/mypage/achievements')
    expect(screen.queryByText('이룬 업적')).not.toBeInTheDocument()
    const memory = screen.getByRole('region', { name: 'AI 메모리' })
    expect(profileSection.compareDocumentPosition(memory) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const statsLink = screen.getByRole('link', { name: /통계/ })
    expect(statsLink).toHaveAttribute('href', '/mypage/stats')
    expect(statsLink).toHaveTextContent('기록 보기')

    expect(screen.getByText('기한 지난 할 일이 없어요.')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('훌륭해요')
    expect(document.body.textContent).not.toContain('별빛 로그')
    expect(document.body.textContent).not.toContain('회원 탈퇴')
    expect(document.body.textContent).not.toContain('AI가 기억할 내용')
    expect(document.body.textContent).not.toContain('대시보드에서 더 보기')
  })

  it('섹션 순서: 내 정보 → AI 메모리 → 통계·업적 타일 → 기한 지난 할 일', async () => {
    renderPage()
    const profileSection = await screen.findByRole('region', { name: '프로필' })
    const memory = screen.getByRole('region', { name: 'AI 메모리' })
    const stats = screen.getByRole('link', { name: /통계/ })
    const ach = screen.getByRole('link', { name: /업적/ })
    const overdueSection = screen.getByRole('region', { name: '기한 지난 할 일' })
    const chain = [profileSection, memory, stats, ach, overdueSection]
    for (let i = 0; i < chain.length - 1; i += 1) {
      expect(chain[i].compareDocumentPosition(chain[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(stats).toHaveClass('px-tile')
    expect(ach).toHaveClass('px-tile')
  })

  it("업적 타일 값은 '{achDoneCount} / {achTotal}'이다", async () => {
    renderPage()
    const ach = await screen.findByRole('link', { name: /업적/ })
    await waitFor(() => expect(within(ach).getByText('2 / 12')).toHaveClass('px-tile-value', 'font-dungeon'))
  })

  it('숫자 값 타일만 둥근모이고 기록 보기는 본문 글꼴이다', async () => {
    renderPage()
    const stats = await screen.findByRole('link', { name: /통계/ })
    expect(within(stats).getByText('기록 보기')).not.toHaveClass('font-dungeon')
  })

  it("업적을 못 불러오면 값은 '—'이고 링크는 동작한다", async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/me/achievements' ? Promise.reject(new Error('boom')) : base(url, ...rest)
    ))
    renderPage()
    await screen.findByText('업적을 불러오지 못했어요.')
    const ach = screen.getByRole('link', { name: /업적/ })
    expect(within(ach).getByText('—')).toBeInTheDocument()
    expect(ach).toHaveAttribute('href', '/mypage/achievements')
  })

  it('상점 타일이 없다', async () => {
    renderPage()
    await screen.findByRole('region', { name: '프로필' })
    expect(screen.queryByRole('link', { name: /상점/ })).not.toBeInTheDocument()
  })

  it('자기소개가 비어 있으면 권유 문구 없이 자기소개가 없어요를 표시하고 인라인 ㉯ 편집을 지원한다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/me/profile'
        ? Promise.resolve({ data: { ...profile, bio: '' } })
        : base(url, ...rest)
    ))

    renderPage()
    const profileSection = await screen.findByRole('region', { name: '프로필' })
    expect(within(profileSection).getByText('자기소개가 없어요')).toBeInTheDocument()

    fireEvent.click(within(profileSection).getByRole('button', { name: '수정' }))
    const input = within(profileSection).getByRole('textbox', { name: '자기소개' })
    expect(input).toHaveClass('px-field')
    expect(input).toHaveAttribute('maxlength', '500')
    expect(input).toHaveFocus()
    expect(within(profileSection).getByText('0 / 500')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '취소할 소개' } })
    expect(within(profileSection).getByText('6 / 500')).toBeInTheDocument()
    fireEvent.click(within(profileSection).getByRole('button', { name: '취소' }))
    expect(within(profileSection).getByText('자기소개가 없어요')).toBeInTheDocument()

    fireEvent.click(within(profileSection).getByRole('button', { name: '수정' }))
    fireEvent.change(within(profileSection).getByRole('textbox', { name: '자기소개' }), { target: { value: '새 자기소개' } })
    fireEvent.click(within(profileSection).getByRole('button', { name: '저장' }))

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/me/profile', { bio: '새 자기소개' }))
    expect(await within(profileSection).findByText('새 자기소개')).toBeInTheDocument()
    expect(mocks.showToast).toHaveBeenCalledWith('자기소개를 저장했어요.', 'success')
    expect(window.alert).not.toHaveBeenCalled()
  })

  it('업적 진행 중·이룬 업적·전용 꾸미기 미리보기와 행성 장착/해제를 제공한다', async () => {
    render(<MemoryRouter><AchievementsPage /></MemoryRouter>)
    await screen.findByText('이룬 업적')
    expect(screen.getByRole('link', { name: '마이페이지' })).toHaveAttribute('href', '/mypage')
    const achSection = await screen.findByRole('region', { name: '업적' })
    expect(within(achSection).getByText('2 / 12')).toBeInTheDocument()
    expect(within(achSection).getByText('업적을 이루면 상점에서 살 수 없는 꾸미기를 하나씩 받아요.')).toBeInTheDocument()
    expect(within(achSection).getByText('진행 중')).toBeInTheDocument()
    expect(within(achSection).getByText('이룬 업적')).toBeInTheDocument()

    // 진행 중 행: 20칸 .px-cells, 진행 숫자, ? 슬롯
    const progressBar = within(achSection).getByRole('progressbar', { name: '30일 연속 완료 진행도' })
    expect(progressBar).toHaveClass('px-cells')
    expect(progressBar.querySelectorAll('i')).toHaveLength(20)
    expect(within(achSection).getByText('12 / 30')).toBeInTheDocument()
    expect(within(achSection).getByText('21 / 50시간')).toBeInTheDocument()
    expect(within(achSection).getAllByRole('img', { name: '꾸미기 — 아직 받지 않음' })).toHaveLength(2)

    // 이룬 업적 행: 달성일 + 32px 전용 PNG 미리보기
    expect(within(achSection).getByText('6/2 달성')).toBeInTheDocument()
    expect(within(achSection).getByText('11/30 달성')).toBeInTheDocument()
    const sproutImg = within(achSection).getByRole('img', { name: '새싹 배지' })
    expect(sproutImg).toHaveAttribute('width', '32')
    const auroraImg = within(achSection).getByRole('img', { name: '오로라 행성' })
    expect(auroraImg).toHaveAttribute('width', '32')

    // PLANET 보상만 장착 버튼 표시 → 클릭 시 PUT /shop/equip { code } → 장착 중 → 재클릭 시 DELETE /shop/equip/PLANET
    const equipBtn = within(achSection).getByRole('button', { name: '장착' })
    fireEvent.click(equipBtn)
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/shop/equip', { code: 'planet.ach.aurora' }))
    expect(mocks.refreshCoins).toHaveBeenCalled()
    expect(mocks.showToast).toHaveBeenCalledWith('행성을 장착했어요.', 'success')

    const equippedBtn = await within(achSection).findByRole('button', { name: '장착 중' })
    expect(equippedBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(equippedBtn)
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/shop/equip/PLANET'))
    expect(mocks.showToast).toHaveBeenCalledWith('기본 행성으로 되돌렸어요.', 'success')
  })

  it('newlyAchieved가 있으면 차분한 달성 토스트를 1회만 띄운다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/me/achievements'
        ? Promise.resolve({
            data: {
              ...achievementsData,
              newlyAchieved: [{ code: 'BRAINDUMP_30', title: '브레인덤프 30번' }],
            },
          })
        : base(url, ...rest)
    ))

    renderPage()
    await waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith(
        '‘브레인덤프 30번’을 이뤘어요 · 전용 꾸미기를 받았어요',
        'success',
      )
    })

    mocks.showToast.mockClear()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/me/achievements', { silent: true }))
    expect(mocks.showToast).not.toHaveBeenCalled()
  })

  it('업적 조회가 실패해도 프로필을 유지하고 업적만 다시 시도할 수 있다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/me/achievements' ? Promise.reject(new Error('boom')) : base(url, ...rest)
    ))

    renderPage()
    expect(await screen.findByText('계피')).toBeInTheDocument()
    expect(await screen.findByText('업적을 불러오지 못했어요.')).toBeInTheDocument()

    mocks.get.mockImplementation(base)
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('2 / 12')).toBeInTheDocument()
  })

  it('기한 지난 할 일을 체크 완료하면 공통 토스트를 띄우고 옛 자동 갱신 응답을 무시한다', async () => {
    const overdueTask = {
      taskId: 5,
      title: '세금 고지서 확인',
      category: 'CHORE',
      estimatedMinutes: 10,
      deadline: '2026-12-08T18:00:00',
    }
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/tasks/overdue' ? Promise.resolve({ data: [overdueTask] }) : base(url, ...rest)
    ))

    renderPage()
    expect(await screen.findByText('세금 고지서 확인')).toBeInTheDocument()
    expect(screen.getByText('집안일 · 10분 소요')).toBeInTheDocument()
    expect(screen.getByText('+5')).toBeInTheDocument()

    let resolveAuto
    mocks.get.mockImplementation((url, ...rest) => {
      if (url === '/tasks/overdue') return new Promise((resolve) => { resolveAuto = resolve })
      return base(url, ...rest)
    })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/tasks/overdue' ? Promise.resolve({ data: [] }) : base(url, ...rest)
    ))

    fireEvent.click(screen.getByRole('checkbox', { name: '세금 고지서 확인 완료' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/tasks/5', { status: 'DONE' }))
    await waitFor(() => expect(screen.queryByText('세금 고지서 확인')).not.toBeInTheDocument())
    expect(mocks.showToast).toHaveBeenCalledWith('‘세금 고지서 확인’ 끝냈어요 +5', 'success')
    expect(window.alert).not.toHaveBeenCalled()

    await act(async () => { resolveAuto({ data: [overdueTask] }) })
    expect(screen.queryByText('세금 고지서 확인')).not.toBeInTheDocument()
  })

  it('AI 메모리 인라인 ㉯ 편집에서 실패 시 오류 토스트를 띄우고 입력을 유지한 채 재시도한다', async () => {
    mocks.patch
      .mockRejectedValueOnce({ response: { data: { message: '저장할 수 없어요.' } } })
      .mockResolvedValueOnce({ data: { aiMemory: '오후에는 짧은 일을 추천해줘.' } })

    renderPage()
    const memSection = await screen.findByRole('region', { name: 'AI 메모리' })
    fireEvent.click(within(memSection).getByRole('button', { name: '수정' }))

    const input = within(memSection).getByRole('textbox', { name: 'AI 메모리' })
    expect(input).toHaveClass('px-field', 'px-field-on-bg')
    expect(input).toHaveAttribute('maxlength', '500')
    expect(input).toHaveFocus()

    fireEvent.change(input, { target: { value: ' 오후에는 짧은 일을 추천해줘. ' } })
    fireEvent.click(within(memSection).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('저장할 수 없어요.', 'error'))
    expect(window.alert).not.toHaveBeenCalled()
    expect(within(memSection).getByRole('textbox', { name: 'AI 메모리' })).toHaveValue(' 오후에는 짧은 일을 추천해줘. ')

    fireEvent.click(within(memSection).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenLastCalledWith('/me/settings', { aiMemory: '오후에는 짧은 일을 추천해줘.' }))
    expect(await within(memSection).findByText('오후에는 짧은 일을 추천해줘.')).toBeInTheDocument()
    expect(mocks.showToast).toHaveBeenLastCalledWith('AI 메모리를 저장했어요.', 'success')
  })

  it('페이지 전체 조회가 실패하면 오류 상태와 다시 시도를 제공한다', async () => {
    const base = mocks.get.getMockImplementation()
    mocks.get.mockImplementation((url, ...rest) => (
      url === '/me/profile' ? Promise.reject(new Error('network')) : base(url, ...rest)
    ))

    renderPage()
    expect(await screen.findByText('마이페이지를 불러오지 못했어요.')).toBeInTheDocument()

    mocks.get.mockImplementation(base)
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByText('계피')).toBeInTheDocument()
  })

  it('창 focus 자동 갱신은 silent로 보내며 프로필 편집 입력을 건드리지 않는다', async () => {
    renderPage()
    const profileSection = await screen.findByRole('region', { name: '프로필' })
    fireEvent.click(within(profileSection).getByRole('button', { name: '수정' }))
    fireEvent.change(within(profileSection).getByRole('textbox', { name: '자기소개' }), { target: { value: '쓰는 중' } })

    mocks.get.mockClear()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    const calls = mocks.get.mock.calls
    expect(calls.map(([url]) => url).sort()).toEqual(['/me/achievements', '/tasks/overdue'])
    expect(calls.every(([, config]) => config?.silent === true)).toBe(true)
    expect(within(profileSection).getByRole('textbox', { name: '자기소개' })).toHaveValue('쓰는 중')
  })
})
