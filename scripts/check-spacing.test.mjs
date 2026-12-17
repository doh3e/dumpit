import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { scanWeb, scanCss, scanMobile } from './check-spacing.mjs'

const values = (fs) => fs.map((f) => f.value)

test('web: 척도 밖 Tailwind 값', () => {
  const fs = scanWeb('<div className="p-3 sm:px-6 -mt-2.5 gap-[6px]">', 'a.jsx')
  assert.deepEqual(values(fs), ['p-3', '-mt-2.5', 'gap-[6px]'])
  assert.equal(fs[0].line, 1)
  assert.equal(fs[0].file, 'a.jsx')
})

test('web: 허용 값은 0건', () => {
  assert.equal(scanWeb('className="p-4 gap-2 mt-12"', 'a.jsx').length, 0)
  assert.equal(scanWeb('className="m-auto gap-[16px] p-0 space-y-1"', 'a.jsx').length, 0)
})

test('web: 변형·중요·음수', () => {
  assert.deepEqual(values(scanWeb('className="md:hover:!pt-5 sm:-ml-3"', 'a.jsx')), ['!pt-5', '-ml-3'])
})

test('web: 0.5는 위반, top/w/rounded는 무시', () => {
  assert.deepEqual(values(scanWeb('className="p-0.5 top-3 w-3 rounded-3 h-5"', 'a.jsx')), ['p-0.5'])
})

test('web: spacing-ok', () => {
  assert.equal(scanWeb('className="p-3" // spacing-ok: 위젯', 'a.jsx').length, 0)
  assert.equal(scanWeb('<i className="p-3" />{/* spacing-ok: 위젯 */}', 'a.jsx').length, 0)
  assert.equal(scanWeb('className="p-3" // spacing-ok:', 'a.jsx').length, 1)
})

test('css: 단축 속성은 척도 밖 값만', () => {
  const fs = scanCss('.a{padding:10px 16px}', 'index.css')
  assert.deepEqual(values(fs), ['10px'])
})

test('css: land-/sbx- 선택자 제외, calc 제외', () => {
  assert.equal(scanCss('.land-x{padding:46px}', 'i.css').length, 0)
  assert.equal(scanCss('.a .sbx-y{margin:-7px}', 'i.css').length, 0)
  assert.equal(scanCss('.a{padding:calc(10px + 2px)}', 'i.css').length, 0)
  assert.deepEqual(values(scanCss('@media (x){\n.b{\n gap: 12px;\n margin-top:-8px }\n}', 'i.css')), ['12px'])
  assert.equal(scanCss('.b{gap:12px}', 'i.css')[0].line, 1)
})

test('mobile: 숫자 리터럴만', () => {
  assert.deepEqual(values(scanMobile('{ paddingHorizontal: 14, gap: 8 }', 'a.tsx')), ['14'])
  assert.equal(scanMobile('{ padding: PAD_V }', 'a.tsx').length, 0)
  assert.equal(scanMobile('{ padding: 4 * 3 }', 'a.tsx').length, 0)
  assert.deepEqual(values(scanMobile('{ marginTop: -6 }', 'a.tsx')), ['-6'])
})

test('mobile: spacing-ok', () => {
  assert.equal(scanMobile('{ padding: 10 } // spacing-ok: 줄높이 20 + 10×2 = 40', 'a.tsx').length, 0)
  assert.equal(scanMobile('{ padding: 10 } // spacing-ok:', 'a.tsx').length, 1)
  assert.equal(scanMobile('{ padding: 10 } // spacing-ok:   ', 'a.tsx').length, 1)
})

test('css: !important 붙은 값도 판정', () => {
  assert.deepEqual(values(scanCss('.a{padding:10px!important}', 'i.css')), ['10px'])
  assert.deepEqual(values(scanCss('.a{margin:12px ! important}', 'i.css')), ['12px'])
})

const cli = (...args) =>
  spawnSync(process.execPath, [fileURLToPath(new URL('./check-spacing.mjs', import.meta.url)), ...args], { encoding: 'utf8' })

test('cli: 없는 경로는 exit 2', () => {
  const r = cli('--web', 'no/such/path')
  assert.equal(r.status, 2)
  assert.match(r.stderr, /경로 없음/)
})

test('cli: 스캔 파일 0개면 exit 2', () => {
  const r = cli('--web', fileURLToPath(new URL('./check-spacing.test.mjs', import.meta.url)))
  assert.equal(r.status, 2)
})
