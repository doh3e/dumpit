import { readFileSync } from 'node:fs'
import { test as base, expect } from '@playwright/test'

const APP_ORIGIN = 'http://127.0.0.1:5184'

// 시안 예시 글(14문장, 항목 10개). 웹·앱·서버 테스트가 같은 파일을 읽는다.
export const DUMP_SAMPLE = JSON.parse(
  readFileSync(new URL('../../backend/src/test/resources/dump-v2/dump-item-cases.json', import.meta.url), 'utf8'),
).mock

const DUMP_ID_PREFIX = '33333333-3333-3333-3333-'

function userFor(email) {
  return {
    email,
    name: email.startsWith('b@') ? '계정 B' : '계정 A',
    picture: null,
    coins: 30,
    isAdmin: false,
    equipments: {},
  }
}

function createState() {
  return {
    user: userFor('a@example.test'),
    settings: {
      routineStartHour: 9,
      routineEndHour: 22,
      notificationsEnabled: true,
      notificationThresholds: [60],
      aiMemory: null,
    },
    planning: { tasks: [], focusRecommendations: [] },
    calendarEvents: [],
    ideas: [],
    routines: [],
    dumps: new Map(),
    dumpByRequestId: new Map(),
    requests: [],
    externalRequests: [],
    failures: new Map(),
    deferred: new Map(),
  }
}

function takeNext(map, key) {
  const entries = map.get(key) ?? []
  const next = entries.shift()
  if (entries.length === 0) map.delete(key)
  return next
}

function enqueue(map, key, value) {
  map.set(key, [...(map.get(key) ?? []), value])
}

async function requestBody(request) {
  try {
    return request.postDataJSON()
  } catch {
    return null
  }
}

function fulfillJson(route, status, body) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

// 서버 GlobalExceptionHandler 오류 본문(timestamp·status·code·error + DetailedApiException 세부 칸).
export function apiError(status, code, error, details = {}) {
  return { timestamp: '2026-12-10T09:00:00', status, code, error, ...details }
}

const isDone = (dump) => dump.stage === 'EXTRACTED' || dump.stage === 'CONFIRMED'

// 서버 DumpV2View(201·재사용 200·GET). items·truncated는 뽑기가 끝난 덤프에만, refunded는 시도를 다 쓰고
// 실패한 덤프에만 있다(UnifiedDumpServiceImpl.view).
function dumpView(dump) {
  const view = {
    dumpId: dump.dumpId,
    stage: dump.stage,
    text: dump.text,
    segments: DUMP_SAMPLE.segments,
    extractAttempts: dump.extractAttempts,
    createdAt: DUMP_SAMPLE.now,
  }
  if (isDone(dump)) {
    view.items = DUMP_SAMPLE.items
    view.truncated = false
  }
  if (dump.stage === 'EXTRACT_FAILED' && dump.extractAttempts >= 2) view.refunded = true
  return view
}

// 서버 DumpItemsResponse(extract 200)
const itemsResponse = (dump) => ({ dumpId: dump.dumpId, stage: dump.stage, items: DUMP_SAMPLE.items, truncated: false })

function ownedDump(state, dumpId) {
  const dump = state.dumps.get(dumpId)
  if (!dump) return { error: [404, apiError(404, 'NOT_FOUND', '브레인덤프를 찾을 수 없습니다.')] }
  if (dump.owner !== state.user?.email) {
    return { error: [403, apiError(403, 'FORBIDDEN', '이 브레인덤프에 접근할 권한이 없습니다.')] }
  }
  return { dump }
}

// 라우트를 처리했으면 true. fulfill은 값을 돌려주지 않아 "처리 안 함"(false)과 구별하려고 감싼다.
async function handled(route, status, body) {
  await fulfillJson(route, status, body)
  return true
}

