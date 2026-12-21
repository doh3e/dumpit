/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ShopPage from './ShopPage'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  refreshCoins: vi.fn(),
  showToast: vi.fn(),
  equipments: { BACKGROUND: 'bg.candy' },
}))

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: {
      get: mocks.get,
      post: mocks.post,
      put: mocks.put,
      delete: mocks.delete,
    },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { email: 'tester@example.com', equipments: mocks.equipments },
    refreshCoins: mocks.refreshCoins,
  }),
}))

vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}))

const longName = '아주 긴 한국어 상품명으로 좁은 화면과 큰 글자에서도 카드 바깥으로 넘치지 않아야 하는 은하 배경 테마 상품 이름입니다'
const longDescription = '집중할 내용을 편안하게 구분하면서도 레트로 우주의 분위기를 유지하는 설명입니다.'

const backgroundItems = [
  {
    code: 'bg.candy',
    name: '캔디 배경',
    description: '보유한 배경',
    price: 90,
    type: 'THEME',
    slot: 'BACKGROUND',
    tier: 'COLOR',
    owned: true,
    equipped: true,
  },
  {
    code: 'bg.galaxy',
    name: longName,
    description: longDescription,
    price: 120,
    type: 'THEME',
    slot: 'BACKGROUND',
    tier: 'CONCEPT',
    owned: false,
    equipped: false,
  },
]

const planetItem = {
  code: 'planet.galaxy',
  name: '나선 은하',
  description: '대시보드에서 만나는 행성',
  price: 150,
  type: 'THEME',
  slot: 'PLANET',
  tier: 'CONCEPT',
  owned: true,
  equipped: false,
}

const pomodoroItem = {
  code: 'pomo.candy',
  name: '캔디 뽀모도로',
  description: '집중과 휴식 색상',
  price: 90,
  type: 'THEME',
  slot: 'POMODORO',
  tier: 'COLOR',
  owned: true,
  equipped: false,
}

const stickerItem = {
  code: 'sticker.star',
  name: '별',
  description: '빛나는 항목에 붙여요.',
  price: 100,
  type: 'STICKER',
  slot: 'STICKER',
  tier: 'COLOR',
  owned: false,
  equipped: false,
}

function catalog(coinBalance = 300) {
  return { data: { coinBalance, items: [...backgroundItems, pomodoroItem, planetItem, stickerItem] } }
}

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
})

