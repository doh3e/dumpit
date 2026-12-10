const { contextBridge, ipcRenderer } = require('electron')
const { sanitizePomodoroState } = require('./pomodoro-state.cjs')

const CHANNEL = {
  close: 'dumpit:pomodoro-widget-close',
  command: 'dumpit:pomodoro-widget-command',
  openMain: 'dumpit:pomodoro-widget-open-main',
  ready: 'dumpit:pomodoro-widget-ready',
  state: 'dumpit:pomodoro-widget-state',
}

let lastTasksKey = ''

const FALLBACK_COLORS = {
  focus: '#D13F30',
  break: '#F8DFD6',
  breakOn: '#B53528',
  bg: '#F7EFDF',
  card: '#FFFDF6',
  fg: '#33271E',
  edge: '#3A2C21',
  onAccent: '#FFFBF0',
}

const DIRECT_COLOR_VARS = {
  focus: '--pomo-focus',
  break: '--pomo-break',
  card: '--card',
  fg: '--fg',
  sub: '--sub',
  line: '--line',
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value))
}

function parseRgbChannel(value) {
  const percentage = value.endsWith('%')
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return null
  return clamp(percentage ? number * 2.55 : number, 0, 255)
}

function parseUnitChannel(value) {
  const percentage = value.endsWith('%')
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return null
  return clamp(percentage ? number * 2.55 : number * 255, 0, 255)
}

function splitSpaceChannels(body) {
  const [channelPart, alphaPart] = body.split('/').map((part) => part.trim())
  const channels = channelPart.split(/\s+/)
  return channels.length === 3 ? { channels, alphaValue: alphaPart } : null
}

function toColor(channels, parseChannel, alphaValue) {
  const [red, green, blue] = channels.map(parseChannel)
  const alpha = parseAlpha(alphaValue)
  if ([red, green, blue, alpha].some((channel) => channel == null)) return null
  return { red, green, blue, alpha }
}

function parseAlpha(value) {
  if (value == null) return 1
  const percentage = value.endsWith('%')
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return null
  return clamp(percentage ? number / 100 : number, 0, 1)
}

function parseCssColor(value) {
  if (typeof value !== 'string') return null
  const normalized = value.trim()
  const hex = normalized.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i)
  if (hex) {
    const expanded = hex[1].length <= 4
      ? [...hex[1]].map((digit) => digit + digit).join('')
      : hex[1]
    return {
      red: Number.parseInt(expanded.slice(0, 2), 16),
      green: Number.parseInt(expanded.slice(2, 4), 16),
      blue: Number.parseInt(expanded.slice(4, 6), 16),
      alpha: expanded.length === 8 ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1,
    }
  }

  // Chromium은 color-mix() 계산값을 color(srgb r g b)로 내놓는다(채널 0~1) — 웹 프로브 결과가 이 모양으로 온다
  const srgb = normalized.match(/^color\(\s*srgb\s+(.*)\)$/i)
  if (srgb) {
    const parts = splitSpaceChannels(srgb[1].trim())
    return parts && toColor(parts.channels, parseUnitChannel, parts.alphaValue)
  }

  const rgb = normalized.match(/^rgba?\((.*)\)$/i)
  if (!rgb) return null

  const body = rgb[1].trim()
  if (body.includes(',')) {
    const parts = body.split(',').map((part) => part.trim())
    if (parts.length < 3 || parts.length > 4) return null
    return toColor(parts.slice(0, 3), parseRgbChannel, parts[3])
  }
  const parts = splitSpaceChannels(body)
  return parts && toColor(parts.channels, parseRgbChannel, parts.alphaValue)
}

function composite(foreground, background) {
  return {
    red: foreground.red * foreground.alpha + background.red * (1 - foreground.alpha),
    green: foreground.green * foreground.alpha + background.green * (1 - foreground.alpha),
    blue: foreground.blue * foreground.alpha + background.blue * (1 - foreground.alpha),
    alpha: 1,
  }
}

function relativeLuminance(color) {
  const channels = [color.red, color.green, color.blue]
    .map((channel) => channel / 255)
    .map((channel) => channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4)
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function contrastRatio(foregroundValue, backgroundValue, backdropValue = '#FFFFFF') {
  const foreground = parseCssColor(foregroundValue)
  const background = parseCssColor(backgroundValue)
  const backdrop = parseCssColor(backdropValue)
  if (!foreground || !background || !backdrop) return 0

  const opaqueBackdrop = composite(backdrop, { red: 255, green: 255, blue: 255, alpha: 1 })
  const opaqueBackground = composite(background, opaqueBackdrop)
  const opaqueForeground = composite(foreground, opaqueBackground)
  const foregroundLuminance = relativeLuminance(opaqueForeground)
  const backgroundLuminance = relativeLuminance(opaqueBackground)
  return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05)
    / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
}

