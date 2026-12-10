const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { pathToFileURL } = require('node:url')
const vm = require('node:vm')

const electronDir = path.resolve(__dirname, '..', 'electron')
const repoRoot = path.resolve(__dirname, '..', '..')
const widgetPreloadPath = path.join(electronDir, 'pomodoro-widget-preload.cjs')
const widgetHtmlPath = path.join(electronDir, 'pomodoro-widget.html')
const statePath = path.join(electronDir, 'pomodoro-state.cjs')
const iconsPath = path.join(repoRoot, 'frontend', 'src', 'assets', 'pixel', 'icons.generated.js')
const pixelMarkSourcePath = path.join(repoRoot, 'frontend', 'src', 'components', 'common', 'PixelMark.jsx')

const ELEMENT_IDS = [
  'mode', 'open', 'close', 'pick', 'taskValue', 'task', 'time', 'fill', 'knob',
  'elapsed', 'total', 'stop', 'play', 'settings', 'foot',
]

const LIGHT = {
  focus: '#D13F30',
  break: '#F8DFD6',
  breakOn: '#B53528',
  breakLine: '#B53528',
  bg: '#F7EFDF',
  card: '#FFFDF6',
  fg: '#33271E',
  sub: '#726553',
  line: '#E0D2B6',
  edge: '#3A2C21',
  onAccent: '#FFFBF0',
}

const DARK = {
  focus: '#F09355',
  break: '#563C46',
  breakOn: '#F29F68',
  breakLine: '#F29F68',
  bg: '#1F1B2E',
  card: '#2B2442',
  fg: '#F2E9D8',
  sub: '#9E94A9',
  line: '#413966',
  edge: '#141021',
  onAccent: '#241E14',
}

const FOCUS_STATE = {
  active: true,
  mode: 'FOCUS',
  time: '12:13',
  running: true,
  progress: 51.1,
  modeLabel: 'FOCUS 2/4',
  elapsed: '12:47',
  total: '25:00',
  idle: false,
  completedCount: 1,
  selectedTaskId: 'task-1',
  taskTitle: '발표 자료 만들기',
  tasks: [
    { id: 'task-1', title: '발표 자료 만들기' },
    { id: 'task-2', title: '빨래 완료' },
  ],
  colors: { ...LIGHT, onFocus: '#FFFBF0', accentText: '#B53528', pxLine: '#3A2C21' },
}

class FakeClassList {
  constructor() {
    this.values = new Set()
  }

  contains(name) {
    return this.values.has(name)
  }

  toggle(name, force) {
    const enabled = force === undefined ? !this.values.has(name) : Boolean(force)
    if (enabled) {
      this.values.add(name)
    } else {
      this.values.delete(name)
    }
    return enabled
  }
}

class FakeStyle {
  constructor() {
    this.properties = new Map()
  }

  setProperty(name, value) {
    this.properties.set(name, String(value))
  }
}

class FakeElement {
  constructor(tagName = 'div', attributes = {}) {
    this.tagName = tagName.toUpperCase()
    this.attributes = { ...attributes }
    this.children = []
    this.classList = new FakeClassList()
    this.listeners = new Map()
    this.parent = null
    this.replaceChildrenCalls = 0
    this.style = new FakeStyle()
    this.textContent = ''
    this.value = ''
  }

  get options() {
    return this.children
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || []
    listeners.push(listener)
    this.listeners.set(type, listeners)
  }

  appendChild(child) {
    child.parent = this
    this.children.push(child)
    return child
  }

  dispatchEvent(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ target: this, ...event })
    }
  }

  getAttribute(name) {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null
  }

  querySelector(tagName) {
    for (const child of this.children) {
      if (child.tagName === tagName.toUpperCase()) return child
      const nested = child.querySelector(tagName)
      if (nested) return nested
    }
    return null
  }

  remove() {
    if (!this.parent) return
    this.parent.children = this.parent.children.filter((child) => child !== this)
    this.parent = null
  }

  replaceChildren(...children) {
    this.replaceChildrenCalls += 1
    this.children = [...children]
    if (this.tagName === 'SELECT') this.value = ''
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value)
  }
}

function createEventTarget() {
  const listeners = new Map()
  return {
    addEventListener(type, listener) {
      const registered = listeners.get(type) || []
      registered.push(listener)
      listeners.set(type, registered)
    },
    dispatchEvent(type, event = {}) {
      for (const listener of listeners.get(type) || []) {
        listener(event)
      }
    },
  }
}

