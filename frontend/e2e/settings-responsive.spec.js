import { test, expect, DUMP_SAMPLE } from './fixtures'

async function openSettings(page, width = 1280) {
  if (width < 1024) await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page.getByRole('navigation', { name: '보조 메뉴' }).getByRole('link', { name: '설정', exact: true }).click()
  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('heading', { name: '화면' })).toBeVisible()
  return page.getByRole('main')
}

async function expectNoHorizontalOverflow(page, locator = page.locator('html')) {
  expect(await locator.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
}

test('설정의 기기 저장과 알림 서버 저장은 성공·실패·pending을 정확히 반영한다', async ({ page, app }) => {
  app.allowConsole('error', /status of 500/, 1, /\/api\/me\/settings$/)
  await page.goto('/dashboard')
  const settings = await openSettings(page)
  await expect(settings.getByRole('switch', { name: '시작프로그램 등록' })).toHaveCount(0)
  expect(await page.evaluate(() => window.dumpitDesktop)).toBeUndefined()

  await settings.getByRole('button', { name: '다크', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(settings.getByText('이 기기에 저장했어요.', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('dumpit-theme'))).toBe('dark')

  const notificationToggle = settings.getByRole('switch', { name: '마감 임박 알림' })
  const releaseNotification = app.deferNext('settings')
  await notificationToggle.click()
  await expect(notificationToggle).toBeDisabled()
  await expect.poll(() => app.requests('PATCH', '/api/me/settings').length).toBe(1)
  expect(app.requests('PATCH', '/api/me/settings')).toHaveLength(1)
  releaseNotification()
  await expect(notificationToggle).toBeEnabled()
  await expect(notificationToggle).toHaveAttribute('aria-checked', 'false')
  await expect(settings.getByText('알림 설정을 계정에 저장했어요.', { exact: true })).toBeVisible()

  app.failNext('settings', 500, { error: '알림 fixture 실패' })
  await notificationToggle.click()
  await expect(settings.getByText('알림 fixture 실패', { exact: true })).toBeVisible()
  await expect(notificationToggle).toHaveAttribute('aria-checked', 'false')
  expect(app.requests('PATCH', '/api/me/settings')).toHaveLength(2)
  expect(await page.evaluate(() => window.__dumpitE2eNotificationCount)).toBe(0)
})

test('루틴에서 활동 시간을 저장하고 실패하면 편집값을 유지한다', async ({ page, app }) => {
  app.allowConsole('error', /status of 500/, 1, /\/api\/me\/settings$/)
  await page.goto('/routines')
  const change = page.getByRole('button', { name: '변경', exact: true })
  await change.click()
  const hours = page.getByRole('dialog', { name: '활동 시간' })
  const start = hours.getByLabel('시작')
  await start.selectOption('10')
  await hours.press('Escape')
  await expect(change).toBeFocused()
  await change.click()
  await expect(start).toHaveValue('9')
  expect(app.requests('PATCH', '/api/me/settings')).toHaveLength(0)

  await start.selectOption('10')
  await hours.getByRole('button', { name: '저장' }).click()
  await expect(hours).toHaveCount(0)
  await expect(page.getByText('10:00 ~ 22:00')).toBeVisible()
  expect(app.requests('PATCH', '/api/me/settings')).toHaveLength(1)

  await change.click()
  await start.selectOption('11')
  app.failNext('settings', 500, { error: '활동 시간 fixture 실패' })
  await hours.getByRole('button', { name: '저장' }).click()
  await expect(hours.getByRole('alert')).toHaveText('활동 시간 fixture 실패')
  await expect(start).toHaveValue('11')
  await hours.getByRole('button', { name: '닫기' }).click()
  await expect(change).toBeFocused()
  await expect(page.getByText('10:00 ~ 22:00')).toBeVisible()
})

test('기기 설정 저장 실패는 선택을 바꾸지 않고 설정 가까이에 알린다', async ({ page }) => {
  await page.addInitScript(() => {
    const originalSet = Storage.prototype.setItem
    Storage.prototype.setItem = function setItem(key, value) {
      if (key === 'dumpit-theme') throw new DOMException('의도한 설정 저장 실패', 'QuotaExceededError')
      return originalSet.call(this, key, value)
    }
  })
  await page.goto('/dashboard')
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: '다크', exact: true }).click()
  await expect(settings.getByText('이 기기에 저장하지 못했어요.', { exact: true })).toBeVisible()
  await expect(settings.getByRole('button', { name: '다크', exact: true })).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => localStorage.getItem('dumpit-theme'))).toBeNull()
})

