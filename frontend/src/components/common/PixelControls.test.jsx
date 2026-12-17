// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DraftRestoredStrip, PixelDateTimeSplit, PixelMeter, PixelSwitch } from './PixelControls'

afterEach(cleanup)

describe('PixelSwitch', () => {
  it('role=switch·aria-checked 상태를 토글하고 비활성을 따른다', () => {
    const onChange = vi.fn()
    const { rerender } = render(<PixelSwitch checked={false} onChange={onChange} label="마감 알림" />)
    const sw = screen.getByRole('switch', { name: '마감 알림' })
    expect(sw).toHaveClass('px-switch', 'px-hit')
    expect(sw).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)

    rerender(<PixelSwitch checked={true} onChange={onChange} label="마감 알림" disabled />)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(sw).toBeDisabled()
  })
})

describe('PixelMeter', () => {
  it('20칸 막대를 표시하고 5의 배수가 아닌 기존 값은 반올림해 그리되 수정 전까지 onChange를 호출하지 않는다', () => {
    const onChange = vi.fn()
    const { container } = render(<PixelMeter value={73} onChange={onChange} label="중요도" />)

    const slider = screen.getByRole('slider', { name: '중요도' })
    expect(slider).toHaveAttribute('aria-valuenow', '73')
    expect(onChange).not.toHaveBeenCalled()

    const cells = container.querySelectorAll('.px-meter-cell')
    expect(cells).toHaveLength(20)
    // 73 / 5 = 14.6 → 15칸 (index 0..13 data-on, index 14 data-handle)
    expect(container.querySelectorAll('[data-on="true"]')).toHaveLength(14)
    expect(container.querySelectorAll('[data-handle="true"]')).toHaveLength(1)
    expect(cells[14]).toHaveAttribute('data-handle', 'true')

    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith(75)

    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith(70)

    fireEvent.keyDown(slider, { key: 'Home' })
    expect(onChange).toHaveBeenLastCalledWith(0)

    fireEvent.keyDown(slider, { key: 'End' })
    expect(onChange).toHaveBeenLastCalledWith(100)

    fireEvent.click(cells[3])
    expect(onChange).toHaveBeenLastCalledWith(20)
  })
})

describe('PixelDateTimeSplit', () => {
  it('날짜·시각 2칸을 분리하고 30분 목록 + 비정각 저장값(07:20)을 맨 위에 표시한다', () => {
    const onChange = vi.fn()
    const { container } = render(
      <PixelDateTimeSplit
        value="2026-12-14T07:20"
        onChange={onChange}
        dateLabel="마감 날짜"
        timeLabel="마감 시각"
      />,
    )

    const dateInput = screen.getByLabelText('마감 날짜')
    const timeInput = screen.getByLabelText('마감 시각')
    expect(dateInput).toHaveValue('2026-12-14')
    expect(timeInput).toHaveValue('07:20')

    const options = [...container.querySelectorAll('datalist option')].map((o) => o.value)
    expect(options[0]).toBe('07:20')
    expect(options).toHaveLength(49)
    expect(options).toContain('00:00')
    expect(options).toContain('23:30')

    fireEvent.change(timeInput, { target: { value: '09:15' } })
    expect(onChange).toHaveBeenCalledWith('2026-12-14T09:15')
  })

  it('빈 값에서 날짜만 고르면 defaultTimeWhenEmpty를 채우고 오류 메시지를 alert로 보여준다', () => {
    const onChange = vi.fn()
    render(
      <PixelDateTimeSplit
        value=""
        onChange={onChange}
        dateLabel="마감 날짜"
        timeLabel="마감 시각"
        defaultTimeWhenEmpty="23:59"
        error="마감일시는 현재 시간 이후로 설정해야 해요."
      />,
    )

    const dateInput = screen.getByLabelText('마감 날짜')
    expect(dateInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('마감일시는 현재 시간 이후로 설정해야 해요.')

    fireEvent.change(dateInput, { target: { value: '2026-12-20' } })
    expect(onChange).toHaveBeenCalledWith('2026-12-20T23:59')
  })

  it('시각 지우기는 이름표 줄 글자 링크이고, 겹친 44 영역이 아래 시각 칸 클릭을 가져가지 않게 시각 칸이 relative다', () => {
    const onClear = vi.fn()
    render(
      <PixelDateTimeSplit
        value="2026-12-14T07:20"
        onChange={() => {}}
        onClear={onClear}
        dateLabel="마감 날짜"
        timeLabel="마감 시각"
      />,
    )

    const clear = screen.getByRole('button', { name: '지우기' })
    expect(clear).toHaveClass('px-tbtn', 'px-tbtn-inline')
    expect(screen.getByLabelText('마감 시각')).toHaveClass('relative')
    fireEvent.click(clear)
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

describe('DraftRestoredStrip', () => {
  it('status 역할과 지우기 버튼을 제공한다', () => {
    const onDiscard = vi.fn()
    render(<DraftRestoredStrip onDiscard={onDiscard} />)
    expect(screen.getByRole('status')).toHaveTextContent('임시저장한 내용을 불러왔어요.')
    fireEvent.click(screen.getByRole('button', { name: '지우기' }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })
})
