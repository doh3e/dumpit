import { describe, it, expect } from 'vitest'

const sources = import.meta.glob('../**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true })

const REMOVED_SECONDARY =
  /\b(?:text|bg|border(?:-[lrtbxy])?|ring|from|via|to|fill|stroke|outline|decoration|accent|caret)-secondary\b|--accent2/

describe('보조색 폐지', () => {
  it('소스에 secondary 유틸리티와 --accent2 참조가 남아 있지 않다', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !/\.test\./.test(path))
      .filter(([, code]) => REMOVED_SECONDARY.test(code))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })
})
