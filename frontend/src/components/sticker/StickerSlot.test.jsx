/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StickerSlot, StickerTray } from './StickerSlot'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: { get: mocks.get } }
})

const STAR_ONLY = { data: { items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }] } }

function renderTray(props = {}) {
  return render(
    <MemoryRouter>
      <StickerTray id="sticker-tray" current={null} onSelect={vi.fn()} {...props} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue(STAR_ONLY)
  // 모듈 캐시를 비워 테스트마다 /shop/catalog를 새로 부르게 한다
  window.dispatchEvent(new Event('dumpit:catalog-updated'))
})

afterEach(() => {
  cleanup()
})

describe('StickerSlot', () => {
  it("빈 슬롯은 '스티커 붙이기' 버튼, 누르면 onToggle", () => {
    const onToggle = vi.fn()
    render(<StickerSlot current={null} open={false} onToggle={onToggle} trayId="sticker-tray" />)

    const slot = screen.getByRole('button', { name: '스티커 붙이기' })
    expect(slot).toHaveClass('px-sticker-slot')
    expect(slot).toHaveAttribute('aria-expanded', 'false')
    expect(slot).toHaveAttribute('aria-controls', 'sticker-tray')
    // 점선 원은 정수 좌표 도트 SVG다(둥근 모서리·radial 금지)
    const ring = slot.querySelector('svg')
    expect(ring).toHaveAttribute('aria-hidden', 'true')
    expect(ring).toHaveAttribute('shape-rendering', 'crispEdges')
    expect(slot.querySelector('img')).not.toBeInTheDocument()

    fireEvent.click(slot)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('붙은 스티커는 32px 그림과 부착된 스티커 이름을 보이고, 열리면 aria-expanded가 true다', () => {
    render(<StickerSlot current="sticker.star" open onToggle={vi.fn()} trayId="sticker-tray" />)

    const slot = screen.getByRole('button', { name: '부착된 스티커: 별' })
    expect(slot).toHaveAttribute('aria-expanded', 'true')
    const img = slot.querySelector('img')
    expect(img).toHaveAttribute('width', '32')
    expect(img).toHaveClass('h-8', 'w-8')
    expect(img).toHaveStyle({ imageRendering: 'pixelated' })
  })

  it('열린 슬롯에서 Esc는 기본 동작(모달 닫기)을 막고 onToggle로 닫는다', () => {
    const onToggle = vi.fn()
    const view = render(<StickerSlot current={null} open={false} onToggle={onToggle} trayId="sticker-tray" />)
    const slot = screen.getByRole('button', { name: '스티커 붙이기' })
    expect(fireEvent.keyDown(slot, { key: 'Escape' })).toBe(true)
    expect(onToggle).not.toHaveBeenCalled()

    view.rerender(<StickerSlot current={null} open onToggle={onToggle} trayId="sticker-tray" />)
    expect(fireEvent.keyDown(slot, { key: 'Escape' })).toBe(false)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('disabled면 누를 수 없지만 포커스는 잃지 않는다(aria-disabled)', () => {
    const onToggle = vi.fn()
    render(<StickerSlot current={null} open={false} onToggle={onToggle} trayId="sticker-tray" disabled />)
    const slot = screen.getByRole('button', { name: '스티커 붙이기' })
    expect(slot).toHaveAttribute('aria-disabled', 'true')
    expect(slot).not.toHaveAttribute('disabled')
    slot.focus()
    expect(slot).toHaveFocus()
    fireEvent.click(slot)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('title은 접근 이름과 같다', () => {
    render(<StickerSlot current="sticker.star" open={false} onToggle={vi.fn()} trayId="sticker-tray" />)
    expect(screen.getByRole('button', { name: '부착된 스티커: 별' })).toHaveAttribute('title', '부착된 스티커: 별')
  })
})

describe('StickerTray', () => {
  it("트레이 머리에 '스티커' 글자가 있다", async () => {
    renderTray()

    const tray = screen.getByRole('group', { name: '스티커' })
    expect(tray).toHaveAttribute('id', 'sticker-tray')
    expect(tray).toHaveClass('px-sticker-tray')
    expect(within(tray).getByText('스티커')).toHaveClass('px-sticker-tray-title')
    await within(tray).findByRole('button', { name: '스티커 별' })
    expect(mocks.get).toHaveBeenCalledWith('/shop/catalog')
    const shop = within(tray).getByRole('link', { name: '상점에서 더 보기' })
    expect(shop).toHaveAttribute('href', '/shop')
    expect(shop).toHaveClass('px-tbtn')
  })

  it('떼기는 current가 있을 때만 보이고 onSelect(null)', async () => {
    const onSelect = vi.fn()
    const view = renderTray({ onSelect })
    await screen.findByRole('button', { name: '스티커 별' })
    expect(screen.queryByRole('button', { name: '스티커 떼기' })).not.toBeInTheDocument()

    view.rerender(
      <MemoryRouter>
        <StickerTray id="sticker-tray" current="sticker.star" onSelect={onSelect} />
      </MemoryRouter>,
    )
    const detach = screen.getByRole('button', { name: '스티커 떼기' })
    expect(detach).toHaveClass('px-tbtn', 'px-tbtn-danger')
    fireEvent.click(detach)
    expect(onSelect).toHaveBeenCalledWith(null)
  })

  it('고른 칸은 aria-pressed=true', async () => {
    mocks.get.mockResolvedValue({
      data: { items: [
        { type: 'STICKER', owned: true, code: 'sticker.star' },
        { type: 'STICKER', owned: true, code: 'sticker.heart' },
      ] },
    })
    const onSelect = vi.fn()
    renderTray({ current: 'sticker.star', onSelect })

    const star = await screen.findByRole('button', { name: '스티커 별' })
    const heart = screen.getByRole('button', { name: '스티커 하트' })
    expect(star).toHaveClass('px-cell')
    expect(star).toHaveAttribute('aria-pressed', 'true')
    expect(heart).toHaveAttribute('aria-pressed', 'false')
    // 16px 원본을 정수배(32)로만 키운다
    const img = star.querySelector('img')
    expect(img).toHaveAttribute('width', '32')
    expect(img).toHaveClass('h-8', 'w-8')
    expect(img).toHaveStyle({ imageRendering: 'pixelated' })
    expect(star.parentElement).toHaveClass('px-sticker-grid')

    fireEvent.click(heart)
    expect(onSelect).toHaveBeenCalledWith('sticker.heart')
  })

  it('disabled면 칸을 눌러도 onSelect가 불리지 않는다', async () => {
    const onSelect = vi.fn()
    renderTray({ current: 'sticker.star', onSelect, disabled: true })

    const star = await screen.findByRole('button', { name: '스티커 별' })
    expect(star).toBeDisabled()
    fireEvent.click(star)
    fireEvent.click(screen.getByRole('button', { name: '스티커 떼기' }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('업적으로 얻은 전용 스티커도 ownedStickers 목록에서 보인다', async () => {
    mocks.get.mockResolvedValue({
      data: {
        items: [{ type: 'STICKER', owned: true, code: 'sticker.star' }],
        ownedStickers: ['sticker.star', 'sticker.ach.sprout', 'sticker.ach.medal'],
      },
    })
    renderTray()

    expect(await screen.findByRole('button', { name: '스티커 별' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '스티커 새싹 배지' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '스티커 백 개 메달' })).toBeInTheDocument()
  })

  it('가진 스티커가 없으면 빈 안내와 상점 링크 하나만 보인다', async () => {
    mocks.get.mockResolvedValue({ data: { items: [] } })
    renderTray()

    expect(await screen.findByText('보유한 스티커가 없어요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '상점에서 스티커를 살 수 있어요' })).toHaveAttribute('href', '/shop')
    expect(screen.queryByRole('link', { name: '상점에서 더 보기' })).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/해보세요/)
  })

  it('Esc는 기본 동작(모달 닫기)을 막고 onClose를 부른다', async () => {
    const onClose = vi.fn()
    renderTray({ onClose })
    const star = await screen.findByRole('button', { name: '스티커 별' })
    expect(fireEvent.keyDown(star, { key: 'Escape' })).toBe(false)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
