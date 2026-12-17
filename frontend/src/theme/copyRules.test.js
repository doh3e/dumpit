import { describe, it, expect } from 'vitest'
import { tokenize } from 'espree'

const sources = import.meta.glob('../**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true })

const REMOVED_COPY = /브레인 덤프|아이디어 덤프/
const TOKENIZE = { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } }

const productSources = () => Object.entries(sources).filter(([path]) => !/\.test\./.test(path))

describe('문구 규칙', () => {
  it('소스에 "브레인 덤프"·"아이디어 덤프" 표기가 남아 있지 않다', () => {
    const offenders = productSources()
      .filter(([, code]) => REMOVED_COPY.test(code))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })

  // '쏟아내기'는 내부 작업명이라 주석·클래스 이름에는 남아도 된다. 토큰만 보므로 주석은 세지 않는다.
  it("문자열·템플릿·JSX 글에 '쏟아내기'가 없다(정식 명칭은 '브레인덤프')", () => {
    const offenders = productSources().flatMap(([path, code]) => tokenize(code, TOKENIZE)
      .filter((token) => token.value.includes('쏟아내기'))
      .map((token) => `${path}: ${token.value}`))
    expect(offenders).toEqual([])
  })
})
