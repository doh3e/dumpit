import path from 'node:path'
import { test, expect, apiError, DUMP_SAMPLE } from './fixtures'

// 브레인덤프 화면 캡처(최종 확인용). 상태별 · 폭별 · 모드별로 test-results/dump/<상태>-<폭>-<모드>.png를 남긴다.
const NOW = '2026-12-10T09:00:00+09:00'
const I1 = DUMP_SAMPLE.items.find((item) => item.key === 'i1')
const I7 = DUMP_SAMPLE.items.find((item) => item.key === 'i7')
const I10 = DUMP_SAMPLE.items.find((item) => item.key === 'i10')
const EXTRACT_FAILED = apiError(502, 'AI_EXTRACT_FAILED', '항목을 뽑다가 멈췄어요.', { attemptsLeft: 1, refunded: false })
const EXTRACT_EXHAUSTED = apiError(410, 'EXTRACT_EXHAUSTED', '정리하지 못했어요. 점수는 돌려드렸어요.', { refunded: true })

const WIDTHS = [
  { name: '1280', width: 1280, height: 800 },
  { name: '360', width: 360, height: 780 },
]
const LIGHT = { name: '라이트', theme: 'light', contrast: 'normal' }
const DARK = { name: '다크', theme: 'dark', contrast: 'normal' }
const LIGHT_HIGH = { name: '라이트고대비', theme: 'light', contrast: 'high' }

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' })

async function open(page, url, mode, size) {
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.addInitScript(({ theme, contrast }) => {
    localStorage.setItem('dumpit-theme', theme)
    localStorage.setItem('dumpit-contrast', contrast)
  }, mode)
  await page.clock.setFixedTime(NOW)
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode.theme)
}

async function pourOut(page, text = DUMP_SAMPLE.text) {
  await page.getByRole('textbox', { name: '쏟아내기' }).fill(text)
  await page.getByRole('button', { name: '정리하기' }).click()
}

const rowOf = (page, title) => page.locator('.dump-it', { hasText: title })
const kindButton = (page, title, label) => (
  rowOf(page, title).getByRole('group', { name: '종류' }).getByRole('button', { name: label, exact: true })
)

async function toResult(page) {
  await pourOut(page)
  await expect(page.getByText('항목 10개')).toBeVisible()
}

async function expectNoHorizontalOverflow(page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, '가로 넘침').toBeLessThanOrEqual(clientWidth)
}

async function capture(page, testInfo, state, size, mode) {
  await page.evaluate(() => document.fonts.ready)
  await expectNoHorizontalOverflow(page)
  await page.screenshot({
    path: path.join(testInfo.project.outputDir, 'dump', `${state}-${size.name}-${mode.name}.png`),
    fullPage: true,
    animations: 'disabled',
  })
}

// run은 화면을 해당 상태로 만든다. highContrast는 결과 화면의 라이트 고대비 캡처도 남긴다.
const STATES = [
  {
    name: '입력',
    run: async (page) => {
      await page.getByRole('textbox', { name: '쏟아내기' }).fill(DUMP_SAMPLE.text)
      await expect(page.getByRole('button', { name: '정리하기' })).toBeEnabled()
    },
  },
  {
    name: '한도넘김',
    run: async (page) => {
      await page.getByRole('textbox', { name: '쏟아내기' }).fill('가'.repeat(1501))
      await expect(page.getByRole('button', { name: '정리하기' })).toBeDisabled()
    },
  },
  {
    name: '처리',
    run: async (page, app) => {
      const release = app.deferNext('extract')
      await pourOut(page)
      await expect(page.getByText('할 일과 아이디어를 뽑는 중…')).toBeVisible()
      return () => release()
    },
  },
  {
    name: '첫실패',
    run: async (page, app) => {
      app.allowConsole('error', /status of 502/, 1)
      app.failNext('extract', 502, EXTRACT_FAILED)
      await pourOut(page)
      await expect(page.getByRole('button', { name: '다시 시도 (1번 남음)' })).toBeVisible()
    },
  },
  {
    name: '두번째실패',
    run: async (page, app) => {
      app.allowConsole('error', /status of 502/, 1)
      app.allowConsole('error', /status of 410/, 1)
      app.failNext('extract', 502, EXTRACT_FAILED)
      app.failNext('extract', 410, EXTRACT_EXHAUSTED)
      await pourOut(page)
      await page.getByRole('button', { name: '다시 시도 (1번 남음)' }).click()
      await expect(page.getByRole('button', { name: /^처음부터 다시/ })).toBeVisible()
    },
  },
  {
    name: '결과',
    highContrast: true,
    run: async (page) => {
      await toResult(page)
      await page.getByRole('button', { name: `${I1.task.title} 편집` }).click()
      await expect(page.getByLabel('할 일 제목')).toBeVisible()
    },
  },
  {
    name: '종류바꿈',
    highContrast: true,
    run: async (page) => {
      await toResult(page)
      await kindButton(page, I10.idea.title, '할 일').click()
      await expect(page.locator('.dump-mkbar')).toContainText('할 일 6 · 아이디어 5')
    },
  },
  {
    name: '둘다펼침',
    highContrast: true,
    run: async (page) => {
      await toResult(page)
      await page.getByRole('button', { name: `${I1.task.title} 편집` }).click()
      await page.getByRole('button', { name: `${I7.task.title} 편집` }).click()
      await expect(page.getByLabel('할 일 제목')).toBeVisible()
    },
  },
  {
    name: '완료',
    run: async (page) => {
      await toResult(page)
      await page.getByRole('button', { name: /^만들기 \(10\)$/ }).click()
      await expect(page.getByRole('main').getByText('할 일 5 · 아이디어 6 만들었어요')).toBeVisible()
    },
  },
]

for (const size of WIDTHS) {
  for (const state of STATES) {
    const modes = state.highContrast ? [LIGHT, DARK, LIGHT_HIGH] : [LIGHT, DARK]
    for (const mode of modes) {
      test(`브레인덤프 ${state.name} ${size.name} ${mode.name}`, async ({ page, app }, testInfo) => {
        await open(page, '/brain-dump', mode, size)
        await expect(page.getByRole('heading', { level: 1, name: '브레인덤프' })).toBeVisible()
        const cleanup = await state.run(page, app)
        await capture(page, testInfo, state.name, size, mode)
        cleanup?.()
      })
    }
  }

  for (const mode of [LIGHT, DARK]) {
    test(`아이디어 입구 ${size.name} ${mode.name}`, async ({ page, app }, testInfo) => {
      app.setIdeas([
        { ideaId: 1, title: '동아리 홍보 아이디어', content: '', category: 'HOBBY', pinned: false, parentIdeaId: null, convertedTaskId: null, stickerCode: null, updatedAt: '2026-12-09T09:00:00' },
        { ideaId: 2, title: '포스터 문구 모으기', content: '', category: 'HOBBY', pinned: false, parentIdeaId: 1, convertedTaskId: null, stickerCode: null, updatedAt: '2026-12-09T10:00:00' },
      ])
      await open(page, '/ideas', mode, size)
      await expect(page.getByRole('link', { name: '브레인덤프에서 쏟아내기' })).toBeVisible()
      await capture(page, testInfo, '아이디어입구', size, mode)
    })
  }
}
