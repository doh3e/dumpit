import { describe, it, expect } from 'vitest'

const sources = import.meta.glob('../**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true })

const REMOVED_COPY = /브레인 덤프|아이디어 덤프/

describe('문구 규칙', () => {
  it('소스에 "브레인 덤프"·"아이디어 덤프" 표기가 남아 있지 않다', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !/\.test\./.test(path))
      .filter(([, code]) => REMOVED_COPY.test(code))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })
})