describe('ShopPage', () => {
  beforeEach(() => {
    document.documentElement.dataset.theme = 'light'
    mocks.equipments = { BACKGROUND: 'bg.candy' }
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    localStorage.setItem('dumpit_equipments', JSON.stringify({ BACKGROUND: 'bg.candy' }))
    mocks.get.mockReset().mockResolvedValue(catalog())
    mocks.post.mockReset().mockResolvedValue({ data: {} })
    mocks.put.mockReset().mockResolvedValue({ data: {} })
    mocks.delete.mockReset().mockResolvedValue({ data: {} })
    mocks.refreshCoins.mockReset()
    mocks.showToast.mockReset()
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    delete document.documentElement.dataset.skinBg
    delete document.documentElement.dataset.theme
    vi.restoreAllMocks()
  })

  it('탭 6개와 유일한 견본 상자(.px-frame)를 두고 화면에 입혀 보기·원래대로를 처리한다', async () => {
    render(<ShopPage />)

    const heading = await screen.findByRole('heading', { level: 1, name: '상점' })
    expect(heading).toHaveClass('sr-only')

    const tabNames = within(screen.getByRole('group', { name: '상점 분류' }))
      .getAllByRole('button')
      .map((btn) => btn.textContent)
    expect(tabNames).toEqual(['배경', '메뉴', '뽀모도로', '행성', '완료 축하', '스티커'])
    // 앱 상점 탭 띠처럼 콘텐츠 선 안에서 멈춘다 — 좁은 화면에서 탭이 띠 폭에 맞춰 줄을 바꾼다
    expect(screen.getByRole('group', { name: '상점 분류' }).querySelector('.px-strip')).toHaveClass('px-strip-fill')

    // 목록 행에는 구매 버튼이 없고, 오른쪽 견본 상자(.px-frame)에 집약된다
    const previewBox = screen.getByRole('complementary', { name: '상품 견본' })
    expect(previewBox).toHaveClass('px-frame', 'bg-card')
    expect(within(previewBox).getByText('뽀모도로 스킨이 없으면 뽀모도로도 이 색을 따라가요.')).toBeInTheDocument()

    // 미보유 은하 배경 행 선택 → 화면에 입혀 보기 → 하단 띠 '원래대로'
    fireEvent.click(screen.getByRole('button', { name: new RegExp(longName) }))
    expect(document.documentElement.dataset.skinBg).toBe('candy')
    fireEvent.click(within(previewBox).getByRole('button', { name: '화면에 입혀 보기' }))
    expect(document.documentElement.dataset.skinBg).toBe('galaxy')
    expect(screen.getByText(/입혀 보는 중 · .* · 아직 장착되지 않았어요/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '원래대로' }))
    expect(document.documentElement.dataset.skinBg).toBe('candy')
  })

  it('견본 상자는 현재 장착 상태 위에 선택한 상품만 바꿔 입힌다', async () => {
    mocks.equipments = { BACKGROUND: 'bg.candy', POMODORO: 'pomo.ocean' }
    render(<ShopPage />)
    await screen.findByRole('complementary', { name: '상품 견본' })

    // 배경 선택 시 장착된 뽀모도로(ocean)를 유지한다
    fireEvent.click(screen.getByRole('button', { name: new RegExp(longName) }))
    const bgPreview = screen.getByRole('img', { name: `${longName} 배경 견본` })
    expect(bgPreview).toHaveAttribute('data-skin-bg', 'galaxy')
    expect(bgPreview).toHaveAttribute('data-skin-pomodoro', 'ocean')

    // 뽀모도로 탭 선택 시 장착된 배경(candy)을 유지하고 뽀모도로만 바꾼다
    fireEvent.click(screen.getByRole('button', { name: '뽀모도로' }))
    const pomoPreview = screen.getByRole('img', { name: '캔디 뽀모도로 뽀모도로 견본' })
    expect(pomoPreview).toHaveAttribute('data-skin-bg', 'candy')
    expect(pomoPreview).toHaveAttribute('data-skin-pomodoro', 'candy')
  })

  it('보상은 분류 맨 아래에 출처와 함께 표시하고 판매하지 않는다', async () => {
    const data = catalog().data
    const planet = { code: 'planet.ach.comet', name: '혜성 행성', slot: 'PLANET', achievementTitle: '30일 연속 완료', equipped: false }
    data.earnedRewards = [planet, { code: 'sticker.ach.sprout', name: '새싹 배지', slot: 'STICKER', achievementTitle: '첫 할 일 완료', equipped: false }]
    mocks.get.mockResolvedValue({ data })
    render(<ShopPage />)
    fireEvent.click(await screen.findByRole('button', { name: '행성' }))
    const rewards = screen.getByRole('region', { name: '업적으로 획득' })
    expect(rewards.nextElementSibling).toBeNull()
    expect(rewards).not.toHaveTextContent('새싹 배지')
    fireEvent.click(within(rewards).getByRole('button', { name: /혜성 행성/ }))
    const preview = within(screen.getByRole('complementary', { name: '상품 견본' }))
    expect(preview.getByText('‘30일 연속 완료’ 업적으로 획득')).toBeVisible()
    mocks.get.mockResolvedValue({ data: { ...data, earnedRewards: [{ ...planet, equipped: true }, data.earnedRewards[1]] } })
    fireEvent.click(preview.getByRole('button', { name: '장착하기' }))
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/shop/equip', { code: planet.code }))
    fireEvent.click(await preview.findByRole('button', { name: '기본으로' }))
    expect(mocks.delete).toHaveBeenCalledWith('/shop/equip/PLANET')
    fireEvent.click(screen.getByRole('button', { name: '스티커' }))
    fireEvent.click(screen.getByRole('button', { name: /새싹 배지/ }))
    expect(preview.getByText('‘첫 할 일 완료’ 업적으로 획득')).toBeVisible()
    expect(preview.queryByRole('button', { name: /구매|장착/ })).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('행성 탭은 별도 확대 모달 없이 견본 상자 안에서 궤도선을 보여주고 장착한다', async () => {
    render(<ShopPage />)
    await screen.findByRole('complementary', { name: '상품 견본' })

    fireEvent.click(screen.getByRole('button', { name: '행성' }))
    const previewBox = screen.getByRole('complementary', { name: '상품 견본' })
    expect(within(previewBox).getByRole('img', { name: '나선 은하 행성 견본' })).toBeInTheDocument()
    expect(within(previewBox).getByText('지금')).toBeInTheDocument()
    expect(within(previewBox).queryByRole('button', { name: '화면에 입혀 보기' })).not.toBeInTheDocument()

    fireEvent.click(within(previewBox).getByRole('button', { name: '장착하기' }))
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/shop/equip', { code: 'planet.galaxy' }))
  })

  it('구매 확인 ㉮ 창에서 차감 내역을 보여주고 구매 성공 시 느낌표 없는 토스트를 띄운다', async () => {
    render(<ShopPage />)
    await screen.findByRole('complementary', { name: '상품 견본' })

    fireEvent.click(screen.getByRole('button', { name: new RegExp(longName) }))
    const previewBox = screen.getByRole('complementary', { name: '상품 견본' })
    fireEvent.click(within(previewBox).getByRole('button', { name: '구매' }))

    const dialog = screen.getByRole('dialog', { name: '상품 구매' })
    expect(dialog.firstElementChild).toHaveClass('px-dlg')
    expect(within(dialog).getByText('300')).toBeInTheDocument()
    expect(within(dialog).getByText('−120')).toBeInTheDocument()
    expect(within(dialog).getByText('180')).toBeInTheDocument()
    expect(within(dialog).getByText('사면 바로 장착돼요.')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '구매하기' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/shop/purchase', { code: 'bg.galaxy' }))
    expect(mocks.showToast).toHaveBeenCalledWith(expect.stringContaining('샀어요. 바로 장착했어요.'), 'success')
    expect(mocks.showToast.mock.calls[0][0]).not.toContain('!')
  })

  it('코인이 부족하면 행과 견본 상자에서 부족 금액을 알리고 구매를 막는다', async () => {
    mocks.get.mockResolvedValue(catalog(100))
    render(<ShopPage />)
    await screen.findByRole('complementary', { name: '상품 견본' })

    fireEvent.click(screen.getByRole('button', { name: new RegExp(longName) }))
    const previewBox = screen.getByRole('complementary', { name: '상품 견본' })
    expect(within(previewBox).getByText('20코인이 모자라요.')).toBeInTheDocument()
    expect(within(previewBox).getByRole('button', { name: '코인 부족' })).toBeDisabled()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('불러오기 실패 시 다시 시도를 제공하고 장착 실패는 공통 오류 토스트로 알린다', async () => {
    mocks.get.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(catalog())
    mocks.put.mockRejectedValueOnce(new Error('fail'))
    render(<ShopPage />)

    expect(await screen.findByText('상점을 불러오지 못했어요.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await screen.findByRole('complementary', { name: '상품 견본' })

    fireEvent.click(screen.getByRole('button', { name: '행성' }))
    fireEvent.click(screen.getByRole('button', { name: '장착하기' }))
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('장착을 바꾸지 못했어요.', 'error'))
  })

  it('아이콘 출처 링크가 번들에 포함한 라이선스 고지를 연다', async () => {
    render(<ShopPage />)
    await screen.findByRole('complementary', { name: '상품 견본' })
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.includes('licenses/'))
    expect(links.map((a) => a.getAttribute('href').replace(/^.*licenses\//, 'licenses/'))).toEqual([
      'licenses/pixel-icons.txt',
    ])
    expect(screen.getByText('아이콘: HackerNoon·Streamline(CC BY 4.0)')).toHaveAttribute('target', '_blank')
  })
})
