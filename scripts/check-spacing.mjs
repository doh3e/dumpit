#!/usr/bin/env node
// 간격 척도(4·8·16·24·32·48) 검사. 허용 목록·접두를 바꾸면 스펙 §6.2와 함께 맞춘다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const PX_SCALE = new Set([0, 2, 4, 8, 16, 24, 32, 48])
// Tailwind 단위 값: 1=4px, 2=8px, 6=24px, 12=48px. 0.5(2px)는 일부러 제외한다.
const TW_OK = new Set(['0', '1', '2', '4', '6', '8', '12', 'auto'])

const TW_RE = new RegExp(
  '(?<=^|[\\s"\'`{(])' +
    '((?:[^\\s"\'`:]+:)*)(!?)(-?)' +
    '(gap-x|gap-y|space-x|space-y|gap|px|py|pt|pr|pb|pl|mx|my|mt|mr|mb|ml|p|m)-' +
    '(\\[[^\\]\\s]*\\]|\\d+(?:\\.\\d+)?|auto|px)' +
    '(?=$|[\\s"\'`}),;])',
  'g',
)

// 이유가 비어 있으면 예외가 아니다.
function hasException(line) {
  const i = line.indexOf('spacing-ok:')
  if (i < 0) return false
  const reason = line
    .slice(i + 'spacing-ok:'.length)
    .replace(/\s*\*\/\s*\}?\s*$/, '')
    .trim()
  return reason.length > 0
}

function eachLine(text, fn) {
  const out = []
  text.split(/\r?\n/).forEach((line, idx) => {
    if (hasException(line)) return
    fn(line, idx + 1, out)
  })
  return out
}

export function scanWeb(text, file) {
  return eachLine(text, (line, no, out) => {
    for (const m of line.matchAll(TW_RE)) {
      const [, , bang, neg, prefix, val] = m
      let ok
      const px = /^\[(-?\d+(?:\.\d+)?)px\]$/.exec(val)
      if (px) ok = PX_SCALE.has(Math.abs(Number(px[1])))
      else if (val.startsWith('[')) ok = true
      else ok = TW_OK.has(val)
      if (!ok) out.push({ file, line: no, value: `${bang}${neg}${prefix}-${val}` })
    }
  })
}

const MOBILE_RE =
  /\b((?:padding|margin)(?:Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?|gap|rowGap|columnGap)\s*:\s*(-?\d+(?:\.\d+)?)(?=\s*(?:[,}]|$|\/\/|\/\*))/g

export function scanMobile(text, file) {
  return eachLine(text, (line, no, out) => {
    for (const m of line.matchAll(MOBILE_RE)) {
      if (!PX_SCALE.has(Math.abs(Number(m[2])))) out.push({ file, line: no, value: m[2] })
    }
  })
}

export function scanCss(text, file) {
  // 주석은 줄 번호를 유지한 채 공백으로 지운다.
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
  const lines = text.split(/\r?\n/)
  const lineAt = (idx) => src.slice(0, idx).split('\n').length
  const out = []
  const ruleRe = /([^{}]*)\{([^{}]*)\}/g
  const declRe = /((?:padding|margin)[\w-]*|gap|row-gap|column-gap)\s*:\s*([^;}]+)/g
  for (const rule of src.matchAll(ruleRe)) {
    if (/\.(?:land|sbx)-/.test(rule[1])) continue
    const bodyStart = rule.index + rule[1].length + 1
    for (const d of rule[2].matchAll(declRe)) {
      if (/calc\(|var\(/.test(d[2])) continue
      const no = lineAt(bodyStart + d.index)
      if (hasException(lines[no - 1] ?? '')) continue
      for (const tok of d[2].replace(/!\s*important/gi, '').trim().split(/\s+/)) {
        const m = /^(-?\d*\.?\d+)px$/.exec(tok)
        if (m && !PX_SCALE.has(Math.abs(Number(m[1])))) out.push({ file, line: no, value: tok })
      }
    }
  }
  return out
}

function walk(p, exts, out = []) {
  if (!fs.existsSync(p)) return out
  const st = fs.statSync(p)
  if (st.isFile()) {
    if (exts.some((e) => p.endsWith(e))) out.push(p)
    return out
  }
  for (const name of fs.readdirSync(p)) {
    if (name === 'node_modules' || name === '__tests__') continue
    walk(path.join(p, name), exts, out)
  }
  return out
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const [mode, ...extra] = process.argv.slice(2)
  if (mode !== '--web' && mode !== '--mobile') {
    console.error('usage: check-spacing.mjs --web|--mobile [path...]')
    process.exit(2)
  }
  const web = mode === '--web'
  const exts = web ? ['.jsx', '.js'] : ['.ts', '.tsx']
  const roots = extra.length
    ? extra.map((p) => path.resolve(p))
    : web
      ? [path.join(root, 'frontend/src')]
      : [path.join(root, 'mobile/app'), path.join(root, 'mobile/src')]
  const missing = roots.filter((r) => !fs.existsSync(r))
  if (missing.length) {
    console.error(`경로 없음: ${missing.join(', ')}`)
    process.exit(2)
  }
  const files = roots
    .flatMap((r) => walk(r, [...exts, ...(web ? ['.css'] : [])]))
    .filter((f) => !f.endsWith('.d.ts'))
    .filter((f) => web || !f.split(path.sep).join('/').includes('/mobile/app/') || f.endsWith('.tsx'))
  if (!files.length) {
    console.error('스캔한 파일이 0개: 경로나 확장자를 확인하세요')
    process.exit(2)
  }
  const findings = []
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/')
    if (/\.test\.[^/]+$/.test(rel) || rel.startsWith('mobile/modules/')) continue
    const text = fs.readFileSync(f, 'utf8')
    if (f.endsWith('.css')) {
      if (rel === 'frontend/src/index.css') findings.push(...scanCss(text, rel))
    } else {
      findings.push(...(web ? scanWeb : scanMobile)(text, rel))
    }
  }
  for (const f of findings) console.log(`${f.file}:${f.line}: ${f.value}`)
  console.log(`${findings.length} findings`)
  process.exit(findings.length ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main()