function iconSvg(button, grid, base, href) {
  const svg = button.appendChild(new FakeElement('svg', { 'data-grid': String(grid), 'data-base': String(base) }))
  svg.appendChild(new FakeElement('use', { href }))
  return svg
}

function loadWidgetPreload({ devicePixelRatio = 1, getComputedStyle, matchMedia } = {}) {
  const elements = Object.fromEntries(ELEMENT_IDS.map((id) => [id, new FakeElement(id === 'task' ? 'select' : 'div')]))
  const svgs = {
    open: iconSvg(elements.open, 24, 24, '#i-collapse'),
    close: iconSvg(elements.close, 12, 24, '#m-close'),
    chevron: iconSvg(elements.pick, 12, 24, '#m-chevron'),
    stop: iconSvg(elements.stop, 24, 24, '#i-stop'),
    play: iconSvg(elements.play, 24, 24, '#i-play'),
    settings: iconSvg(elements.settings, 24, 24, '#i-setting'),
  }
  const documentEvents = createEventTarget()
  const windowEvents = createEventTarget()
  const rootStyle = new FakeStyle()
  const sent = []
  const ipcListeners = new Map()
  const exposed = new Map()

  const document = {
    ...documentEvents,
    body: new FakeElement('body'),
    documentElement: { style: rootStyle },
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => elements[id] || null,
    querySelectorAll: (selector) => {
      assert.equal(selector, 'svg[data-grid][data-base]')
      return Object.values(svgs)
    },
  }
  const window = { ...windowEvents, devicePixelRatio }
  if (getComputedStyle) window.getComputedStyle = getComputedStyle
  if (matchMedia) window.matchMedia = matchMedia
  const ipcRenderer = {
    on(channel, listener) {
      ipcListeners.set(channel, listener)
    },
    removeListener(channel, listener) {
      if (ipcListeners.get(channel) === listener) ipcListeners.delete(channel)
    },
    send(...args) {
      sent.push(args)
    },
  }
  const contextBridge = {
    exposeInMainWorld(name, value) {
      exposed.set(name, value)
    },
  }
  const context = {
    document,
    require(specifier) {
      if (specifier === './pomodoro-state.cjs') return require(statePath)
      assert.equal(specifier, 'electron')
      return { contextBridge, ipcRenderer }
    },
    window,
  }

  vm.runInNewContext(fs.readFileSync(widgetPreloadPath, 'utf8'), context, { filename: widgetPreloadPath })
  window.dispatchEvent('DOMContentLoaded')

  return {
    context,
    document,
    elements,
    exposed,
    ipcListeners,
    rootVariables: rootStyle.properties,
    sent,
    svgs,
    window,
  }
}

function sendState(harness, payload) {
  const listener = harness.ipcListeners.get('dumpit:pomodoro-widget-state')
  assert.equal(typeof listener, 'function')
  listener({}, payload)
}

function bodyClasses(harness) {
  return ['break', 'paused', 'idle', 'inactive'].filter((name) => harness.document.body.classList.contains(name))
}

function commands(harness) {
  return harness.sent
    .filter(([channel]) => channel === 'dumpit:pomodoro-widget-command')
    .map(([, command]) => command)
}

function luminance(color) {
  const channels = color.startsWith('#')
    ? color.slice(1).match(/../g).map((value) => Number.parseInt(value, 16))
    : color.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number)
  const [red, green, blue] = channels.map((value) => value / 255).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrastRatio(first, second) {
  const firstLuminance = luminance(first)
  const secondLuminance = luminance(second)
  return (Math.max(firstLuminance, secondLuminance) + 0.05)
    / (Math.min(firstLuminance, secondLuminance) + 0.05)
}

function symbolPaths(html, id) {
  const symbol = html.match(new RegExp(`<symbol id="${id}"[^>]*>([\\s\\S]*?)</symbol>`))
  assert.ok(symbol, `<symbol id="${id}">가 필요합니다`)
  return [...symbol[1].matchAll(/\bd="([^"]*)"/g)].map((match) => match[1])
}

function pixelMarkPath(name) {
  const source = fs.readFileSync(pixelMarkSourcePath, 'utf8')
  const match = source.match(new RegExp(`\\b${name}: '([^']*)'`))
  assert.ok(match, `PixelMark ${name} 경로가 필요합니다`)
  return match[1]
}

