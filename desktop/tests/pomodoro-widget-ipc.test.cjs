const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const test = require('node:test')

const mainPath = path.join(__dirname, '..', 'electron', 'main.cjs')

// main.cjs는 electron 없이 못 올라오므로 모듈을 가짜 electron으로 컴파일하고, 모듈 안쪽 이름 둘만 꺼내 쓴다.
function loadMain() {
  const handlers = new Map()
  const ipcMain = {
    handle: (channel, handler) => handlers.set(channel, handler),
    on: (channel, handler) => handlers.set(channel, handler),
  }
  const app = {
    setName() {},
    setPath() {},
    getPath: () => '',
    isPackaged: true,
    requestSingleInstanceLock: () => true,
    quit() {},
    whenReady: () => ({ then() {} }),
    on() {},
  }
  const calls = { shown: 0, closed: 0, sentToMain: [] }
  const electron = { app, ipcMain, BrowserWindow: class {}, protocol: { registerSchemesAsPrivileged() {} }, screen: {}, session: {}, shell: {} }
  const fakeModules = { electron, 'electron-updater': { autoUpdater: { on() {} } } }
  const originalLoad = Module._load
  Module._load = function load(request, ...rest) {
    return Object.hasOwn(fakeModules, request) ? fakeModules[request] : originalLoad.call(this, request, ...rest)
  }
  try {
    const source = `${fs.readFileSync(mainPath, 'utf8')}
module.exports.__test = {
  register: registerNotificationBridge,
  setWidget(value) { pomodoroWidgetWindow = value },
  setMain(value) { mainWindow = value },
}`
    const mod = new Module(mainPath, null)
    mod.filename = mainPath
    mod.paths = Module._nodeModulePaths(path.dirname(mainPath))
    mod._compile(source, mainPath)
    return { handlers, calls, hooks: mod.exports.__test }
  } finally {
    Module._load = originalLoad
  }
}

test('위젯 전용 IPC는 위젯 창이 보낸 것만 처리한다', () => {
  const { handlers, calls, hooks } = loadMain()
  hooks.register()

  const widgetContents = { send: (...args) => calls.sentToMain.push(['widget', ...args]) }
  const widget = {
    webContents: widgetContents,
    isDestroyed: () => false,
    close: () => { calls.closed += 1 },
    show() {},
    focus() {},
  }
  hooks.setWidget(widget)
  hooks.setMain({ isDestroyed: () => false, webContents: { send: (...args) => calls.sentToMain.push(['main', ...args]) }, isVisible: () => true, show() {}, focus() {} })

  const stranger = { sender: {} }
  const fromWidget = { sender: widgetContents }

  handlers.get('dumpit:pomodoro-widget-close')(stranger)
  assert.equal(calls.closed, 0)
  handlers.get('dumpit:pomodoro-widget-close')(fromWidget)
  assert.equal(calls.closed, 1)

  handlers.get('dumpit:pomodoro-widget-ready')(stranger)
  assert.equal(calls.sentToMain.filter(([target]) => target === 'widget').length, 0)
  handlers.get('dumpit:pomodoro-widget-ready')(fromWidget)
  assert.equal(calls.sentToMain.filter(([target]) => target === 'widget').length, 1)

  handlers.get('dumpit:pomodoro-widget-command')(stranger, 'toggle')
  assert.equal(calls.sentToMain.filter(([target]) => target === 'main').length, 0)
  handlers.get('dumpit:pomodoro-widget-command')(fromWidget, 'toggle')
  assert.deepEqual(calls.sentToMain.filter(([target]) => target === 'main'), [['main', 'dumpit:pomodoro-command', 'toggle']])
})

test('위젯 창이 없으면 위젯 전용 IPC를 모두 무시한다', () => {
  const { handlers, calls, hooks } = loadMain()
  hooks.register()
  hooks.setWidget(null)
  for (const channel of ['close', 'open-main', 'ready', 'command']) {
    assert.doesNotThrow(() => handlers.get(`dumpit:pomodoro-widget-${channel}`)({ sender: undefined }, 'toggle'))
  }
  assert.deepEqual(calls.sentToMain, [])
})
