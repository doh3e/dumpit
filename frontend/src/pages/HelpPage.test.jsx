/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import HelpPage from './HelpPage'

const EXPECTED_TITLES = [
  '베타 서비스와 AI 사용량',
  '대시보드',
  '브레인덤프',
  '아이디어',
  '루틴',
  '뽀모도로',
  '마이페이지와 업적',
]

describe('HelpPage', () => {
  afterEach(cleanup)

  it('숨은 h1, 화면 둘러보기 다시 보기 띠, 7개 글 목록과 유일한 .px-frame 읽기 상자를 렌더링한다', () => {
    const { container } = render(
      <MemoryRouter>
        <HelpPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: '도움말' })).toHaveClass('sr-only')
    expect(container.querySelectorAll('.px-frame')).toHaveLength(1)

    const replayLink = screen.getByRole('link', { name: /화면 둘러보기 다시 보기/ })
    expect(replayLink).toHaveAttribute('href', '/dashboard?tour=1')
    expect(replayLink).toHaveClass('bg-chip')

    const list = screen.getByRole('region', { name: '도움말 목록' })
    const buttons = within(list).getAllByRole('button')
    expect(buttons).toHaveLength(EXPECTED_TITLES.length)
    expect(buttons.map((b) => b.querySelector('.font-galmuri')?.textContent)).toEqual(EXPECTED_TITLES)
    expect(buttons[0]).toHaveAttribute('aria-current', 'true')
    expect(buttons[0]).toHaveClass('bg-primary-soft', 'text-on-primary-soft')
  })

  it('첫 글에 정확한 AI 사용량 비용(1·1·3·5·5·1점, 일일 100점)을 표시하고 구 용어나 감탄사가 없다', () => {
    render(
      <MemoryRouter>
        <HelpPage />
      </MemoryRouter>,
    )

    const reader = screen.getByRole('article', { name: '도움말 읽기' })
    expect(within(reader).getByText('일일 총 한도')).toBeInTheDocument()
    expect(within(reader).getByText('100')).toBeInTheDocument()
    expect(within(reader).getByText('태스크 추가 및 AI 분석')).toBeInTheDocument()
    expect(within(reader).getByText('우선순위 재분석')).toBeInTheDocument()
    expect(within(reader).getByText('서브태스크 제안')).toBeInTheDocument()
    expect(within(reader).getByText('브레인덤프 분석')).toBeInTheDocument()
    expect(within(reader).getByText('아이디어 분석')).toBeInTheDocument()
    expect(within(reader).getByText('아이디어를 태스크로 변환')).toBeInTheDocument()
    expect(within(reader).getByText('그 외 모든 활동')).toBeInTheDocument()
    expect(within(reader).getByText('무료')).toBeInTheDocument()

    const list = screen.getByRole('region', { name: '도움말 목록' })
    for (const title of EXPECTED_TITLES) {
      fireEvent.click(within(list).getByRole('button', { name: new RegExp(`^${title}`) }))
      const text = reader.textContent
      expect(text).not.toMatch(/아이디어 덤프|포모도로|하루일과표|확인했어요/)
      // 브랜드명 Dumpit! 외 감탄사 금지
      expect(text.replace(/Dumpit!/g, '')).not.toContain('!')
    }
  })
})