test('contextBridge API가 기존 IPC 채널과 상태 구독 해제를 유지한다', () => {
  const harness = loadWidgetPreload()
  const api = harness.exposed.get('dumpitPomodoroWidget')
  let receivedState = null

  assert.ok(api)
  const unsubscribe = api.onState((payload) => {
    receivedState = payload
  })
  const stateListener = harness.ipcListeners.get('dumpit:pomodoro-widget-state')
  stateListener({}, { mode: 'BREAK' })
  assert.equal(receivedState.mode, 'BREAK')

  api.close()
  api.command('toggle')
  api.openMain()
  api.ready()

  assert.equal(harness.sent.filter(([channel]) => channel === 'dumpit:pomodoro-widget-close').length, 1)
  assert.deepEqual(commands(harness), ['toggle'])
  assert.equal(harness.sent.filter(([channel]) => channel === 'dumpit:pomodoro-widget-open-main').length, 1)
  assert.equal(harness.sent.filter(([channel]) => channel === 'dumpit:pomodoro-widget-ready').length, 2)

  unsubscribe()
  assert.equal(harness.ipcListeners.has('dumpit:pomodoro-widget-state'), false)
})

test('집중 상태: 모드·남은 시간·재생바·일시정지 버튼·오늘 집중을 그린다', () => {
  const harness = loadWidgetPreload()
  const { elements, svgs } = harness

  sendState(harness, FOCUS_STATE)

  assert.equal(elements.mode.textContent, 'FOCUS 2/4')
  assert.equal(elements.time.textContent, '12:13')
  assert.equal(elements.time.attributes['aria-label'], '집중 남은 시간 12분 13초')
  assert.equal(elements.elapsed.textContent, '12:47')
  assert.equal(elements.total.textContent, '25:00')
  assert.equal(elements.fill.style.width, '51.1%')
  assert.equal(elements.knob.style.left, '51.1%')
  assert.equal(elements.play.attributes['aria-label'], '일시정지')
  assert.equal(elements.play.attributes.title, '일시정지')
  assert.equal(svgs.play.querySelector('use').getAttribute('href'), '#i-pause')
  assert.equal(elements.foot.textContent, '오늘 집중 1번')
  assert.equal(elements.taskValue.textContent, '발표 자료 만들기')
  assert.equal(elements.pick.classList.contains('empty'), false)
  assert.equal(elements.task.value, 'task-1')
  assert.deepEqual(elements.task.options.map(({ value, textContent }) => ({ value, textContent })), [
    { value: '', textContent: '선택 안 함' },
    { value: 'task-1', textContent: '발표 자료 만들기' },
    { value: 'task-2', textContent: '빨래 완료' },
  ])
  assert.deepEqual(bodyClasses(harness), [])
  for (const id of ['stop', 'play', 'settings', 'task']) {
    assert.equal(elements[id].disabled, false, `#${id}는 눌러야 한다`)
  }
})

test('일시정지: body paused, ▶는 시작', () => {
  const harness = loadWidgetPreload()

  sendState(harness, { ...FOCUS_STATE, running: false, modeLabel: 'PAUSE' })

  assert.deepEqual(bodyClasses(harness), ['paused'])
  assert.equal(harness.elements.mode.textContent, 'PAUSE')
  assert.equal(harness.elements.play.attributes['aria-label'], '시작')
  assert.equal(harness.svgs.play.querySelector('use').getAttribute('href'), '#i-play')
})

test('휴식: body break, 남은 시간 이름은 휴식', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    ...FOCUS_STATE,
    mode: 'BREAK',
    modeLabel: 'BREAK 2/4',
    time: '03:20',
    elapsed: '01:40',
    total: '05:00',
    progress: 33.3,
  })

  assert.deepEqual(bodyClasses(harness), ['break'])
  assert.equal(harness.elements.time.attributes['aria-label'], '휴식 남은 시간 3분 20초')
  assert.equal(harness.elements.fill.style.width, '33.3%')
})