async function handleDumpApi(route, state, request, url, body) {
  const method = request.method()
  if (url.pathname === '/api/brain-dump/v2' && method === 'POST') {
    const text = String(body?.rawText ?? '').trim()
    if (text.length > 1500) {
      return handled(route, 400, apiError(400, 'DUMP_TOO_LONG', '1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.'))
    }
    const reused = state.dumpByRequestId.get(body?.requestId)
    if (reused) return handled(route, 200, dumpView(state.dumps.get(reused)))
    const failure = takeNext(state.failures, 'classify')
    if (failure) return handled(route, failure.status, failure.body)
    const dump = {
      dumpId: `${DUMP_ID_PREFIX}${String(state.dumps.size + 1).padStart(12, '0')}`,
      owner: state.user?.email ?? null,
      text,
      stage: 'CLASSIFIED',
      extractAttempts: 0,
    }
    state.dumps.set(dump.dumpId, dump)
    state.dumpByRequestId.set(body?.requestId, dump.dumpId)
    return handled(route, 201, dumpView(dump))
  }

  const match = /^\/api\/brain-dump\/([^/]+)(?:\/(extract|confirm-v2))?$/.exec(url.pathname)
  if (!match) return false
  const [, dumpId, action] = match
  const { dump, error } = ownedDump(state, dumpId)
  if (error) return handled(route, ...error)

  if (!action && method === 'GET') return handled(route, 200, dumpView(dump))

  if (action === 'extract' && method === 'POST') {
    // 끝난 덤프(확정한 덤프 포함)는 다시 뽑지 않고 저장된 결과를 지금 단계로 돌려준다
    if (isDone(dump)) return handled(route, 200, itemsResponse(dump))
    const deferred = takeNext(state.deferred, 'extract')
    if (deferred) await deferred.promise
    const failure = takeNext(state.failures, 'extract')
    if (failure) {
      dump.stage = 'EXTRACT_FAILED'
      dump.extractAttempts += 1
      return handled(route, failure.status, failure.body)
    }
    dump.stage = 'EXTRACTED'
    dump.extractAttempts += 1
    return handled(route, 200, itemsResponse(dump))
  }

  if (action === 'confirm-v2' && method === 'POST') {
    if (dump.stage === 'CONFIRMED') {
      return handled(route, 409, apiError(409, 'DUMP_ALREADY_CONFIRMED', '이미 만든 정리예요.'))
    }
    const failure = takeNext(state.failures, 'confirm')
    if (failure) return handled(route, failure.status, failure.body)
    dump.stage = 'CONFIRMED'
    const items = body?.items ?? []
    return handled(route, 201, {
      tasks: items.filter((item) => item.kind !== 'IDEA').map((item) => ({ title: item.task.title })),
      ideas: items.filter((item) => item.kind !== 'TASK').map((item) => ({ title: item.idea.title })),
    })
  }
  return false
}

async function handleApi(route, state) {
  const request = route.request()
  const url = new URL(request.url())
  const body = await requestBody(request)
  state.requests.push({ method: request.method(), path: url.pathname, body })

  if (url.pathname === '/api/auth/me' && request.method() === 'GET') {
    return state.user
      ? fulfillJson(route, 200, state.user)
      : fulfillJson(route, 401, { error: '로그인이 필요합니다.' })
  }
  if (url.pathname === '/api/auth/logout' && request.method() === 'POST') {
    state.user = null
    return route.fulfill({ status: 204 })
  }
  if (url.pathname === '/api/dashboard/planning' && request.method() === 'GET') {
    return fulfillJson(route, 200, state.planning)
  }
  if (url.pathname === '/api/notices/unread' && request.method() === 'GET') {
    return fulfillJson(route, 200, [])
  }
  if (url.pathname === '/api/notifications/deadline-nudges' && request.method() === 'GET') {
    return fulfillJson(route, 200, [])
  }
  if (url.pathname === '/api/calendar/events' && request.method() === 'GET') {
    return fulfillJson(route, 200, state.calendarEvents)
  }
  if (url.pathname === '/api/routines' && request.method() === 'GET') {
    return fulfillJson(route, 200, state.routines)
  }
  if (url.pathname === '/api/ideas' && request.method() === 'GET') {
    return fulfillJson(route, 200, state.ideas)
  }
  if (url.pathname === '/api/ai-usage' && request.method() === 'GET') {
    return fulfillJson(route, 200, { used: 0, remaining: 100, limit: 100 })
  }
  if (url.pathname === '/api/me/settings' && request.method() === 'GET') {
    return fulfillJson(route, 200, state.settings)
  }
  if (url.pathname === '/api/me/settings' && request.method() === 'PATCH') {
    const deferred = takeNext(state.deferred, 'settings')
    if (deferred) await deferred.promise
    const failure = takeNext(state.failures, 'settings')
    if (failure) return fulfillJson(route, failure.status, failure.body)
    state.settings = { ...state.settings, ...body }
    return fulfillJson(route, 200, state.settings)
  }
  if (await handleDumpApi(route, state, request, url, body)) return undefined

  return fulfillJson(route, 404, { error: `테스트 fixture에 없는 API: ${request.method()} ${url.pathname}` })
}

