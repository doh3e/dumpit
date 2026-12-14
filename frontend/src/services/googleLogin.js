import { API_BASE_URL } from './api'

const DEV_ORIGIN = 'https://dev.dumpit-4we.pages.dev'

export function googleLoginUrl({ restore, calendarConsent } = {}) {
  const params = new URLSearchParams()
  if (restore) params.set('restore', '1')
  if (calendarConsent) params.set('calendar_consent', '1')
  if (window.location.origin === DEV_ORIGIN) params.set('web', 'dev')
  const query = params.toString()
  return `${API_BASE_URL}/oauth2/authorization/google${query ? `?${query}` : ''}`
}