test('대기: #stop만 비활성이고 할 일이 없으면 칸도 비활성 + 할 일이 없어요', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    ...FOCUS_STATE,
    running: false,
    idle: true,
    progress: 0,
    modeLabel: 'FOCUS 1/4',
    time: '25:00',
    elapsed: '00:00',
    selectedTaskId: '',
    taskTitle: '',
    tasks: [],
  })

  assert.deepEqual(bodyClasses(harness), ['idle'])
  assert.equal(harness.elements.stop.disabled, true)
  assert.equal(harness.elements.play.disabled, false)
  assert.equal(harness.elements.settings.disabled, false)
  assert.equal(harness.elements.task.disabled, true)
  assert.equal(harness.elements.taskValue.textContent, '할 일이 없어요')
  assert.equal(harness.elements.pick.classList.contains('empty'), true)
  assert.deepEqual(harness.elements.task.options.map(({ value, textContent }) => ({ value, textContent })), [
    { value: '', textContent: '할 일이 없어요' },
  ])
})

test('할 일이 있는데 고르지 않으면 칸 값은 선택 안 함이다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, { ...FOCUS_STATE, selectedTaskId: '', taskTitle: '' })

  assert.equal(harness.elements.taskValue.textContent, '선택 안 함')
  assert.equal(harness.elements.pick.classList.contains('empty'), true)
  assert.equal(harness.elements.task.disabled, false)
})

test('비활성: 시간 --:--, 재생바 0, ■▶⚙·칸은 비활성이고 열기·닫기는 남는다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, FOCUS_STATE)
  sendState(harness, { active: false })

  assert.deepEqual(bodyClasses(harness), ['inactive'])
  assert.equal(harness.elements.mode.textContent, '')
  assert.equal(harness.elements.time.textContent, '--:--')
  assert.equal(harness.elements.time.attributes['aria-label'], '타이머 대기 중')
  assert.equal(harness.elements.fill.style.width, '0%')
  assert.equal(harness.elements.knob.style.left, '0%')
  for (const id of ['stop', 'play', 'settings', 'task']) {
    assert.equal(harness.elements[id].disabled, true, `#${id}는 비활성이어야 한다`)
  }
  assert.notEqual(harness.elements.open.disabled, true)
  assert.notEqual(harness.elements.close.disabled, true)
})

test('completedCount 0은 빈 글자', () => {
  const harness = loadWidgetPreload()

  sendState(harness, FOCUS_STATE)
  assert.equal(harness.elements.foot.textContent, '오늘 집중 1번')

  sendState(harness, { ...FOCUS_STATE, completedCount: 0 })
  assert.equal(harness.elements.foot.textContent, '')
})

test('재생바는 0에서 100 사이로 제한한다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, { ...FOCUS_STATE, progress: 120 })
  assert.equal(harness.elements.fill.style.width, '100%')

  sendState(harness, { ...FOCUS_STATE, progress: -25 })
  assert.equal(harness.elements.fill.style.width, '0%')

  sendState(harness, { ...FOCUS_STATE, progress: Number.NaN })
  assert.equal(harness.elements.fill.style.width, '0%')
})

test('색 매핑: onFocus·accentText·pxLine과 테마 토큰을 CSS 변수로 둔다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    colors: {
      ...LIGHT,
      breakOn: '#A0302A',
      breakLine: '#802A20',
      onFocus: '#FFFFFF',
      accentText: '#932B20',
      pxLine: 'rgb(58, 44, 33)',
    },
  })

  const vars = harness.rootVariables
  assert.equal(vars.get('--on-pomo-focus'), '#FFFFFF')
  assert.equal(vars.get('--accent-text'), '#932B20')
  assert.equal(vars.get('--px-line'), 'rgb(58, 44, 33)')
  assert.equal(vars.get('--on-pomo-break'), '#A0302A')
  assert.equal(vars.get('--pomo-break-line'), '#802A20')
  assert.equal(vars.get('--pomo-focus'), LIGHT.focus)
  assert.equal(vars.get('--pomo-break'), LIGHT.break)
  assert.equal(vars.get('--card'), LIGHT.card)
  assert.equal(vars.get('--fg'), LIGHT.fg)
  assert.equal(vars.get('--sub'), LIGHT.sub)
  assert.equal(vars.get('--line'), LIGHT.line)
})

test('색 대체: onFocus가 없으면 파생, pxLine이 없으면 edge, accentText가 없으면 fg', () => {
  const harness = loadWidgetPreload()

  sendState(harness, { colors: LIGHT })

  const vars = harness.rootVariables
  assert.ok(contrastRatio(vars.get('--on-pomo-focus'), LIGHT.focus) >= 4.5)
  assert.equal(vars.get('--px-line'), LIGHT.edge)
  assert.equal(vars.get('--accent-text'), LIGHT.fg)
})

