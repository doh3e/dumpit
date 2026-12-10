// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

const { TEST_TOAST_EVENT } = vi.hoisted(() => ({
  TEST_TOAST_EVENT: 'test:api-toast',
}))

vi.mock('./notifyToast', () => ({
  TOAST_EVENT: TEST_TOAST_EVENT,
}))

import api, { isErrorToasted } from './api'

describe('API 응답 interceptor', () => {
  const originalAdapter = api.defaults.adapter

  const rejectWithServerError = () => {
    api.defaults.adapter = (config) => Promise.reject({
      config,
      response: { status: 500, data: {} },
    })
    return api.get('/tasks')
  }

  afterEach(() => {
    api.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
  })

  it('서버 오류 알림은 공유 토스트 이벤트 이름을 따른다', async () => {
    const handler = vi.fn()
    window.addEventListener(TEST_TOAST_EVENT, handler, { once: true })

    await expect(rejectWithServerError()).rejects.toBeTruthy()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('서버 오류를 기존 토스트 payload로 전달한다', async () => {
    const handler = vi.fn()
    window.addEventListener(TEST_TOAST_EVENT, handler, { once: true })

    await expect(rejectWithServerError()).rejects.toMatchObject({
      userMessage: '서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
    })
    expect(handler.mock.calls[0][0].detail).toEqual({
      message: '서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      type: 'error',
    })
  })
})

describe('silent 요청', () => {
  const originalAdapter = api.defaults.adapter
  afterEach(() => { api.defaults.adapter = originalAdapter })

  const fail = (config) => {
    api.defaults.adapter = (cfg) => Promise.reject({ config: cfg, response: { status: 503, data: {} } })
    return api.get('/tasks', config)
  }

  it('silent는 5xx여도 토스트를 띄우지 않고, 일반 요청은 띄운다', async () => {
    const handler = vi.fn()
    window.addEventListener(TEST_TOAST_EVENT, handler)
    await expect(fail({ silent: true })).rejects.toMatchObject({ response: { status: 503 } })
    expect(handler).not.toHaveBeenCalled()
    await expect(fail()).rejects.toBeTruthy()
    expect(handler).toHaveBeenCalledTimes(1)
    window.removeEventListener(TEST_TOAST_EVENT, handler)
  })

  it('silent 요청의 오류는 isErrorToasted가 거짓이다', () => {
    expect(isErrorToasted({ response: { status: 503 }, config: { url: '/tasks', silent: true } })).toBe(false)
  })
})

describe('isErrorToasted', () => {
  it('인터셉터가 알리는 403·5xx만 참이다 — 응답 없음·다른 4xx·/auth/me·캘린더 권한 안내는 호출부 몫', () => {
    expect(isErrorToasted({ response: { status: 503 }, config: { url: '/tasks/1' } })).toBe(true)
    expect(isErrorToasted({ response: { status: 403 }, config: { url: '/tasks/1' } })).toBe(true)
    expect(isErrorToasted(new Error('Network Error'))).toBe(false)
    expect(isErrorToasted({ response: { status: 400 }, config: { url: '/tasks/1' } })).toBe(false)
    expect(isErrorToasted({ response: { status: 500 }, config: { url: '/auth/me' } })).toBe(false)
    expect(isErrorToasted({
      response: { status: 403, data: { code: 'CALENDAR_PERMISSION_REQUIRED' } },
      config: { url: '/calendar/events' },
    })).toBe(false)
  })
})
