import { test, expect, apiError, DUMP_SAMPLE } from './fixtures'

// 서버 예시 항목 i10(아이디어)과 그 제목 — 종류 바꿈 시험에 쓴다.
const I10 = DUMP_SAMPLE.items.find((item) => item.key === 'i10')
const RESULT_DRAFT_PREFIX = 'dumpit:brain-dump-result:v2:'
const EXTRACT_FAILED_BODY = apiError(502, 'AI_EXTRACT_FAILED', '항목을 뽑다가 멈췄어요.', { attemptsLeft: 1, refunded: false })

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' })

test.beforeEach(async ({ page }) => {
  // 예시 항목의 마감(12월 10~13일)이 지난 것으로 보이지 않게 시계를 예시 시각에 둔다.
  await page.clock.setFixedTime('2026-12-10T09:00:00+09:00')
})

async function openBrainDump(page) {
  await page.goto('/brain-dump')
  await expect(page.getByRole('heading', { level: 1, name: '브레인덤프' })).toBeVisible()
}

async function pourOut(page, text = DUMP_SAMPLE.text) {
  await page.getByRole('textbox', { name: '브레인덤프' }).fill(text)
  await page.getByRole('button', { name: '정리하기' }).click()
}

const makeBar = (page) => page.locator('.dump-mkbar')
const rowOf = (page, title) => page.locator('.dump-it', { hasText: title })

