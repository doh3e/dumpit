import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const repoRoot = new URL('../../../', import.meta.url)
const webLicenses = new URL('frontend/public/licenses/', repoRoot)

describe('웹에서 서빙하는 라이선스 고지', () => {
  it('"적용 파일"은 저장소에 있는 파일을 가리킨다', () => {
    const lines = readdirSync(webLicenses)
      .filter((name) => name.endsWith('.txt'))
      .flatMap((name) => readFileSync(new URL(name, webLicenses), 'utf8')
        .split(/\r?\n/)
        .filter((line) => line.startsWith('적용 파일:'))
        .map((line) => [name, line.slice('적용 파일:'.length).trim()]))
    expect(lines.length).toBeGreaterThan(0)
    for (const [name, path] of lines) {
      expect(existsSync(new URL(path, repoRoot)), `${name}: ${path}`).toBe(true)
    }
  })

  // 앱 상점은 웹이 서빙하는 고지(dumpit.kr/licenses/icons-essential.txt)를 연다 — 두 사본은 같아야 한다
  it('icons-essential.txt 웹·앱 사본은 같다', () => {
    const web = readFileSync(new URL('icons-essential.txt', webLicenses), 'utf8')
    const app = readFileSync(new URL('mobile/docs/licenses/icons-essential.txt', repoRoot), 'utf8')
    expect(app).toBe(web)
  })
})