test('다크: 웹이 풀어 보낸 px-line을 쓰고, 못 풀린 color-mix도 edge로 떨어뜨리지 않는다', () => {
  // Chromium(Electron 30)은 color-mix() 계산값을 rgb()가 아니라 color(srgb …)로 내놓는다 — 웹 프로브가 보내는 실제 모양
  const probedMix = 'color(srgb 0.558824 0.527451 0.552941)'
  const resolved = loadWidgetPreload()
  sendState(resolved, { colors: { ...DARK, pxLine: probedMix, onFocus: 'rgb(36, 30, 20)' } })
  assert.equal(resolved.rootVariables.get('--px-line'), probedMix)
  assert.equal(resolved.rootVariables.get('--on-pomo-focus'), 'rgb(36, 30, 20)')

  const unresolvedMix = 'color-mix(in srgb, #F2E9D8 50%, #2B2442)'
  const computed = loadWidgetPreload({
    getComputedStyle: (element) => ({ color: element.style.color === unresolvedMix ? probedMix : '' }),
  })
  sendState(computed, { colors: { ...DARK, pxLine: unresolvedMix } })
  assert.equal(computed.rootVariables.get('--px-line'), probedMix)
  assert.deepEqual(computed.document.body.children, [], '계산용 요소는 남기지 않는다')

  const noComputedStyle = loadWidgetPreload()
  sendState(noComputedStyle, { colors: { ...DARK, pxLine: unresolvedMix } })
  const fallback = noComputedStyle.rootVariables.get('--px-line')
  assert.notEqual(fallback, DARK.edge)
  assert.ok(contrastRatio(fallback, DARK.card) >= 3)

  const oldWeb = loadWidgetPreload()
  sendState(oldWeb, { colors: DARK })
  assert.notEqual(oldWeb.rootVariables.get('--px-line'), DARK.edge)
  assert.ok(contrastRatio(oldWeb.rootVariables.get('--px-line'), DARK.card) >= 3)
})

test('밝기가 비슷한 뽀모도로 스킨도 집중·휴식 글자 대비를 각각 4.5:1로 파생한다', () => {
  const harness = loadWidgetPreload()
  const colors = {
    focus: '#A8763E',
    break: '#5C8A6E',
    bg: '#F7E7EE',
    card: '#FEFAFC',
    fg: '#33271E',
    sub: '#726553',
    line: '#E5BCCE',
    edge: '#46243A',
    onAccent: '#FFF6FA',
  }

  sendState(harness, { colors })

  const focusText = harness.rootVariables.get('--on-pomo-focus')
  const breakText = harness.rootVariables.get('--on-pomo-break')
  assert.match(String(focusText), /^#[0-9A-F]{6}$/i)
  assert.match(String(breakText), /^#[0-9A-F]{6}$/i)
  assert.ok(contrastRatio(focusText, colors.focus) >= 4.5)
  assert.ok(contrastRatio(breakText, colors.break) >= 4.5)
  assert.equal(harness.rootVariables.get('--pomo-focus'), colors.focus)
  assert.equal(harness.rootVariables.get('--pomo-break'), colors.break)
})

test('breakOn이 오면 휴식 글자를 그 값으로 두고 breakLine이 없으면 진행선도 같은 색이다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    colors: { break: '#563C46', breakOn: ' #F29F68 ', bg: '#1F1B2E', fg: '#F2E9D8', onAccent: '#241E14' },
  })

  assert.equal(harness.rootVariables.get('--pomo-break'), '#563C46')
  assert.equal(harness.rootVariables.get('--on-pomo-break'), '#F29F68')
  assert.equal(harness.rootVariables.get('--pomo-break-line'), '#F29F68')
})

test('breakLine이 오면 휴식 진행선만 그 값으로 그리고 휴식 글자는 breakOn을 유지한다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    colors: {
      break: '#932B20',
      breakOn: '#FFFBF0',
      breakLine: ' #932B20 ',
      bg: '#F7EFDF',
      fg: '#1A120C',
      onAccent: '#FFFBF0',
    },
  })

  assert.equal(harness.rootVariables.get('--on-pomo-break'), '#FFFBF0')
  assert.equal(harness.rootVariables.get('--pomo-break-line'), '#932B20')
})

