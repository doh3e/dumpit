/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MarkdownEditor from './MarkdownEditor'

function ControlledEditor({ initialValue = '**굵게** 본문', maxLength = 5000 }) {
  const [value, setValue] = useState(initialValue)
  return (
    <MarkdownEditor
      value={value}
      onChange={setValue}
      maxLength={maxLength}
      rows={4}
      placeholder="아이디어 내용"
      ariaLabel="아이디어 본문"
    />
  )
}

describe('MarkdownEditor', () => {
  let animationFrames

  beforeEach(() => {
    animationFrames = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      animationFrames.push(callback)
      return animationFrames.length
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('도트 띠(.px-strip) 탭과 ㉯ 입력 칸으로 쓰기와 마크다운 미리보기를 전환한다', () => {
    render(<ControlledEditor />)

    const writeButton = screen.getByRole('button', { name: '쓰기' })
    const previewButton = screen.getByRole('button', { name: '미리보기' })
    const textarea = screen.getByRole('textbox', { name: '아이디어 본문' })
    expect(writeButton.parentElement).toHaveClass('px-strip')
    expect(writeButton).toHaveClass('px-tab')
    expect(previewButton).toHaveClass('px-tab')
    expect(writeButton).toHaveAttribute('aria-pressed', 'true')
    expect(previewButton).toHaveAttribute('aria-pressed', 'false')
    expect(textarea).toHaveClass('px-field')
    expect(textarea).toHaveAttribute('maxlength', '5000')
    expect(textarea).toHaveAttribute('rows', '4')
    expect(textarea).toHaveAttribute('placeholder', '아이디어 내용')
    expect(screen.getByText(/5,000자 · 마크다운 지원/)).toBeInTheDocument()

    fireEvent.click(previewButton)

    expect(screen.queryByRole('textbox', { name: '아이디어 본문' })).not.toBeInTheDocument()
    expect(screen.getByText('굵게').tagName).toBe('STRONG')
    expect(writeButton).toHaveAttribute('aria-pressed', 'false')
    expect(previewButton).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(writeButton)
    expect(screen.getByRole('textbox', { name: '아이디어 본문' })).toHaveValue('**굵게** 본문')
  })

  it('빈 내용 미리보기는 코칭 문구 없이 차분하게 표시한다', () => {
    render(<ControlledEditor initialValue="" />)
    fireEvent.click(screen.getByRole('button', { name: '미리보기' }))
    expect(screen.getByText('아직 내용이 없어요.')).toBeInTheDocument()
    expect(screen.queryByText(/작성해보세요/)).not.toBeInTheDocument()
  })

  it('선택한 문자열에 굵게 서식을 적용한 뒤 선택과 포커스를 복원한다', () => {
    render(<ControlledEditor initialValue="굵게 할 문장" maxLength={20} />)
    const textarea = screen.getByRole('textbox', { name: '아이디어 본문' })
    textarea.focus()
    textarea.setSelectionRange(0, 2)

    const boldButton = screen.getByRole('button', { name: '굵게' })
    expect(boldButton).toHaveClass('px-tool-btn')
    fireEvent.mouseDown(boldButton)
    fireEvent.click(boldButton)
    expect(textarea).toHaveValue('**굵게** 할 문장')

    act(() => animationFrames.shift()())

    expect(textarea).toHaveFocus()
    expect(textarea.selectionStart).toBe(2)
    expect(textarea.selectionEnd).toBe(4)
  })

  it('서식 적용 결과가 maxLength를 넘으면 값과 선택을 바꾸지 않는다', () => {
    render(<ControlledEditor initialValue="1234" maxLength={6} />)
    const textarea = screen.getByRole('textbox', { name: '아이디어 본문' })
    textarea.focus()
    textarea.setSelectionRange(0, 4)

    const boldButton = screen.getByRole('button', { name: '굵게' })
    fireEvent.mouseDown(boldButton)
    fireEvent.click(boldButton)

    expect(textarea).toHaveValue('1234')
    expect(textarea).toHaveFocus()
    expect(textarea.selectionStart).toBe(0)
    expect(textarea.selectionEnd).toBe(4)
    expect(animationFrames).toHaveLength(0)
  })
})
