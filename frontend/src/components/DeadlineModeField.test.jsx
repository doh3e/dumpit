// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import DeadlineModeField from './DeadlineModeField'

afterEach(cleanup)

const base = { mode: 'TODAY', onModeChange: () => {}, deadline: '', onDeadlineChange: () => {} }

describe('DeadlineModeField', () => {
  it('modes를 생략하면 네 모드 전부', () => {
    render(<DeadlineModeField {...base} />)
    expect(screen.getByRole('button', { name: /AI가 알아서/ })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(4)
  })

  it('modes 세 개면 AI가 알아서 단추가 없다', () => {
    render(<DeadlineModeField {...base} modes={['TODAY', 'NONE', 'CUSTOM']} />)
    expect(screen.queryByRole('button', { name: /AI가 알아서/ })).toBeNull()
    expect(screen.getAllByRole('button').map((b) => b.textContent.trim())).toEqual(['오늘까지', '언젠가', '직접 입력'])
  })

  it('TODAY를 고르면 도움말이 보이고, NONE은 AI 문구 없는 도움말이다', () => {
    const { rerender } = render(<DeadlineModeField {...base} modes={['TODAY', 'NONE', 'CUSTOM']} />)
    expect(screen.getByText('오늘 밤 11시 59분 마감으로 만들어요.')).toBeTruthy()
    rerender(<DeadlineModeField {...base} mode="NONE" modes={['TODAY', 'NONE', 'CUSTOM']} />)
    expect(screen.getByText('기한 없는 일로 만들어요.')).toBeTruthy()
  })

  it('AI 모드가 있으면 기존 NONE 도움말을 유지한다', () => {
    render(<DeadlineModeField {...base} mode="NONE" />)
    expect(screen.getByText(/AI가 마감을 지어내지 않아요/)).toBeTruthy()
  })

  it('모드 단추를 누르면 onModeChange', () => {
    const onModeChange = vi.fn()
    render(<DeadlineModeField {...base} onModeChange={onModeChange} modes={['TODAY', 'NONE', 'CUSTOM']} />)
    fireEvent.click(screen.getByRole('button', { name: '언젠가' }))
    expect(onModeChange).toHaveBeenCalledWith('NONE')
  })

  it('strip은 칸 이름 없이 마감 띠 옆에 도움말이나 마감 칸을 둔다', () => {
    const onDeadlineChange = vi.fn()
    const strip = { ...base, onDeadlineChange, variant: 'strip', modes: ['TODAY', 'NONE', 'CUSTOM'] }
    const { rerender } = render(<DeadlineModeField {...strip} mode="NONE" />)
    expect(screen.queryByText('마감')).toBeNull()
    expect(screen.getByRole('group', { name: '마감' })).toBeTruthy()
    expect(screen.getByText('기한 없는 일로 만들어요.')).toBeTruthy()
    expect(screen.queryByLabelText('마감 시간')).toBeNull()

    rerender(<DeadlineModeField {...strip} mode="CUSTOM" deadline="" />)
    expect(screen.queryByText('마감 날짜와 시간을 직접 정해요.')).toBeNull()
    fireEvent.change(screen.getByLabelText('마감 시간'), { target: { value: '2026-12-12T00:00' } })
    expect(onDeadlineChange.mock.calls[0][0].target.value).toBe('2026-12-12T23:59')
  })

  it('modes를 넘기면 단추가 터치 목표 48(min-h-12)을 갖는다', () => {
    render(<DeadlineModeField {...base} modes={['TODAY', 'NONE', 'CUSTOM']} />)
    screen.getAllByRole('button').forEach((b) => expect(b.className).toContain('min-h-12'))
  })
})