test('breakOn이 없으면 대체 색으로 읽히는 글자를 고른다', () => {
  const chrome = { bg: '#F7EFDF', fg: '#33271E', onAccent: '#FFFBF0' }

  const oldWeb = loadWidgetPreload()
  sendState(oldWeb, { colors: { ...chrome, break: '#387F77' } })
  assert.ok(contrastRatio(oldWeb.rootVariables.get('--on-pomo-break'), '#387F77') >= 4.5)

  const emptyBreakOn = loadWidgetPreload()
  sendState(emptyBreakOn, { colors: { ...chrome, break: '#387F77', breakOn: '' } })
  assert.ok(contrastRatio(emptyBreakOn.rootVariables.get('--on-pomo-break'), '#387F77') >= 4.5)

  const noBreak = loadWidgetPreload()
  sendState(noBreak, { colors: chrome })
  assert.equal(noBreak.rootVariables.get('--on-pomo-break'), '#B53528')
  assert.equal(noBreak.rootVariables.get('--pomo-break-line'), '#B53528')
})

test('현대 rgb 알파 표기의 실제 합성색을 기준으로 안전한 글자색을 선택한다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    colors: {
      focus: 'rgb(255 255 255 / 50%)',
      break: 'rgb(168 118 62 / 100%)',
      bg: '#000000',
      fg: 'rgba(255, 255, 255, 1)',
      onAccent: '#FFFFFF',
    },
  })

  assert.equal(harness.rootVariables.get('--on-pomo-focus'), '#000000')
  assert.equal(harness.rootVariables.get('--on-pomo-break'), '#000000')
})

test('color(srgb …) 표기도 대비 계산에 쓴다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, {
    colors: {
      focus: 'color(srgb 0.94 0.58 0.33)',
      bg: '#1F1B2E',
      fg: 'color(srgb 1 1 1 / 100%)',
      onAccent: 'color(srgb 0.14 0.12 0.08)',
      card: 'color(srgb 0.17 0.14 0.26)',
      edge: '#141021',
    },
  })

  assert.equal(harness.rootVariables.get('--pomo-focus'), 'color(srgb 0.94 0.58 0.33)')
  assert.equal(harness.rootVariables.get('--on-pomo-focus'), 'color(srgb 0.14 0.12 0.08)')
  assert.equal(harness.rootVariables.get('--px-line'), 'color(srgb 1 1 1 / 100%)')
})

test('풀 수 없는 색 문자열은 CSS 변수에 넣지 않는다', () => {
  const harness = loadWidgetPreload()

  sendState(harness, { colors: { ...LIGHT, card: 'not-a-color', accentText: 'var(--accent-text)' } })

  assert.equal(harness.rootVariables.has('--card'), false)
  assert.equal(harness.rootVariables.get('--accent-text'), LIGHT.fg)
})

test('할 일 목록은 내용이 바뀔 때만 교체하고 선택 상태는 매 상태마다 유지한다', () => {
  const harness = loadWidgetPreload()
  const tasks = [
    { id: 'task-1', title: '발표 초안 작성' },
    { id: 'task-2', title: '빨래 완료' },
  ]

  sendState(harness, { tasks, selectedTaskId: 'task-1' })
  assert.equal(harness.elements.task.replaceChildrenCalls, 1)
  assert.equal(harness.elements.task.value, 'task-1')

  sendState(harness, { tasks: tasks.map((task) => ({ ...task })), selectedTaskId: 'task-2' })
  assert.equal(harness.elements.task.replaceChildrenCalls, 1)
  assert.equal(harness.elements.task.value, 'task-2')
  assert.equal(harness.elements.taskValue.textContent, '빨래 완료')

  sendState(harness, { tasks: [{ id: 'task-1', title: '수정된 발표 초안' }], selectedTaskId: 'task-1' })
  assert.equal(harness.elements.task.replaceChildrenCalls, 2)
  assert.equal(harness.elements.task.options[1].textContent, '수정된 발표 초안')
  assert.equal(harness.elements.task.value, 'task-1')
})

