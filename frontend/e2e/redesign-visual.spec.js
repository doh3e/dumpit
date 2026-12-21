import path from 'node:path'
import { test, expect, expectReadablePage } from './fixtures'

// 체험판(sandboxData)의 오늘·내일·언젠가와 같은 할 일이다. 시계는 체험판 demoNow(15:12)에 맞춘다
const NOW = new Date('2026-12-08T15:12:00+09:00')

const TODAY = [
  { taskId: 1, title: '발표 자료 만들기', category: 'WORK', status: 'TODO', deadline: '2026-12-08T18:00:00', estimatedMinutes: 90, effectivePriority: 0.8 },
  { taskId: 2, title: '헬스장 가기', category: 'HEALTH', status: 'TODO', deadline: '2026-12-08T19:30:00', estimatedMinutes: 60, effectivePriority: 0.6 },
  { taskId: 3, title: '도서관 책 반납', category: 'STUDY', status: 'TODO', deadline: '2026-12-08T21:00:00', estimatedMinutes: 15, effectivePriority: 0.5 },
]
// 달력에서 가져온 일정이다(MiniCalendar 가져오기처럼 마감 = 끝 시각, 시작·끝을 남긴다)
const TOMORROW = {
  taskId: 4, title: '팀 회의', category: 'WORK', status: 'TODO', isLocked: true,
  deadline: '2026-12-09T10:00:00', startTime: '2026-12-09T09:00:00', endTime: '2026-12-09T10:00:00', estimatedMinutes: 60,
}
const SOMEDAY = { taskId: 5, title: '기타 배워 보기', category: 'HOBBY', status: 'TODO', deadline: null, estimatedMinutes: 30 }

const PLANNING = {
  tasks: [...TODAY, TOMORROW, SOMEDAY],
  sections: { overdue: [], today: TODAY, tomorrow: [TOMORROW], next7Days: [], later: [], someday: [SOMEDAY], recentDone: [] },
  nowSuggestion: { type: 'TOP_PICK', title: '', task: TODAY[0] },
  focusRecommendations: [],
}

// 서버(GoogleCalendarService.CalendarEvent)는 LocalDateTime이라 시간대 없는 문자열을 보낸다
const EVENTS = [
  { id: 'g1', summary: '팀 회의', start: '2026-12-09T09:00:00', end: '2026-12-09T10:00:00' },
  { id: 'g2', summary: '치과 정기 검진', start: '2026-12-09T15:00:00', end: '2026-12-09T15:30:00' },
]

const MODES = [
  { name: 'light', theme: 'light', contrast: 'normal' },
  { name: 'light-high', theme: 'light', contrast: 'high' },
  { name: 'dark', theme: 'dark', contrast: 'normal' },
  { name: 'dark-high', theme: 'dark', contrast: 'high' },
]

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' })

async function openAt(page, url, mode, { fontScale } = {}) {
  await page.addInitScript(({ theme, contrast, scale }) => {
    localStorage.setItem('dumpit-theme', theme)
    localStorage.setItem('dumpit-contrast', contrast)
    if (scale) localStorage.setItem('dumpit-font-scale', scale)
  }, { theme: mode.theme, contrast: mode.contrast, scale: fontScale ?? null })
  await page.clock.setFixedTime(NOW)
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode.theme)
  if (mode.contrast === 'high') await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
  else await expect(page.locator('html')).not.toHaveAttribute('data-contrast')
}

async function expectNoHorizontalOverflow(page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, '가로 넘침').toBeLessThanOrEqual(clientWidth)
}

async function capture(page, testInfo, name) {
  await expectReadablePage(page)
  await page.screenshot({
    path: path.join(testInfo.project.outputDir, 'redesign', `${name}.png`),
    fullPage: true,
    animations: 'disabled',
  })
}

