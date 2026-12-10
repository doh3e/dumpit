const MODE_LABEL_MAX = 16

// 위젯이 보낸 명령 중 메인 창의 화면을 열어야 하는 것 — 메인 창을 앞으로 가져온 뒤 웹에 전달한다
const FOCUS_MAIN_COMMANDS = new Set(['openSettings'])

function textOr(value, fallback) {
  return typeof value === 'string' ? value : fallback
}

function sanitizeTasks(tasks) {
  if (!Array.isArray(tasks)) return []
  return tasks
    .filter((task) => task && typeof task === 'object' && task.id != null)
    .map((task) => ({ id: String(task.id), title: textOr(task.title, '') }))
}

function sanitizeCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

// 웹 렌더러가 보낸 상태를 위젯 창으로 넘기기 전에 형을 맞춘다 — 메인 프로세스와 위젯 preload가 같이 쓴다
function sanitizePomodoroState(payload = {}) {
  const source = payload && typeof payload === 'object' ? payload : {}
  return {
    active: source.active !== false,
    mode: source.mode === 'BREAK' ? 'BREAK' : 'FOCUS',
    time: textOr(source.time, '--:--'),
    running: Boolean(source.running),
    progress: Number.isFinite(source.progress) ? Math.min(100, Math.max(0, source.progress)) : 0,
    taskTitle: textOr(source.taskTitle, null),
    selectedTaskId: textOr(source.selectedTaskId, ''),
    tasks: sanitizeTasks(source.tasks),
    modeLabel: textOr(source.modeLabel, '').slice(0, MODE_LABEL_MAX),
    elapsed: textOr(source.elapsed, '--:--'),
    total: textOr(source.total, '--:--'),
    idle: source.idle === true,
    completedCount: sanitizeCount(source.completedCount),
    // 웹이 계산한 테마 토큰 — 위젯 preload가 CSS 변수로 반영한다(여기서 떨구면 스킨 동기화 전체가 죽는다)
    colors: source.colors && typeof source.colors === 'object' ? source.colors : null,
  }
}

module.exports = {
  FOCUS_MAIN_COMMANDS,
  sanitizePomodoroState,
}