test('⚙는 openSettings 명령, ■는 reset, ▶는 toggle, 열기·닫기·select는 기존 채널', () => {
  const harness = loadWidgetPreload()
  const { document, elements, sent } = harness

  assert.deepEqual(sent[0], ['dumpit:pomodoro-widget-ready'])

  elements.settings.dispatchEvent('click')
  elements.stop.dispatchEvent('click')
  elements.play.dispatchEvent('click')
  elements.task.value = 'task-2'
  elements.task.dispatchEvent('change')

  // preload가 vm 안에서 만든 객체는 프로토타입이 달라 JSON으로 옮겨 비교한다
  assert.deepEqual(JSON.parse(JSON.stringify(commands(harness))), [
    'openSettings',
    'reset',
    'toggle',
    { type: 'selectTask', taskId: 'task-2' },
  ])

  elements.open.dispatchEvent('click')
  elements.close.dispatchEvent('click')
  document.dispatchEvent('keydown', { key: 'Escape' })

  assert.equal(sent.filter(([channel]) => channel === 'dumpit:pomodoro-widget-open-main').length, 1)
  assert.equal(sent.filter(([channel]) => channel === 'dumpit:pomodoro-widget-close').length, 2)
})

test('crispPx(24, 24, 1.25) = 19.2, crispPx(24, 12, 1.25) = 28.8 이고 svg 크기에 반영한다', () => {
  const harness = loadWidgetPreload({ devicePixelRatio: 1.25 })

  assert.equal(harness.context.crispPx(24, 24, 1.25), 19.2)
  assert.equal(harness.context.crispPx(24, 12, 1.25), 28.8)

  sendState(harness, FOCUS_STATE)
  assert.equal(harness.svgs.play.getAttribute('width'), '19.2')
  assert.equal(harness.svgs.play.getAttribute('height'), '19.2')
  assert.equal(harness.svgs.close.getAttribute('width'), '28.8')
  assert.equal(harness.svgs.chevron.getAttribute('height'), '28.8')

  harness.window.devicePixelRatio = 2
  harness.window.dispatchEvent('resize')
  assert.equal(harness.svgs.play.getAttribute('width'), '24')
  assert.equal(harness.svgs.close.getAttribute('width'), '24')
})

test('해상도 쿼리 change에서 아이콘 크기를 다시 정하고 쿼리를 새 배율로 다시 건다', () => {
  const queries = []
  const matchMedia = (media) => {
    const listeners = new Set()
    const query = {
      media,
      listeners,
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
    }
    queries.push(query)
    return query
  }
  const harness = loadWidgetPreload({ devicePixelRatio: 1, matchMedia })
  assert.deepEqual(queries.map((q) => q.media), ['(resolution: 1dppx)'])
  assert.equal(harness.svgs.play.getAttribute('width'), '24')

  harness.window.devicePixelRatio = 1.25
  for (const listener of [...queries[0].listeners]) listener()
  assert.equal(harness.svgs.play.getAttribute('width'), '19.2')
  assert.deepEqual(queries.map((q) => q.media), ['(resolution: 1dppx)', '(resolution: 1.25dppx)'])
  assert.equal(queries[0].listeners.size, 0)
  assert.equal(queries[1].listeners.size, 1)
})

test('sanitizePomodoroState: 새 필드 형을 검사하고 completedCount는 0 이상 정수로 내린다', () => {
  const { sanitizePomodoroState } = require(statePath)

  const state = sanitizePomodoroState({
    ...FOCUS_STATE,
    modeLabel: 'FOCUS 12/12 PLUS EXTRA',
    completedCount: 2.7,
  })
  assert.equal(state.active, true)
  assert.equal(state.mode, 'FOCUS')
  assert.equal(state.time, '12:13')
  assert.equal(state.running, true)
  assert.equal(state.progress, 51.1)
  assert.equal(state.modeLabel, 'FOCUS 12/12 PLUS')
  assert.equal(state.modeLabel.length, 16)
  assert.equal(state.elapsed, '12:47')
  assert.equal(state.total, '25:00')
  assert.equal(state.idle, false)
  assert.equal(state.completedCount, 2)
  assert.equal(state.selectedTaskId, 'task-1')
  assert.deepEqual(state.tasks, FOCUS_STATE.tasks)
  assert.deepEqual(state.colors, FOCUS_STATE.colors)

  for (const completedCount of [-1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null, undefined, true]) {
    assert.equal(sanitizePomodoroState({ completedCount }).completedCount, 0, `${String(completedCount)} → 0`)
  }

  const garbage = sanitizePomodoroState({
    mode: 'NAP',
    time: 5,
    modeLabel: 42,
    elapsed: null,
    total: {},
    idle: 'yes',
    progress: 250,
    tasks: [null, { id: 7, title: '숫자 id' }, { title: 'id 없음' }],
    colors: 'red',
  })
  assert.equal(garbage.mode, 'FOCUS')
  assert.equal(garbage.time, '--:--')
  assert.equal(garbage.modeLabel, '')
  assert.equal(garbage.elapsed, '--:--')
  assert.equal(garbage.total, '--:--')
  assert.equal(garbage.idle, false)
  assert.equal(garbage.progress, 100)
  assert.deepEqual(garbage.tasks, [{ id: '7', title: '숫자 id' }])
  assert.equal(garbage.colors, null)

  const inactive = sanitizePomodoroState({ active: false })
  assert.equal(inactive.active, false)
  assert.equal(inactive.completedCount, 0)
  assert.deepEqual(inactive.tasks, [])
})

