import { afterEach, describe, expect, it, vi } from 'vitest'
import { googleLoginUrl } from './googleLogin'

vi.mock('./api', () => ({ API_BASE_URL: 'https://api.dumpit.kr/api' }))

const base = 'https://api.dumpit.kr/api/oauth2/authorization/google'

describe('Google 로그인 복귀 대상', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('고정 dev 주소에서 시작한 로그인, 복구, 달력 재동의에만 dev 표시를 붙인다', () => {
    vi.stubGlobal('window', { location: { origin: 'https://dev.dumpit-4we.pages.dev' } })
    expect(googleLoginUrl()).toBe(base + '?web=dev')
    expect(googleLoginUrl({ restore: true })).toBe(base + '?restore=1&web=dev')
    expect(googleLoginUrl({ calendarConsent: true })).toBe(base + '?calendar_consent=1&web=dev')
  })

  it.each([
    'https://dumpit.kr', 'http://localhost:5173', 'https://abc.dumpit-4we.pages.dev',
    'https://dev.dumpit-4we.pages.dev.example', 'http://dev.dumpit-4we.pages.dev',
  ])('%s에서는 기존 경로를 유지하고 페이지 쿼리를 전달하지 않는다', (origin) => {
    vi.stubGlobal('window', { location: { origin, search: '?web=dev' } })
    expect(googleLoginUrl()).toBe(base)
    expect(googleLoginUrl({ restore: true })).toBe(base + '?restore=1')
    expect(googleLoginUrl({ calendarConsent: true })).toBe(base + '?calendar_consent=1')
  })
})
