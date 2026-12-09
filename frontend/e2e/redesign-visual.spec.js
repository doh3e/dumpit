import path from 'node:path'
import { test, expect } from './fixtures'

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
  await page.evaluate(() => document.fonts.ready)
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
      await expect(page.getByRole('heading', { level: 1, name: '생각을 쏟아내면, AI가 정리해드려요' })).toBeVisible()
      await expect(page.getByRole('button', { name: '1단계 쏟아내기' })).toHaveAttribute('aria-pressed', 'true')
      await expectNoHorizontalOverflow(page)
      await capture(page, testInfo, `landing-1280-${mode.name}`)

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