test('입력 → 정리하기 → 결과 → 종류 바꿈 → 만들기 → 완료 → [할 일 보기]가 대시보드 전부 탭을 연다', async ({ page, app }) => {
  await openBrainDump(page)
  await pourOut(page)

  await expect(page.getByText('항목 10개')).toBeVisible()
  await expect(makeBar(page)).toContainText('할 일 5 · 아이디어 6')
  await expect(makeBar(page).getByRole('button', { name: '만들기 (10)' })).toBeEnabled()
  expect(app.requests('POST', '/api/brain-dump/v2')).toHaveLength(1)
  expect(app.requests('POST', `/api/brain-dump/${app.state.dumps.keys().next().value}/extract`)).toHaveLength(1)

  await rowOf(page, I10.idea.title).getByRole('group', { name: '종류' }).getByRole('button', { name: '할 일', exact: true }).click()
  await expect(makeBar(page)).toContainText('할 일 6 · 아이디어 5')

  await makeBar(page).getByRole('button', { name: '만들기 (10)' }).click()
  await expect(page.getByRole('main').getByText('할 일 6 · 아이디어 5 만들었어요')).toBeVisible()

  const [confirm] = app.requests('POST', `/api/brain-dump/${app.state.dumps.keys().next().value}/confirm-v2`)
  expect(confirm.body.items).toHaveLength(10)
  expect(confirm.body.items.find((item) => item.key === 'i10')).toMatchObject({ kind: 'TASK', idea: null })
  expect(confirm.body.items.find((item) => item.key === 'i10').task.title).toBe(I10.idea.title)

  await page.getByRole('link', { name: '할 일 보기' }).click()
  await expect(page).toHaveURL('/dashboard?tab=all')
  const tabs = page.getByRole('group', { name: '할 일 날짜 필터' })
  await expect(tabs.getByRole('button', { name: '전부', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(tabs.getByRole('button', { name: '오늘', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('뽑기가 실패하면 다시 시도로 이어 결과가 나오고, 점수는 한 번만 보낸 요청이다', async ({ page, app }) => {
  app.allowConsole('error', /status of 502/, 1)
  app.failNext('extract', 502, EXTRACT_FAILED_BODY)
  await openBrainDump(page)
  await pourOut(page)

  const retry = page.getByRole('button', { name: '다시 시도 (1번 남음)' })
  await expect(retry).toBeVisible()
  await expect(page.getByText('항목을 뽑다가 멈췄어요')).toBeVisible()
  await expect(page.getByText('항목 10개')).toHaveCount(0)

  await retry.click()
  await expect(page.getByText('항목 10개')).toBeVisible()
  await expect(makeBar(page)).toContainText('할 일 5 · 아이디어 6')
  expect(app.requests('POST', '/api/brain-dump/v2')).toHaveLength(1)
  const dumpId = app.state.dumps.keys().next().value
  expect(app.requests('POST', `/api/brain-dump/${dumpId}/extract`)).toHaveLength(2)
})

test('새로고침하면 결과 초안(종류 바꿈)이 서버 항목 위에 복원되고 다시 뽑지 않는다', async ({ page, app }) => {
  await openBrainDump(page)
  await pourOut(page)
  await expect(page.getByText('항목 10개')).toBeVisible()
  await rowOf(page, I10.idea.title).getByRole('group', { name: '종류' }).getByRole('button', { name: '할 일', exact: true }).click()
  await expect(makeBar(page)).toContainText('할 일 6 · 아이디어 5')

  // 편집은 잠시 모아 저장한다 — i10의 편집이 초안에 들어간 뒤에 새로고침한다.
  await page.waitForFunction((prefix) => (
    Object.keys(localStorage).some((key) => key.startsWith(prefix)
      && JSON.parse(localStorage.getItem(key)).edits?.i10?.kind === 'TASK')
  ), RESULT_DRAFT_PREFIX)

  await page.reload()
  await expect(page.getByText('항목 10개')).toBeVisible()
  await expect(makeBar(page)).toContainText('할 일 6 · 아이디어 5')
  await expect(page.getByRole('textbox', { name: '브레인덤프' })).toHaveCount(0)

  const dumpId = app.state.dumps.keys().next().value
  // 개발 서버의 StrictMode가 복원 effect를 두 번 돌려 GET이 두 번일 수 있다. 다시 뽑지 않는 것이 요점이다.
  expect(app.requests('GET', `/api/brain-dump/${dumpId}`).length).toBeGreaterThanOrEqual(1)
  expect(app.requests('POST', `/api/brain-dump/${dumpId}/extract`)).toHaveLength(1)
  expect(app.requests('POST', '/api/brain-dump/v2')).toHaveLength(1)
})

test('1,501자는 정리하기가 막히고 1,500자가 되면 열린다', async ({ page, app }) => {
  await openBrainDump(page)
  const box = page.getByRole('textbox', { name: '브레인덤프' })
  const go = page.getByRole('button', { name: '정리하기' })

  await box.fill('가'.repeat(1501))
  await expect(go).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveText('1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.')
  await expect(page.getByText('1,501/1,500')).toBeVisible()
  await expect(box).toHaveValue('가'.repeat(1501))

  await box.fill('가'.repeat(1500))
  await expect(go).toBeEnabled()
  await expect(page.getByText('1,500/1,500')).toBeVisible()
  expect(app.requests('POST', '/api/brain-dump/v2')).toHaveLength(0)
})

test('입력 칸·안내 줄·정리하기 사이 보이는 간격은 8·16이고 정리하기는 입력 칸과 양 끝이 맞는다', async ({ page }) => {
  await openBrainDump(page)
  // 계단 테두리(box-shadow)는 테두리 상자 밖 2px까지 그린다
  const seen = (el) => el.evaluate((node) => {
    const r = node.getBoundingClientRect()
    const step = node.matches('.dump-box, .px-btn') ? 2 : 0
    return { top: r.top - step, bottom: r.bottom + step, left: r.left - step, right: r.right + step }
  })
  const box = await seen(page.getByRole('textbox', { name: '브레인덤프' }))
  const hint = await seen(page.locator('.dump-hint'))
  const go = await seen(page.getByRole('button', { name: '정리하기' }))
  expect(hint.top - box.bottom).toBe(8)
  expect(go.top - hint.bottom).toBe(16)
  expect([go.left, go.right]).toEqual([box.left, box.right])
})

test('아이디어 화면의 "브레인덤프 — 여러 개를 한꺼번에 적기" 링크가 브레인덤프 입력을 연다', async ({ page }) => {
  await page.goto('/ideas')
  await expect(page.getByRole('heading', { level: 1, name: '아이디어' })).toBeVisible()
  await expect(page.getByRole('button', { name: '덤프', exact: true })).toHaveCount(0)

  await page.getByRole('link', { name: '브레인덤프 — 여러 개를 한꺼번에 적기' }).click()
  await expect(page).toHaveURL('/brain-dump')
  await expect(page.getByRole('textbox', { name: '브레인덤프' })).toBeVisible()
})