for (const width of [320, 360, 1280]) {
  test(`${width}px에서 브레인덤프·편집·설정은 넘치거나 가리지 않고 키보드 포커스를 보존한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(DUMP_SAMPLE.now + '+09:00')
    await page.goto('/brain-dump')
    await expect(page.getByRole('heading', { name: '브레인덤프' })).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await page.getByRole('textbox', { name: '브레인덤프' }).fill(DUMP_SAMPLE.text)
    await page.getByRole('button', { name: '정리하기' }).click()
    const firstTitle = DUMP_SAMPLE.items[0].task.title
    const expand = page.getByRole('button', { name: `${firstTitle} 편집` })
    await expand.click()
    await expect(page.getByLabel('할 일 제목')).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expand.click()
    await expect(expand).toHaveAttribute('aria-expanded', 'false')

    const settings = await openSettings(page, width)
    await expectNoHorizontalOverflow(page)
    const box = await settings.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    await settings.getByRole('group', { name: '테마' }).getByRole('button').first().focus()
    await page.keyboard.press('Tab')
    await expect(settings.getByRole('group', { name: '테마' }).getByRole('button').nth(1)).toBeFocused()

    if (width === 360) {
      await settings.getByRole('button', { name: '아주 크게', exact: true }).click()
      await settings.getByRole('button', { name: '고대비', exact: true }).click()
      await settings.getByRole('switch', { name: '굵은 글자', exact: true }).click()
      await expect(page.locator('html')).toHaveCSS('font-size', '20px')
      await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
      await expect(page.locator('html')).toHaveAttribute('data-bold-text', '1')
      await expectNoHorizontalOverflow(page)
    }

    await page.goBack()
    await expect(page).toHaveURL('/brain-dump')
    await expectNoHorizontalOverflow(page)
  })
}

const DEADLINE_TASK = {
  taskId: 1, title: '발표 자료 만들기', category: 'WORK', status: 'TODO',
  deadline: '2026-12-08T18:00:00', deadlineMode: 'CUSTOM', estimatedMinutes: 90, effectivePriority: 0.8,
}

// 마감 모드 띠는 둘레 칸(모달 본문·편집 칸)의 콘텐츠 선 안에 있고, 잘리거나 가로로 스크롤되지 않으며, 탭마다 누르는 영역이 44 이상이다
async function expectDeadlineStripFits(group) {
  const m = await group.evaluate((strip) => {
    const box = strip.closest('.px-dlg-body, .dump-it')
    const boxStyle = getComputedStyle(box)
    const outer = box.getBoundingClientRect()
    const rect = strip.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      contentLeft: outer.left + parseFloat(boxStyle.paddingLeft),
      contentRight: outer.right - parseFloat(boxStyle.paddingRight),
      clipped: strip.scrollWidth > strip.clientWidth,
      overflowX: getComputedStyle(strip).overflowX,
      hits: [...strip.querySelectorAll('button')].map((tab) => {
        const hit = getComputedStyle(tab, '::before')
        return Math.min(parseFloat(hit.width), parseFloat(hit.height))
      }),
    }
  })
  expect(m.left).toBeGreaterThanOrEqual(m.contentLeft - 0.5)
  expect(m.right).toBeLessThanOrEqual(m.contentRight + 0.5)
  expect(m.clipped, '마감 탭이 띠 밖으로 넘친다').toBe(false)
  expect(['auto', 'scroll']).not.toContain(m.overflowX)
  for (const hit of m.hits) expect(hit).toBeGreaterThanOrEqual(44)
}

for (const width of [320, 360]) {
  test(`${width}px에서 마감 모드 띠는 추가·수정 모달과 브레인덤프 편집 칸 안에 들어간다`, async ({ page, app }) => {
    await page.route('**/api/ideas/task-source/*', (route) => route.fulfill({ json: { parentTitle: null } }))
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(DUMP_SAMPLE.now + '+09:00')
    app.setPlanning({
      tasks: [DEADLINE_TASK],
      sections: { overdue: [], today: [DEADLINE_TASK], tomorrow: [], next7Days: [], later: [], someday: [], recentDone: [] },
      focusRecommendations: [],
    })
    await page.goto('/dashboard')

    await page.getByRole('button', { name: '태스크 추가' }).click()
    const add = page.getByRole('dialog', { name: '태스크 추가' })
    await expectDeadlineStripFits(add.getByRole('group', { name: '마감' }))
    await page.keyboard.press('Escape')
    await expect(add).toHaveCount(0)

    await page.getByRole('button', { name: '수정', exact: true }).first().click()
    const edit = page.getByRole('dialog', { name: '태스크 수정' })
    await expectDeadlineStripFits(edit.getByRole('group', { name: '마감' }))
    await expectNoHorizontalOverflow(page)
    await page.keyboard.press('Escape')
    await expect(edit).toHaveCount(0)

    await page.goto('/brain-dump')
    await page.getByRole('textbox', { name: '브레인덤프' }).fill(DUMP_SAMPLE.text)
    await page.getByRole('button', { name: '정리하기' }).click()
    await page.getByRole('button', { name: `${DUMP_SAMPLE.items[0].task.title} 편집` }).click()
    await expect(page.getByLabel('할 일 제목')).toBeVisible()
    await expectDeadlineStripFits(page.getByRole('group', { name: '마감' }))
    await expectNoHorizontalOverflow(page)
  })
}

test('로그아웃 시 초안 삭제 실패를 확인한 뒤에만 페이지를 새로 연다', async ({ page, app }) => {
  app.allowConsole('error', /status of 401/, 2, /\/api\/auth\/me$/)
  await page.goto('/dashboard')
  await page.getByRole('button', { name: '계정 메뉴' }).click()
  await page.evaluate(() => {
    const remove = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (key) {
      if (key.startsWith('dumpit:brain-dump-draft:')) throw new DOMException('저장소 접근 불가')
      return remove.call(this, key)
    }
  })
  await page.getByRole('button', { name: '로그아웃' }).click()
  const warning = page.getByRole('dialog', { name: '초안 삭제 실패' })
  await expect(warning).toBeVisible()
  await expect(warning.getByRole('button', { name: '확인' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(warning).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: '머릿속 일을 적으면, 할 일로 정리해 줘요' })).toBeVisible()
  expect(app.requests('POST', '/api/auth/logout')).toHaveLength(1)
})
