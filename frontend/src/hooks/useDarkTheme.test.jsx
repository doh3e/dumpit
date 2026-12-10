/* @vitest-environment jsdom */

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import useDarkTheme from './useDarkTheme'

afterEach(() => {
  delete document.documentElement.dataset.theme
})

describe('useDarkTheme', () => {
  it('처음_값은_html의_data-theme', () => {
    document.documentElement.dataset.theme = 'dark'
    expect(renderHook(() => useDarkTheme()).result.current).toBe(true)
    document.documentElement.dataset.theme = 'light'
    expect(renderHook(() => useDarkTheme()).result.current).toBe(false)
  })

  it('테마를_바꾸면_다시_그린다', async () => {
    document.documentElement.dataset.theme = 'light'
    const { result } = renderHook(() => useDarkTheme())
    act(() => { document.documentElement.dataset.theme = 'dark' })
    await waitFor(() => expect(result.current).toBe(true))
    act(() => { document.documentElement.dataset.theme = 'light' })
    await waitFor(() => expect(result.current).toBe(false))
  })
})