test('FOCUS_MAIN_COMMANDS는 메인 창을 앞으로 가져와야 하는 openSettings만 담는다', () => {
  const { FOCUS_MAIN_COMMANDS } = require(statePath)

  assert.ok(FOCUS_MAIN_COMMANDS instanceof Set)
  assert.deepEqual([...FOCUS_MAIN_COMMANDS], ['openSettings'])
})

test('위젯 HTML이 preload가 쓰는 DOM id와 body 상태 클래스를 제공한다', () => {
  const html = fs.readFileSync(widgetHtmlPath, 'utf8')

  for (const id of ELEMENT_IDS) {
    assert.match(html, new RegExp(`<[^>]+\\bid=["']${id}["']`), `id="${id}" 요소가 필요합니다`)
  }
  assert.match(html, /<select[^>]+\bid="task"/)
  assert.match(html, /<body class="inactive">/, '첫 상태가 오기 전에는 비활성으로 그린다')
  for (const name of ['break', 'paused']) {
    assert.match(html, new RegExp(`body\\.${name}\\b`), `body.${name} 규칙이 필요합니다`)
  }
  for (const [button, href] of [['open', 'i-collapse'], ['close', 'm-close'], ['stop', 'i-stop'],
    ['play', 'i-play'], ['settings', 'i-setting']]) {
    assert.match(html, new RegExp(`id="${button}"[^>]*>\\s*<svg[^>]*\\bdata-grid="\\d+"[^>]*\\bdata-base="\\d+"[^>]*>\\s*<use href="#${href}"`),
      `#${button}는 #${href} 그림을 data-grid·data-base와 함께 둔다`)
  }
})

test('× 경로는 PixelMark.jsx close, 꺾쇠는 chevron, 다섯 아이콘은 icons.generated.js와 같다', async () => {
  const html = fs.readFileSync(widgetHtmlPath, 'utf8')
  const { PIXEL_ICONS } = await import(pathToFileURL(iconsPath).href)

  assert.deepEqual(symbolPaths(html, 'm-close'), [pixelMarkPath('close')])
  assert.deepEqual(symbolPaths(html, 'm-chevron'), [pixelMarkPath('chevron')])
  for (const name of ['play', 'pause', 'stop', 'setting', 'collapse']) {
    const icon = PIXEL_ICONS[name]
    assert.deepEqual(symbolPaths(html, `i-${name}`), [icon.line, icon.fill].filter(Boolean), `i-${name}`)
  }
})

test('글꼴 사본은 frontend/public/fonts 원본과 같고 HTML은 인라인 글꼴 없이 사본을 쓴다', () => {
  const html = fs.readFileSync(widgetHtmlPath, 'utf8')

  for (const name of ['DungGeunMo.subset.woff2', 'Galmuri11-Bold.subset.woff2']) {
    const copy = fs.readFileSync(path.join(electronDir, 'fonts', name))
    const source = fs.readFileSync(path.join(repoRoot, 'frontend', 'public', 'fonts', name))
    assert.ok(copy.equals(source), `${name} 사본이 원본과 다릅니다`)
    assert.ok(html.includes(`url('./fonts/${name}')`), `${name}를 써야 합니다`)
  }
  assert.doesNotMatch(html, /data:font/)
})

test('위젯 HTML에 border-radius·stroke-linecap·round가 없다', () => {
  const html = fs.readFileSync(widgetHtmlPath, 'utf8')

  assert.doesNotMatch(html, /border-radius/)
  assert.doesNotMatch(html, /stroke-linecap/)
  assert.doesNotMatch(html, /\bround\b/)
})