async function expectInDomOrder(page, entries) {
  const handles = []
  for (const [label, locator] of entries) {
    await expect(locator, label).toHaveCount(1)
    handles.push(await locator.elementHandle())
  }
  const broken = await page.evaluate((elements) => elements.findIndex((element, i) => (
    i > 0 && !(elements[i - 1].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
  )), handles)
  expect(broken, broken > 0 ? `${entries[broken - 1][0]} 뒤에 ${entries[broken][0]}가 와야 한다` : '').toBe(-1)
}

async function top(locator) {
  return (await locator.boundingBox()).y
}

// DashboardPage.test.jsx §4.1 순서 검사와 같은 선택자(F19). 끝낸 일이 없어 "오늘 끝낸 일 n개 보기"는 빠진다
async function expectDashboardLayout(page, { wide }) {
  const hero = page.getByRole('region', { name: '지금 할 일' })
  const orbit = page.getByRole('group', { name: /^활동 시간/ })
  const listHeading = page.getByRole('heading', { level: 2, name: /^해야 할 일/ })
  const tabs = page.getByRole('group', { name: '할 일 날짜 필터' })
  const firstRow = page.getByRole('checkbox', { name: '발표 자료 만들기 완료' })
  const calendarHeading = page.getByRole('heading', { level: 2, name: '달력' })
  const calendarDay = page.getByRole('button', { name: /^12월 8일/ })

  await expectInDomOrder(page, [
    ['h1', page.getByRole('heading', { level: 1, name: '대시보드' })],
    ['하루 제목', page.locator('.day-title')],
    ['히어로', hero],
    ['궤도선', orbit],
    ['해야 할 일 머리', listHeading],
    ['태스크 추가', page.getByRole('button', { name: '태스크 추가' })],
    ['탭 띠', tabs],
    ['첫 행', firstRow],
    ['달력 머리', calendarHeading],
    ['오늘 날짜', calendarDay],
  ])
  await expect(page.getByTestId('dashboard-hero').getByRole('region', { name: '지금 할 일' })).toBeVisible()
  await expect(page.getByTestId('dashboard-orbit').getByRole('group', { name: /^활동 시간/ })).toBeVisible()
  await expect(page.getByTestId('dashboard-tasks').getByRole('group', { name: '할 일 날짜 필터' })).toBeVisible()
  await expect(page.getByTestId('dashboard-calendar').getByRole('button', { name: /^12월 8일/ })).toBeVisible()
  await expect(calendarDay).toHaveAttribute('aria-current', 'date')
  const friday = await page.getByRole('button', { name: /^12월 4일/ }).boundingBox()
  const saturday = await page.getByRole('button', { name: /^12월 5일/ }).boundingBox()
  expect(saturday.y).toBeCloseTo(friday.y, 0)
  expect(saturday.x).toBeGreaterThan(friday.x)
  expect(saturday.x + saturday.width).toBeLessThanOrEqual(page.viewportSize().width)
  await expect(page.getByRole('main')).not.toContainText('뽀모도로')

  // 보이는 자리: 히어로 → 궤도선 → 해야 할 일 → 탭 → 목록. 넓은 화면은 달력이 목록 오른쪽, 좁은 화면은 목록 아래다
  expect(await top(hero)).toBeLessThan(await top(orbit))
  expect(await top(orbit)).toBeLessThan(await top(listHeading))
  expect(await top(listHeading)).toBeLessThan(await top(tabs))
  expect(await top(tabs)).toBeLessThan(await top(firstRow))
  const listBox = await page.getByTestId('dashboard-tasks').boundingBox()
  const calendarBox = await page.getByTestId('dashboard-calendar').boundingBox()
  if (wide) {
    expect(calendarBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width)
    expect(Math.abs(calendarBox.y - listBox.y)).toBeLessThan(2)
  } else {
    expect(calendarBox.y).toBeGreaterThanOrEqual(listBox.y + listBox.height)
  }
}

async function expectImportedEventPopover(page) {
  await page.getByRole('button', { name: /^12월 9일/ }).click()
  const pop = page.getByRole('group', { name: '12월 9일 일정' })
  await expect(pop).toBeVisible()
  const imported = pop.getByRole('button', { name: '태스크로 가져왔어요' })
  await expect(imported).toHaveText('태스크로 가져왔어요')
  await expect(imported).toBeDisabled()
  await expect(pop.getByRole('button', { name: '+ 태스크로 가져오기' })).toBeEnabled()
  await expectNoHorizontalOverflow(page)
}

for (const mode of MODES) {
  test.describe(`리디자인 화면 ${mode.name}`, () => {
    test(`대시보드 1280 ${mode.name}: 배치 순서·가로 넘침·가져온 일정 문구`, async ({ page, app }, testInfo) => {
      app.setPlanning(PLANNING)
      app.setCalendarEvents(EVENTS)
      await page.setViewportSize({ width: 1280, height: 900 })
      await openAt(page, '/dashboard', mode)
      await expect(page.getByRole('region', { name: '지금 할 일' })).toContainText('발표 자료 만들기')
      await expect(page.getByRole('button', { name: /^12월 9일, 할 일 1개, 일정 2개$/ })).toBeVisible()

      await expectDashboardLayout(page, { wide: true })
      await expectNoHorizontalOverflow(page)
      await capture(page, testInfo, `dashboard-1280-${mode.name}`)

      await expectImportedEventPopover(page)
    })

    test(`대시보드 360 아주 크게 ${mode.name}: 배치 순서·가로 넘침·가져온 일정 문구`, async ({ page, app }, testInfo) => {
      app.setPlanning(PLANNING)
      app.setCalendarEvents(EVENTS)
      await page.setViewportSize({ width: 360, height: 780 })
      await openAt(page, '/dashboard', mode, { fontScale: 'xl' })
      await expect(page.locator('html')).toHaveCSS('font-size', '20px')
      await expect(page.getByRole('region', { name: '지금 할 일' })).toContainText('발표 자료 만들기')
      await expect(page.getByRole('button', { name: /^12월 9일, 할 일 1개, 일정 2개$/ })).toBeVisible()

      await expectDashboardLayout(page, { wide: false })
      await expectNoHorizontalOverflow(page)
      await capture(page, testInfo, `dashboard-360-xl-${mode.name}`)

      await expectImportedEventPopover(page)
    })

    test(`랜딩 1280 ${mode.name}: 첫 화면과 체험판 ③`, async ({ page, app }, testInfo) => {
      app.setUser(null)
      // 개발 서버의 StrictMode가 로그인 확인 effect를 두 번 돌린다
      app.allowConsole('error', /status of 401/, 2, /\/api\/auth\/me$/)
      await page.setViewportSize({ width: 1280, height: 900 })
      await openAt(page, '/', mode)
      await expect(page.getByRole('heading', { level: 1, name: '머릿속 일을 적으면, 할 일로 정리해 줘요' })).toBeVisible()
      await expect(page.getByRole('button', { name: '1단계 브레인덤프' })).toHaveAttribute('aria-pressed', 'true')
      await expectNoHorizontalOverflow(page)
      await capture(page, testInfo, `landing-1280-${mode.name}`)

      // 360 폭에서도 체험 단계 버튼 셋은 한 줄이다(320은 접혀도 된다)
      await page.setViewportSize({ width: 360, height: 900 })
      const stepTops = await page.locator('.sbx-step').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
      expect(new Set(stepTops).size).toBe(1)
      await page.setViewportSize({ width: 1280, height: 900 })

      await page.getByRole('button', { name: '3단계 오늘 하루' }).click()
      const pane = page.getByRole('group', { name: '3단계 오늘 하루' })
      await expect(pane).toBeVisible()
      await expect(pane.getByRole('region', { name: '지금 할 일' })).toContainText('발표 자료 만들기')
      await expect(pane.getByRole('heading', { level: 2, name: /^해야 할 일/ })).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await capture(page, testInfo, `landing-sandbox3-1280-${mode.name}`)
    })
  })
}

// 상점 분류 띠는 앱 상점처럼 콘텐츠 선에서 멈추고, 띠 밖으로 숨거나 잘린 탭이 없다
async function expectShopStripStops(page) {
  const m = await page.getByRole('group', { name: '상점 분류' }).evaluate((scroller) => {
    const main = scroller.closest('main')
    const mainStyle = getComputedStyle(main)
    const mainBox = main.getBoundingClientRect()
    const strip = scroller.querySelector('.px-strip').getBoundingClientRect()
    return {
      left: strip.left,
      right: strip.right,
      contentLeft: mainBox.left + parseFloat(mainStyle.paddingLeft),
      contentRight: mainBox.right - parseFloat(mainStyle.paddingRight),
      hidden: scroller.scrollWidth > scroller.clientWidth,
    }
  })
  expect(m.hidden, '상점 분류 탭이 띠 밖에 숨는다').toBe(false)
  expect(m.left).toBeCloseTo(m.contentLeft, 0)
  expect(m.right).toBeCloseTo(m.contentRight, 0)
}

// 프로필 상자와 타일의 보이는 가장자리(바깥 2px 테두리 포함)가 같은 선이고, 타일 사이 보이는 간격은 8이다
async function expectMyPageEdges(page) {
  const m = await page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      return [r.left - 2, r.right + 2]
    }
    const tiles = [...document.querySelectorAll('nav[aria-label="내 기록"] .px-tile')].map(visible)
    return { profile: visible(document.querySelector('section[aria-label="프로필"]')), tiles }
  })
  expect(m.profile[0]).toBeCloseTo(m.tiles[0][0], 0)
  expect(m.profile[1]).toBeCloseTo(m.tiles.at(-1)[1], 0)
  expect(m.tiles[1][0] - m.tiles[0][1]).toBeCloseTo(8, 0)
}