export const test = base.extend({
  app: [async ({ page }, use) => {
    const state = createState()
    const consoleMessages = []
    const allowedConsole = []

    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') {
        consoleMessages.push({
          type: message.type(),
          text: message.text(),
          url: message.location().url,
        })
      }
    })
    page.on('pageerror', (error) => {
      consoleMessages.push({ type: 'pageerror', text: error.message })
    })

    await page.addInitScript(() => {
      localStorage.setItem('dumpit_help_seen', '1')
      class NotificationMock {
        static permission = 'granted'
        static requestPermission = async () => 'granted'
        constructor() {
          window.__dumpitE2eNotificationCount += 1
        }
        close() {}
      }
      window.__dumpitE2eNotificationCount = 0
      Object.defineProperty(window, 'Notification', { configurable: true, value: NotificationMock })
    })

    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== APP_ORIGIN) {
        state.externalRequests.push(route.request().url())
        return route.abort('blockedbyclient')
      }
      if (url.pathname.startsWith('/api/')) return handleApi(route, state)
      return route.continue()
    })

    const app = {
      state,
      setUser(email) {
        state.user = email ? userFor(email) : null
      },
      setPlanning(planning) {
        state.planning = planning
      },
      setIdeas(ideas) {
        state.ideas = ideas
      },
      setCalendarEvents(events) {
        state.calendarEvents = events
      },
      failNext(key, status = 500, body = { error: '의도한 테스트 실패' }) {
        enqueue(state.failures, key, { status, body })
      },
      deferNext(key) {
        let release
        const promise = new Promise((resolve) => { release = resolve })
        enqueue(state.deferred, key, { promise, release })
        return release
      },
      requests(method, path) {
        return state.requests.filter((request) => request.method === method && request.path === path)
      },
      allowConsole(type, pattern, count = 1, urlPattern = null) {
        allowedConsole.push({ type, pattern, count, urlPattern })
      },
    }

    await use(app)

    const harnessWarnings = consoleMessages.filter((message) => (
      message.type === 'warning'
      && message.text === 'Service Worker registration blocked by Playwright'
    ))
    expect(harnessWarnings.length, 'Playwright service worker 차단 안전장치 경고 수').toBeGreaterThan(0)
    const remaining = consoleMessages.filter((message) => !harnessWarnings.includes(message))
    for (const expected of allowedConsole) {
      const matches = remaining.filter((message) => (
        message.type === expected.type
        && expected.pattern.test(message.text)
        && (!expected.urlPattern || expected.urlPattern.test(message.url))
      ))
      expect(
        matches,
        `예상 ${expected.type} 수량: ${expected.pattern} @ ${expected.urlPattern ?? 'any URL'}`,
      ).toHaveLength(expected.count)
      for (const match of matches) remaining.splice(remaining.indexOf(match), 1)
    }
    expect(remaining, '허용하지 않은 console warning/error/pageerror').toEqual([])
    expect(state.externalRequests, 'origin 밖 네트워크 요청').toEqual([])
  }, { auto: true }],
})

export async function expectReadablePage(page) {
  await page.evaluate(() => document.fonts.ready)
  const { overflow, small } = await page.evaluate(() => {
    const root = document.documentElement
    const small = []
    for (const el of document.body.querySelectorAll('*')) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const fontSize = parseFloat(getComputedStyle(el).fontSize)
      if (fontSize >= 12) continue
      const text = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
      const label = text?.textContent || el.placeholder || el.value
      if (label) small.push([String(label).slice(0, 40), fontSize])
    }
    return { overflow: root.scrollWidth - root.clientWidth, small }
  })
  expect(overflow, '가로 넘침').toBeLessThanOrEqual(0)
  expect(small, '12px 미만 글자').toEqual([])
}

export { expect }