function chooseAccessibleColor(background, backdrop, preferredColors, minimumRatio) {
  for (const color of preferredColors) {
    if (contrastRatio(color, background, backdrop) >= minimumRatio) return color
  }

  const darkRatio = contrastRatio('#000000', background, backdrop)
  const lightRatio = contrastRatio('#FFFFFF', background, backdrop)
  return darkRatio >= lightRatio ? '#000000' : '#FFFFFF'
}

// 웹이 color-mix() 토큰까지 계산값(rgb·color(srgb))으로 풀어 보낸다. 그래도 풀리지 않은 문자열이 오면 이 창에서 계산하고,
// 계산하지 못하면 null을 돌려 호출부가 보이는 대체색을 고르게 한다(CSS 변수에 넣으면 테두리가 통째로 사라진다)
function resolveColor(value) {
  if (typeof value !== 'string') return null
  const color = value.trim()
  if (!color) return null
  if (parseCssColor(color)) return color
  return computedColor(color)
}

function computedColor(value) {
  // var()는 이 창에 없는 웹 토큰을 가리킬 수 있어 계산하지 않는다
  if (/var\(/i.test(value) || typeof window.getComputedStyle !== 'function') return null
  const probe = document.createElement('span')
  probe.style.color = value
  if (!probe.style.color) return null
  document.body.appendChild(probe)
  const color = window.getComputedStyle(probe).color
  probe.remove()
  return parseCssColor(color) ? color : null
}

function applyColors(colors) {
  const root = document.documentElement
  for (const [key, cssVar] of Object.entries(DIRECT_COLOR_VARS)) {
    const color = resolveColor(colors[key])
    if (color) root.style.setProperty(cssVar, color)
  }

  const colorOrFallback = (key) => resolveColor(colors[key]) ?? FALLBACK_COLORS[key]
  const bg = colorOrFallback('bg')
  const card = colorOrFallback('card')
  const fg = colorOrFallback('fg')
  const edge = colorOrFallback('edge')
  const onAccent = colorOrFallback('onAccent')
  const focus = colorOrFallback('focus')
  const breakColor = colorOrFallback('break')
  // 옛 웹은 onFocus·breakOn을 보내지 않고 휴식색도 진한 채움이다 — 그때는 받은 채움 위에서 대비가 나는 글자를 고른다
  const onFocus = resolveColor(colors.onFocus)
    ?? chooseAccessibleColor(focus, bg, [onAccent, fg], 4.5)
  const onBreak = resolveColor(colors.breakOn)
    ?? chooseAccessibleColor(breakColor, bg, [FALLBACK_COLORS.breakOn, onAccent, fg], 4.5)
  // 고대비에서는 휴식 글자가 채움 위 크림이 되어 카드 위 진행선으로 못 쓴다 — 웹이 breakLine을 따로 보낸다
  const breakLine = resolveColor(colors.breakLine) ?? onBreak
  // 다크 edge는 그림자용 거의 검정이라 카드 위 테두리로 보이지 않는다 — 3:1이 안 되면 글자색으로 두른다
  const pxLine = resolveColor(colors.pxLine) ?? chooseAccessibleColor(card, '#FFFFFF', [edge, fg], 3)

  root.style.setProperty('--on-pomo-focus', onFocus)
  root.style.setProperty('--on-pomo-break', onBreak)
  root.style.setProperty('--pomo-break-line', breakLine)
  root.style.setProperty('--accent-text', resolveColor(colors.accentText) ?? fg)
  root.style.setProperty('--px-line', pxLine)
}

// frontend/src/utils/crispPx.js(웹)·PixelGlyph.tsx crispDp(앱)와 같은 식이어야 한다.
// 칸 경계를 물리 픽셀에 맞춰야 OS 배율 125%·150%에서도 도트가 번지지 않는다.
function crispPx(base, grid, dpr) {
  return grid * Math.max(1, Math.round((base * dpr) / grid)) / dpr
}

function sizeIcons() {
  const dpr = window.devicePixelRatio || 1
  for (const svg of document.querySelectorAll('svg[data-grid][data-base]')) {
    const px = crispPx(Number(svg.getAttribute('data-base')), Number(svg.getAttribute('data-grid')), dpr)
    svg.setAttribute('width', px)
    svg.setAttribute('height', px)
  }
}

// (resolution: Ndppx)는 그 값에서 벗어날 때 한 번만 change가 오므로(모니터 이동·OS 배율 변경은 resize가 안 올 수 있다) 바뀔 때마다 새 값으로 다시 건다.
let resolutionQuery = null
function watchResolution() {
  resolutionQuery?.removeEventListener('change', onResolutionChange)
  resolutionQuery = null
  if (typeof window.matchMedia !== 'function') return
  resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
  resolutionQuery.addEventListener('change', onResolutionChange)
}

function onResolutionChange() {
  sizeIcons()
  watchResolution()
}

function remainingLabel(mode, time) {
  const phase = mode === 'BREAK' ? '휴식' : '집중'
  const match = /^(\d+):(\d{2})$/.exec(time)
  return match
    ? `${phase} 남은 시간 ${Number(match[1])}분 ${Number(match[2])}초`
    : `${phase} 남은 시간 ${time}`
}

function renderTasks(state) {
  const select = document.getElementById('task')
  const hasTasks = state.tasks.length > 0
  const emptyLabel = hasTasks ? '선택 안 함' : '할 일이 없어요'
  const tasksKey = JSON.stringify(state.tasks.map((task) => [task.id, task.title]))

  if (tasksKey !== lastTasksKey) {
    lastTasksKey = tasksKey
    const placeholder = document.createElement('option')
    placeholder.value = ''
    placeholder.textContent = emptyLabel
    const options = state.tasks.map((task) => {
      const option = document.createElement('option')
      option.value = task.id
      option.textContent = task.title || '제목 없음'
      return option
    })
    select.replaceChildren(placeholder, ...options)
  }

  const selected = state.tasks.find((task) => task.id === state.selectedTaskId)
  const title = selected ? selected.title || '제목 없음' : null
  select.value = selected ? selected.id : ''
  select.disabled = !state.active || !hasTasks
  document.getElementById('taskValue').textContent = title ?? emptyLabel
  document.getElementById('pick').classList.toggle('empty', !title)
}

function renderState(payload) {
  const state = sanitizePomodoroState(payload)
  if (state.colors) applyColors(state.colors)

  const { active } = state
  const byId = (id) => document.getElementById(id)
  const percent = `${active ? state.progress : 0}%`
  const playLabel = state.running ? '일시정지' : '시작'

  document.body.classList.toggle('break', active && state.mode === 'BREAK')
  document.body.classList.toggle('paused', active && !state.running && state.progress > 0)
  document.body.classList.toggle('idle', active && state.idle)
  document.body.classList.toggle('inactive', !active)

  byId('mode').textContent = active ? state.modeLabel : ''
  byId('time').textContent = active ? state.time : '--:--'
  byId('time').setAttribute('aria-label', active ? remainingLabel(state.mode, state.time) : '타이머 대기 중')
  byId('fill').style.width = percent
  byId('knob').style.left = percent
  byId('elapsed').textContent = active ? state.elapsed : '--:--'
  byId('total').textContent = active ? state.total : '--:--'

  byId('play').setAttribute('aria-label', playLabel)
  byId('play').setAttribute('title', playLabel)
  byId('play').querySelector('use')?.setAttribute('href', state.running ? '#i-pause' : '#i-play')
  byId('stop').disabled = !active || state.idle
  byId('play').disabled = !active
  byId('settings').disabled = !active
  byId('foot').textContent = state.completedCount > 0 ? `오늘 집중 ${state.completedCount}번` : ''

  renderTasks(state)
  sizeIcons()
}

contextBridge.exposeInMainWorld('dumpitPomodoroWidget', {
  close: () => ipcRenderer.send(CHANNEL.close),
  command: (command) => ipcRenderer.send(CHANNEL.command, command),
  openMain: () => ipcRenderer.send(CHANNEL.openMain),
  ready: () => ipcRenderer.send(CHANNEL.ready),
  onState: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on(CHANNEL.state, listener)
    return () => ipcRenderer.removeListener(CHANNEL.state, listener)
  },
})

window.addEventListener('DOMContentLoaded', () => {
  const sendCommand = (command) => ipcRenderer.send(CHANNEL.command, command)
  const onClick = (id, handler) => document.getElementById(id)?.addEventListener('click', handler)

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') ipcRenderer.send(CHANNEL.close)
  })
  onClick('close', () => ipcRenderer.send(CHANNEL.close))
  onClick('open', () => ipcRenderer.send(CHANNEL.openMain))
  onClick('play', () => sendCommand('toggle'))
  onClick('stop', () => {
    sendCommand('reset')
    // 그만하면 이 버튼이 비활성이 되어 포커스가 body로 빠진다
    document.getElementById('play')?.focus?.()
  })
  onClick('settings', () => sendCommand('openSettings'))
  document.getElementById('task')?.addEventListener('change', (event) => {
    sendCommand({ type: 'selectTask', taskId: event.target.value })
  })
  window.addEventListener('resize', sizeIcons)

  sizeIcons()
  watchResolution()
  ipcRenderer.on(CHANNEL.state, (_event, payload) => renderState(payload))
  ipcRenderer.send(CHANNEL.ready)
})