const SCREENS = [
  ['/routines', '아침 스트레칭'],
  ['/ideas', '동아리 홍보 아이디어'],
  ['/settings', '마감 임박 알림'],
  ['/shop', '캔디 배경'],
  ['/mypage', 'AI 메모리'],
  ['/mypage/achievements', '첫 할 일 완료'],
  ['/mypage/stats', '완료한 할 일'],
  ['/notices', '달력 업데이트'],
  ['/help', '화면 둘러보기 다시 보기'],
  ['/admin', '달력 중복 문의'],
  ['/terms', '서비스 이용약관'],
]

const responses = {
  '/api/shop/catalog': {
    coinBalance: 30,
    items: [
      { code: 'bg.candy', name: '캔디 배경', type: 'THEME', slot: 'BACKGROUND', tier: 'COLOR', price: 90, owned: true, equipped: false },
      { code: 'planet.galaxy', name: '나선 은하', type: 'THEME', slot: 'PLANET', tier: 'CONCEPT', price: 150, owned: false, equipped: false },
      { code: 'sticker.star', name: '별', type: 'STICKER', slot: null, tier: 'COLOR', price: 30, owned: false, equipped: false },
    ],
    earnedRewards: [
      { code: 'sticker.ach.sprout', name: '새싹 배지', slot: 'STICKER', achievementTitle: '첫 할 일 완료', equipped: false },
      { code: 'planet.ach.aurora', name: '오로라 행성', slot: 'PLANET', achievementTitle: '꾸준한 하루', equipped: false },
    ],
  },
  '/api/me/profile': { nickname: '계피', email: 'a@example.test', bio: '아침형 인간이 되는 중.' },
  '/api/tasks/overdue': [],
  '/api/me/achievements': {
    achievedCount: 2, totalCount: 12, newlyAchieved: [],
    items: [
      { code: 'task.first', title: '첫 할 일 완료', icon: 'sprout', current: 1, target: 1, achieved: true, achievedAt: '2026-12-02T09:00:00', rewardItemName: '새싹 배지', rewardSlot: 'STICKER', rewardItemCode: 'sticker.ach.sprout' },
      { code: 'streak.7', title: '꾸준한 하루', icon: 'calendar', current: 7, target: 7, achieved: true, achievedAt: '2026-12-07T09:00:00', rewardItemName: '오로라 행성', rewardSlot: 'PLANET', rewardItemCode: 'planet.ach.aurora' },
      { code: 'streak.30', title: '30일 연속 완료', icon: 'calendar', current: 12, target: 30, achieved: false, rewardItemName: '혜성 행성', rewardSlot: 'PLANET', rewardItemCode: 'planet.ach.comet' },
    ],
  },
  '/api/me/stats': {
    totalDone: 142, pomodoroTotalSessions: 7, pomodoroTotalMinutes: 185, streak: 12,
    coinBalance: 30, brainDumpCount: 34, ideaCount: 27, categoryBreakdown: { WORK: 80, STUDY: 62 },
    heatmap: { '2026-12-01': 1, '2026-12-02': 3 },
  },
  '/api/me/routine-stats': {
    totalCompleted: 12, periodSuccessRate: 0.75,
    routines: [{ routineId: 1, name: '아침 스트레칭', category: 'HEALTH', enabled: true, succeeded: 12, counted: 16, successRate: 0.75 }],
  },
  '/api/notices': {
    pinned: [{ noticeId: 1, title: '달력 업데이트', content: '## 달력\n일정을 눌러서 확인해 보세요.', pinned: true, publishAt: '2026-12-02T10:00:00' }],
    notices: [], totalPages: 1,
  },
  '/api/admin/inquiries': [{ inquiryId: 1, subject: '달력 중복 문의', message: '일정이 두 번 보여요.', userEmail: 'a@example.test', status: 'PENDING', createdAt: '2026-12-03T10:00:00' }],
  '/api/admin/users': [],
  '/api/admin/notices': [],
  '/api/admin/stats/today': { joinedUsers: 2, createdTasks: 34, createdRoutines: 3, brainDumps: 10, aiUsageLogs: 8, aiUsed: 40 },
}

