// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import PixelSprite from './PixelSprite'

afterEach(cleanup)

const strip8 = { img: '/whale.png', frames: 8, fps: 5 }

describe('PixelSprite', () => {
  it('정적 이미지와 없는 스프라이트의 기존 경로를 유지한다', () => {
    const { container, rerender } = render(<PixelSprite sprite={{ img: '/planet.png' }} className="w-10" style={{ opacity: .5 }} />)
    expect(container.querySelector('img').getAttribute('src')).toBe('/planet.png')
    expect(container.querySelector('img').style.opacity).toBe('0.5')
    expect(container.querySelector('img').alt).toBe('')
    rerender(<PixelSprite />)
    expect(container.firstChild).toBeNull()
  })

  it.each([2, 3, 4, 5, 8, 10])('%i프레임을 슬롯 한 칸씩 진행할 CSS 값으로 전달한다', (frames) => {
    const { container } = render(<PixelSprite sprite={{ ...strip8, frames }} />)
    const strip = container.querySelector('.pixel-sprite-strip')
    expect(strip.style.getPropertyValue('--sprite-frames')).toBe(String(frames))
    expect(strip.style.getPropertyValue('--sprite-duration')).toBe(`${frames / 5}s`)
    expect(strip.style.getPropertyValue('--sprite-travel')).toBe('-100%')
    expect(strip.style.width).toBe(`${frames * 100}%`)
    expect(container.firstChild.getAttribute('aria-hidden')).toBe('true')
  })

  it('8프레임 행성은 슬롯 전체에 맞춘다', () => {
    const { container } = render(<PixelSprite sprite={strip8} />)
    const frame = container.querySelector('.pixel-sprite-frame')
    const strip = container.querySelector('.pixel-sprite-strip')
    expect(frame.style.width).toBe('100%')
    expect(strip.style.width).toBe('800%')
    expect(strip.style.getPropertyValue('--sprite-travel')).toBe('-100%')
  })
})