for (const mode of MODES) {
  test('주요 화면의 가로 넘침과 최소 글자 크기 ' + mode.name, async ({ page, app }, testInfo) => {
    test.setTimeout(90_000)
    app.state.user.isAdmin = true
    app.state.routines = [{
      routineId: 1, name: '아침 스트레칭', enabled: true, repeatType: 'WEEKLY', daysOfWeek: [1],
      routineStartTime: '06:30:00', routineEndTime: '07:00:00', startDate: '2026-12-01',
      nextRunAt: '2026-12-14T06:30:00', category: 'HEALTH',
    }]
    app.state.settings.aiMemory = '아침에는 집중할 일이 먼저예요.'
    app.setIdeas([
      { ideaId: 1, title: '동아리 홍보 아이디어', content: '포스터 문구 모으기', category: 'HOBBY', updatedAt: '2026-12-03T10:00:00' },
      { ideaId: 2, parentIdeaId: 1, title: '홍보 문구 초안 작성하기', category: 'HOBBY', pinned: true, convertedTaskId: 11, updatedAt: '2026-12-04T10:00:00' },
    ])
    await page.route('http://127.0.0.1:5184/api/**', (route) => {
      const data = responses[new URL(route.request().url()).pathname]
      return data ? route.fulfill({ json: data }) : route.fallback()
    })

    for (const [url, ready] of SCREENS) {
      await test.step(url, async () => {
        await page.setViewportSize({ width: 1280, height: 900 })
        if (url === SCREENS[0][0]) await openAt(page, url, mode)
        else await page.goto(url)
        await expect(page.getByRole('main').getByText(ready, { exact: true }).first()).toBeVisible()
        if (url === '/ideas') {
          await page.getByRole('button', { name: '하위 아이디어 펼치기' }).click()
          await expect(page.getByText('홍보 문구 초안 작성하기', { exact: true }).first()).toBeVisible()
        }
        if (url === '/mypage') {
          await expect(page.getByRole('link', { name: /^업적/ })).toHaveAttribute('href', '/mypage/achievements')
          await expect(page.getByText('첫 할 일 완료')).toHaveCount(0)
        }
        for (const width of [1280, 360, 320]) {
          await page.setViewportSize({ width, height: 900 })
          if (url === '/ideas') {
            const child = page.getByRole('region', { name: '아이디어 목록' }).getByText('홍보 문구 초안 작성하기')
            expect(await child.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
          }
          if (url === '/mypage') await expectMyPageEdges(page)
          if (url === '/shop') {
            await expectShopStripStops(page)
            const tabs = page.getByRole('group', { name: '상점 분류' })
            for (const [tab, reward] of [['행성', '오로라 행성'], ['스티커', '새싹 배지']]) {
              await tabs.getByRole('button', { name: tab }).click()
              const section = page.getByRole('region', { name: '업적으로 획득' })
              await section.getByRole('button', { name: new RegExp(reward) }).click()
              await expect(page.getByRole('complementary', { name: '상품 견본' })).toContainText('업적으로 획득')
              await capture(page, testInfo, ['shop', tab, width, mode.name].join('-'))
            }
            await tabs.getByRole('button', { name: '배경' }).click()
          }
          await capture(page, testInfo, [url.slice(1).replace('/', '-'), width, mode.name].join('-'))
        }
      })
    }
  })
}
