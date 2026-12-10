import { useId, useState, useEffect, useRef, useCallback, useMemo } from 'react'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { setPomodoroFocus, clearPomodoroFocus } from '../services/pomodoroFocus'
import { nextAfterFocus, autoStartNextFocus, pomodoroModeLabel } from '../utils/pomodoroCycle'
import { announce } from '../utils/announce'
import PixelIcon from './common/PixelIcon'
import PixelMark from './common/PixelMark'

const DEFAULT_FOCUS_MIN = 25
const DEFAULT_BREAK_MIN = 5
const MIN_MIN = 1
const MAX_MIN = 120
const DEFAULT_SETS = 1 // 0 = 무한
const MAX_SETS = 12
const DEFAULT_LONG_BREAK_MIN = 15
const DEFAULT_LONG_EVERY = 4

const MODE = { FOCUS: 'FOCUS', BREAK: 'BREAK' }

function loadMinutes(key, fallback) {
  const v = localStorage.getItem(key)
  const n = v ? Number(v) : fallback
  if (!Number.isFinite(n) || n < MIN_MIN || n > MAX_MIN) return fallback
  return n
}

function loadIntSetting(key, fallback, min, max) {
  const v = localStorage.getItem(key)
  const n = v == null ? fallback : Number(v)
  if (!Number.isFinite(n) || n < min || n > max) return fallback
  return n
}

function notifyDesktopPomodoroComplete(mode, { autoContinue = false } = {}) {
  if (typeof window === 'undefined' || !window.dumpitDesktop?.notify) return

  window.dumpitDesktop.notify({
    title: mode === MODE.BREAK ? 'Dumpit! 휴식이 끝났어요' : 'Dumpit! 집중 완료',
    body: mode === MODE.BREAK
      ? (autoContinue ? '다음 집중을 시작할게요.' : '다시 집중할 준비가 됐어요.')
      : '좋아요. 잠깐 쉬어갈 시간이에요.',
  }).catch(() => {})
}

// 위젯 창에는 var() 문맥이 없고 preload가 색을 JS로 직접 파싱한다. color-mix() 같은 토큰은
// 프로브 요소의 계산 색으로 풀어 보낸다(계산 결과는 rgb() 또는 color(srgb …) 형태다).
function resolveCssColor(style, name) {
  const raw = style.getPropertyValue(name).trim()
  if (!raw) return ''
  const probe = document.createElement('span')
  probe.style.color = raw
  // 브라우저가 못 읽는 값은 대입이 무시되어 상속색(검정 등)이 계산되므로, 그걸 보내지 않고 원문을 넘긴다
  if (!probe.style.color) return raw
  probe.style.display = 'none'
  document.documentElement.appendChild(probe)
  const resolved = getComputedStyle(probe).color
  probe.remove()
  return resolved || raw
}

function openDesktopPomodoroWidget() {
  if (typeof window === 'undefined') return
  window.dumpitDesktop?.openPomodoroWidget?.()
}

function mmss(seconds) {
  const s = Math.max(0, seconds)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const POMO_FOCUS_STEP =
  '0 -2px 0 0 var(--pomo-focus), 0 2px 0 0 var(--pomo-focus), -2px 0 0 0 var(--pomo-focus), 2px 0 0 0 var(--pomo-focus)'

export default function PomodoroTimer({ tasks = [], recommendedTaskId = '' }) {
  const { refreshCoins } = useAuth()
  const focusMinId = useId()
  const breakMinId = useId()
  const setsTargetId = useId()
  const longBreakMinId = useId()
  const longBreakEveryId = useId()
  const [focusMin, setFocusMin] = useState(() => loadMinutes('dumpit_pomodoro_focus', DEFAULT_FOCUS_MIN))
  const [breakMin, setBreakMin] = useState(() => loadMinutes('dumpit_pomodoro_break', DEFAULT_BREAK_MIN))
  const [setsTarget, setSetsTarget] = useState(() => loadIntSetting('dumpit_pomodoro_sets', DEFAULT_SETS, 0, MAX_SETS))
  const [longBreakMin, setLongBreakMin] = useState(() => loadIntSetting('dumpit_pomodoro_long_break', DEFAULT_LONG_BREAK_MIN, MIN_MIN, MAX_MIN))
  const [longBreakEvery, setLongBreakEvery] = useState(() => loadIntSetting('dumpit_pomodoro_long_every', DEFAULT_LONG_EVERY, 2, MAX_SETS))
  const [currentSet, setCurrentSet] = useState(0) // 이번 런에서 완료한 집중 수
  const [setsDone, setSetsDone] = useState(null) // "N세트 완료" 상태 줄 — 다음 시작/리셋까지 유지
  const [activeBreakMin, setActiveBreakMin] = useState(breakMin) // 진행 중 휴식 길이(긴 휴식 대응)
  const [mode, setMode] = useState(MODE.FOCUS)
  const [remaining, setRemaining] = useState(focusMin * 60)
  const [running, setRunning] = useState(false)
  // 카운트다운 구간 식별자. 페이즈 전환은 setRunning(false) 직후 setRunning(true)를 같은 배치에서
  // 실행해 running의 최종값이 변하지 않고, 그러면 아래 카운트다운 effect가 재실행되지 않는다.
  // 인터벌은 남은 시간이 0이 될 때 이미 정리된 뒤라 타이머가 그대로 멈춘다(집중↔휴식 전환 시 멈춤 버그).
  // 새 구간이 시작될 때마다 이 값을 올려 effect 재실행을 보장한다.
  const [runId, setRunId] = useState(0)
  const [selectedTaskId, setSelectedTaskId] = useState('')
  const [completedCount, setCompletedCount] = useState(0)
  const [blinking, setBlinking] = useState(false)
  const [coinToast, setCoinToast] = useState(null)
  const [showSettings, setShowSettings] = useState(false)
  const playButtonRef = useRef(null)
  const settingsButtonRef = useRef(null)
  const intervalRef = useRef(null)
  const targetEndAtRef = useRef(null)
  const sessionOpenRef = useRef(false)

  const taskList = useMemo(() => (Array.isArray(tasks) ? tasks : []), [tasks])
  const activeTasks = useMemo(() => {
    const recommendedId = String(recommendedTaskId || '')
    const deadlineTime = (task) => {
      if (!task.deadline) return Number.MAX_SAFE_INTEGER
      const date = Array.isArray(task.deadline)
        ? new Date(task.deadline[0], (task.deadline[1] || 1) - 1, task.deadline[2] || 1, task.deadline[3] || 0, task.deadline[4] || 0, task.deadline[5] || 0)
        : new Date(task.deadline)
      return Number.isNaN(date.getTime()) ? Number.MAX_SAFE_INTEGER : date.getTime()
    }

    return taskList
      .filter((t) => t.status !== 'DONE' && t.status !== 'CANCELLED')
      .sort((a, b) => {
        const ar = String(a.taskId) === recommendedId ? 1 : 0
        const br = String(b.taskId) === recommendedId ? 1 : 0
        if (ar !== br) return br - ar

        const ap = a.effectivePriority ?? -1
        const bp = b.effectivePriority ?? -1
        if (ap !== bp) return bp - ap
        return deadlineTime(a) - deadlineTime(b)
      })
  }, [taskList, recommendedTaskId])
  const selectedTask = useMemo(
    () => activeTasks.find((t) => String(t.taskId) === String(selectedTaskId)),
    [activeTasks, selectedTaskId]
  )
  const desktopTasks = useMemo(() => activeTasks.map((task) => ({
    id: String(task.taskId),
    title: task.title,
  })), [activeTasks])

  useEffect(() => {
    const recommendedId = String(recommendedTaskId || '')
    const selectedStillExists = selectedTaskId
      && activeTasks.some((task) => String(task.taskId) === String(selectedTaskId))

    if (selectedStillExists) return
    if (recommendedId && activeTasks.some((task) => String(task.taskId) === recommendedId)) {
      setSelectedTaskId(recommendedId)
      return
    }
    if (selectedTaskId) {
      setSelectedTaskId('')
    }
  }, [activeTasks, recommendedTaskId, selectedTaskId])

  const playAlarm = useCallback(() => {
    try {
      const ctx = new AudioContext()
      const playBell = (freq, startTime) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0, startTime)
        gain.gain.linearRampToValueAtTime(0.14, startTime + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 1.2)
        osc.start(startTime)
        osc.stop(startTime + 1.2)
      }
      playBell(523, ctx.currentTime)
      playBell(659, ctx.currentTime + 0.55)
      playBell(784, ctx.currentTime + 1.1)
    } catch {
      /* audio not available */
    }
  }, [])

  const handleFocusComplete = useCallback(async () => {
    playAlarm()
    notifyDesktopPomodoroComplete(MODE.FOCUS)
    setCompletedCount((c) => c + 1)
    setBlinking(true)
    setTimeout(() => setBlinking(false), 1600)
    sessionOpenRef.current = false // 세션은 완료로 소비 — 다음 집중은 새로 시작 신호를 보낸다
    setRunId((n) => n + 1)
    const finishedSets = currentSet + 1
    const decision = nextAfterFocus({ completedSets: finishedSets, setsTarget, longBreakEvery })
    if (decision.type === 'DONE') {
      // 마지막 세트: 휴식 없이 종료(세트 1은 여기 안 옴 — 기존 동작 보존)
      setCurrentSet(0)
      setSetsDone(finishedSets)
      setMode(MODE.FOCUS)
      setRemaining(focusMin * 60)
      setRunning(false)
      announce(`${finishedSets}세트 모두 완료했어요`)
    } else {
      setCurrentSet(finishedSets)
      const nextBreakMin = decision.long ? longBreakMin : breakMin
      setActiveBreakMin(nextBreakMin)
      setMode(MODE.BREAK)
      setRemaining(nextBreakMin * 60)
      setRunning(true)
      announce(`집중 끝. ${nextBreakMin}분 휴식을 시작해요`)
    }
    try {
      const res = await api.post('/pomodoro/complete', { focusMinutes: focusMin })
      refreshCoins()
      setCoinToast(res.data.coins)
      setTimeout(() => setCoinToast(null), 2500)
    } catch {
    }
  }, [playAlarm, refreshCoins, breakMin, focusMin, currentSet, setsTarget, longBreakEvery, longBreakMin])

  const handleBreakComplete = useCallback(() => {
    const autoContinue = autoStartNextFocus(setsTarget)
    setRunId((n) => n + 1)
    playAlarm()
    notifyDesktopPomodoroComplete(MODE.BREAK, { autoContinue })
    setMode(MODE.FOCUS)
    setRemaining(focusMin * 60)
    setRunning(autoContinue)
    announce(autoContinue ? '휴식 끝. 다음 집중을 시작해요' : '휴식이 끝났어요')
    if (!autoContinue) setCurrentSet(0) // 세트 1: 런 종료(기존 동작)
  }, [playAlarm, focusMin, setsTarget])

  useEffect(() => {
    if (!running) {
      clearInterval(intervalRef.current)
      targetEndAtRef.current = null
      return
    }

    targetEndAtRef.current = Date.now() + remaining * 1000
    const syncRemaining = () => {
      const nextRemaining = Math.max(0, Math.ceil((targetEndAtRef.current - Date.now()) / 1000))
      setRemaining(nextRemaining)
      if (nextRemaining === 0) {
        clearInterval(intervalRef.current)
      }
    }

    syncRemaining()
    intervalRef.current = setInterval(() => {
      syncRemaining()
    }, 1000)
    return () => {
      clearInterval(intervalRef.current)
    }
    // remaining is intentionally read only when a run starts/resumes.
    // During a run, targetEndAtRef keeps the countdown tied to wall-clock time.
    // runId는 페이즈 전환처럼 running 값이 그대로인 채 새 구간이 시작될 때 재실행시키는 역할.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, runId])

  useEffect(() => {
    if (remaining === 0 && running) {
      setRunning(false)
      if (mode === MODE.FOCUS) {
        handleFocusComplete()
      } else {
        handleBreakComplete()
      }
    }
  }, [remaining, running, mode, handleFocusComplete, handleBreakComplete])

  // 집중 세션 시작을 서버에 알림 — 완료 시 경과시간 검증용. 일시정지→재개는 같은 세션이라 재호출 없음
  useEffect(() => {
    if (running && mode === MODE.FOCUS && !sessionOpenRef.current) {
      sessionOpenRef.current = true
      api.post('/pomodoro/start').catch(() => { sessionOpenRef.current = false })
      // 집중을 시작한 태스크는 '손댄 일'로 기록 — 진행 중 뱃지·추천 가산·TASK_STARTED가 여기서 발화.
      // 세션 도중 태스크를 바꿔도 전환하지 않는다(세션은 시작 태스크의 것).
      if (selectedTask && selectedTask.status === 'TODO') {
        api.patch(`/tasks/${selectedTask.taskId}`, { status: 'IN_PROGRESS' })
          .then(() => window.dispatchEvent(new CustomEvent('dumpit:tasks-updated')))
          .catch(() => {})
      }
    }
  }, [running, mode, selectedTask])

  // 집중 타이머가 도는 동안만 라이브 집중 상태 발행 — 대시보드 히어로가 구독한다
  const focusTokenRef = useRef({})
  useEffect(() => {
    const token = focusTokenRef.current
    if (running && mode === MODE.FOCUS && selectedTask) {
      setPomodoroFocus(token, { taskId: selectedTask.taskId, title: selectedTask.title })
    } else {
      clearPomodoroFocus(token)
    }
    return () => clearPomodoroFocus(token)
  }, [running, mode, selectedTask])

  const toggle = useCallback(() => {
    setSetsDone(null)
    setRunning((value) => !value)
  }, [])

  const reset = useCallback(() => {
    setRunning(false)
    setMode(MODE.FOCUS)
    setRemaining(focusMin * 60)
    setCurrentSet(0)
    setSetsDone(null)
    sessionOpenRef.current = false // 진행 중 세션 폐기 — 다음 시작이 새 세션
  }, [focusMin])

  const saveSettings = (newFocus, newBreak, newSets, newLongBreak, newLongEvery) => {
    const f = Math.max(MIN_MIN, Math.min(MAX_MIN, Number(newFocus) || DEFAULT_FOCUS_MIN))
    const b = Math.max(MIN_MIN, Math.min(MAX_MIN, Number(newBreak) || DEFAULT_BREAK_MIN))
    const rawSets = Number(newSets)
    const s = Number.isFinite(rawSets) && rawSets >= 0 && rawSets <= MAX_SETS ? rawSets : DEFAULT_SETS
    const lb = Math.max(MIN_MIN, Math.min(MAX_MIN, Number(newLongBreak) || DEFAULT_LONG_BREAK_MIN))
    const le = Math.max(2, Math.min(MAX_SETS, Number(newLongEvery) || DEFAULT_LONG_EVERY))
    setFocusMin(f)
    setBreakMin(b)
    setSetsTarget(s)
    setLongBreakMin(lb)
    setLongBreakEvery(le)
    localStorage.setItem('dumpit_pomodoro_focus', f)
    localStorage.setItem('dumpit_pomodoro_break', b)
    localStorage.setItem('dumpit_pomodoro_sets', s)
    localStorage.setItem('dumpit_pomodoro_long_break', lb)
    localStorage.setItem('dumpit_pomodoro_long_every', le)
    setRunning(false)
    setMode(MODE.FOCUS)
    setRemaining(f * 60)
    setCurrentSet(0)
    setSetsDone(null)
    setActiveBreakMin(b)
    setShowSettings(false)
    sessionOpenRef.current = false
  }

  const min = String(Math.floor(remaining / 60)).padStart(2, '0')
  const sec = String(remaining % 60).padStart(2, '0')
  const total = mode === MODE.FOCUS ? focusMin * 60 : activeBreakMin * 60
  const progress = total > 0 ? ((total - remaining) / total) * 100 : 0

  const isFocus = mode === MODE.FOCUS
  const isDesktop = typeof window !== 'undefined' && Boolean(window.dumpitDesktop)
  const elapsedSec = total - remaining
  const isIdle = !running && isFocus && remaining === total && currentSet === 0
  const modeLabel = pomodoroModeLabel({ running, mode, remaining, total, currentSet, setsTarget })

  // 유휴 중 테마/스킨 변경 감지 — applyTheme·applySkins 모두 <html> dataset을 바꾸므로 observer 하나로 커버
  // data-skin-bg: 배경 테마는 위젯 크롬 토큰(--bg 등)을 바꾸므로 함께 감시
  // data-contrast: 스킨 미장착 뽀모도로 색은 고대비에서 바뀌므로(옅은 바탕 = 채움) 함께 감시
  const [skinTick, setSkinTick] = useState(0)
  // 프로브 해석은 getComputedStyle을 부르므로 매초가 아니라 테마·스킨이 바뀔 때(skinTick)만 다시 한다
  const resolvedColorsRef = useRef(null)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.dumpitDesktop) return undefined
    const observer = new MutationObserver(() => setSkinTick((t) => t + 1))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-skin-pomodoro', 'data-skin-bg', 'data-contrast'],
    })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.dumpitDesktop?.updatePomodoroState) return

    const style = getComputedStyle(document.documentElement)
    if (resolvedColorsRef.current?.tick !== skinTick) {
      resolvedColorsRef.current = {
        tick: skinTick,
        onFocus: resolveCssColor(style, '--on-pomo-focus'),
        accentText: resolveCssColor(style, '--accent-text'),
        pxLine: resolveCssColor(style, '--px-line'),
      }
    }
    const resolved = resolvedColorsRef.current
    window.dumpitDesktop.updatePomodoroState({
      active: true,
      mode,
      time: `${min}:${sec}`,
      running,
      progress,
      taskTitle: selectedTask?.title || '',
      selectedTaskId: String(selectedTaskId || ''),
      tasks: desktopTasks,
      modeLabel,
      elapsed: mmss(elapsedSec),
      total: mmss(total),
      idle: isIdle,
      completedCount: Number.isFinite(Number(completedCount)) ? Math.max(0, Math.floor(Number(completedCount))) : 0,
      colors: {
        focus: style.getPropertyValue('--pomo-focus').trim(),
        break: style.getPropertyValue('--pomo-break').trim(),
        breakOn: style.getPropertyValue('--on-pomo-break').trim(),
        breakLine: style.getPropertyValue('--pomo-break-line').trim(),
        ring: style.getPropertyValue('--pomo-ring').trim(),
        soft: style.getPropertyValue('--pomo-soft').trim(),
        // 위젯 크롬용 전역 토큰 — 다크모드·배경 테마가 위젯에도 반영되게 전체 전달
        bg: style.getPropertyValue('--bg').trim(),
        card: style.getPropertyValue('--card').trim(),
        fg: style.getPropertyValue('--fg').trim(),
        sub: style.getPropertyValue('--sub').trim(),
        line: style.getPropertyValue('--line').trim(),
        edge: style.getPropertyValue('--edge').trim(),
        chip: style.getPropertyValue('--chip').trim(),
        shadowSm: style.getPropertyValue('--shadow-sm').trim(),
        onAccent: style.getPropertyValue('--on-accent').trim(),
        onFocus: resolved.onFocus,
        accentText: resolved.accentText,
        pxLine: resolved.pxLine,
      },
    })
  }, [mode, min, sec, running, progress, selectedTask, selectedTaskId, desktopTasks, skinTick, modeLabel, elapsedSec, total, isIdle, completedCount])

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        window.dumpitDesktop?.updatePomodoroState?.({ active: false })
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.dumpitDesktop?.onPomodoroCommand) return undefined

    return window.dumpitDesktop.onPomodoroCommand((command) => {
      if (command === 'toggle') {
        toggle()
      }
      if (command === 'reset') {
        reset()
      }
      if (command === 'openSettings') {
        setShowSettings(true)
        requestAnimationFrame(() => settingsButtonRef.current?.focus())
      }
      if (command?.type === 'selectTask') {
        setSelectedTaskId(command.taskId ? String(command.taskId) : '')
      }
    })
  }, [toggle, reset])

  const fillPct = `${Math.min(100, Math.max(0, progress))}%`
  const lineColor = isFocus ? 'var(--pomo-focus)' : 'var(--pomo-break-line)'
  const hasTasks = activeTasks.length > 0
  const emptyTaskLabel = hasTasks ? '선택 안 함' : '할 일이 없어요'
  const showCoin = coinToast > 0
  const settingInputClass = 'w-16 text-xs font-bold border border-line px-2 py-1 bg-card'

  return (
    <div className="flex flex-col gap-[8px] w-full">
      {/* 큰 글자(125%)에서는 오른쪽 묶음이 다음 줄로 내려가고, 라벨은 글자 단위로 쪼개지지 않는다 */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="whitespace-nowrap font-galmuri text-[.8125rem] font-bold text-dark">뽀모도로</span>
        <span className="ml-auto flex items-center gap-1">
          <span className="whitespace-nowrap font-dungeon text-[.6875rem] text-primary">{modeLabel}</span>
          {isDesktop && (
            <button
              type="button"
              onClick={openDesktopPomodoroWidget}
              className="px-hit flex items-center justify-center text-dark"
              aria-label="뽀모도로 위젯 열기"
              title="뽀모도로 위젯 열기"
            >
              <PixelIcon name="expand" size={24} />
            </button>
          )}
        </span>
      </div>

      <div className={`relative m-[2px] flex items-center justify-between gap-1 py-[6px] pr-[4px] pl-[8px] bg-card px-frame [--px-c:var(--line)] has-[:focus-visible]:[outline:var(--focus-w)_solid_var(--accent-text)] has-[:focus-visible]:[outline-offset:2px] ${hasTasks ? 'hover:[--px-c:var(--px-line)]' : ''}`}>
        <span aria-hidden="true" className="flex min-w-0 flex-col gap-px">
          <span className="text-[.65625rem] text-sub">집중할 일</span>
          <span className={`font-galmuri text-[.8125rem] font-bold leading-[1.35] px-clamp2 ${selectedTask ? 'text-dark' : 'text-sub'}`}>
            {selectedTask?.title ?? emptyTaskLabel}
          </span>
        </span>
        <PixelMark name="chevron" size={24} className={`flex-none text-sub ${hasTasks ? '' : 'opacity-40'}`} />
        {/* 보이는 칸은 그림이고 조작은 투명한 네이티브 select가 받는다(키보드·스크린리더·모바일 피커) */}
        <select
          aria-label="집중할 일"
          value={selectedTaskId}
          onChange={(e) => setSelectedTaskId(e.target.value)}
          disabled={!hasTasks}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 text-base disabled:cursor-default"
        >
          <option value="">{emptyTaskLabel}</option>
          {activeTasks.map((t) => (
            <option key={t.taskId} value={t.taskId}>
              {t.title}
            </option>
          ))}
        </select>
      </div>

      <div
        role="timer"
        aria-live="off"
        aria-label={`${isFocus ? '집중' : '휴식'} 남은 시간 ${Math.floor(remaining / 60)}분 ${remaining % 60}초`}
        className="flex flex-col gap-1"
      >
        <span className="relative block h-[4px] bg-line">
          <span data-testid="pomodoro-fill" className="absolute inset-y-0 left-0" style={{ width: fillPct, background: lineColor }} />
          <span
            data-testid="pomodoro-knob"
            className="absolute top-[-4px] -ml-[4px] w-[8px] h-[12px]"
            style={{ left: fillPct, background: lineColor }}
          />
        </span>
        <span className={`flex justify-between font-dungeon text-[.6875rem] text-sub ${blinking ? 'px-blink' : ''}`}>
          <span data-testid="pomodoro-elapsed">{mmss(elapsedSec)}</span>
          <span>{mmss(total)}</span>
        </span>
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            reset()
            // 그만하면 이 버튼이 disabled가 되어 포커스가 body로 빠진다
            playButtonRef.current?.focus()
          }}
          disabled={isIdle}
          className="px-hit flex w-[36px] h-[36px] items-center justify-center text-dark disabled:opacity-40"
          aria-label="그만하기"
          title="그만하기"
        >
          <PixelIcon name="stop" size={24} />
        </button>
        <button
          ref={playButtonRef}
          type="button"
          onClick={toggle}
          className="px-hit m-[2px] flex w-[48px] h-[48px] items-center justify-center"
          style={{ background: 'var(--pomo-focus)', color: 'var(--on-pomo-focus)', boxShadow: POMO_FOCUS_STEP }}
          aria-label={running ? '일시정지' : '시작'}
          title={running ? '일시정지' : '시작'}
        >
          <PixelIcon name={running ? 'pause' : 'play'} size={24} />
        </button>
        <button
          ref={settingsButtonRef}
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="px-hit flex w-[36px] h-[36px] items-center justify-center text-dark"
          aria-expanded={showSettings}
          aria-label="뽀모도로 설정"
          title="뽀모도로 설정"
        >
          <PixelIcon name="setting" size={24} />
        </button>
      </div>

      {showSettings && (
        <div className="m-[2px] px-frame bg-card p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={focusMinId} className="text-[0.625rem] font-bold text-sub">집중 (분)</label>
            <input
              id={focusMinId}
              type="number"
              min={MIN_MIN}
              max={MAX_MIN}
              value={focusMin}
              onChange={(e) => setFocusMin(Number(e.target.value))}
              className={settingInputClass}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={breakMinId} className="text-[0.625rem] font-bold text-sub">휴식 (분)</label>
            <input
              id={breakMinId}
              type="number"
              min={MIN_MIN}
              max={MAX_MIN}
              value={breakMin}
              onChange={(e) => setBreakMin(Number(e.target.value))}
              className={settingInputClass}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={setsTargetId} className="text-[0.625rem] font-bold text-sub">반복 세트</label>
            <select
              id={setsTargetId}
              value={setsTarget}
              onChange={(e) => setSetsTarget(Number(e.target.value))}
              className="w-16 text-xs font-bold border border-line px-1 py-1 bg-card"
            >
              {Array.from({ length: MAX_SETS }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
              <option value={0}>∞</option>
            </select>
          </div>
          {/* 긴 휴식은 세트 반복이 있을 때만 의미 있음 — 세트 1이면 숨김 */}
          {setsTarget !== 1 && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={longBreakMinId} className="text-[0.625rem] font-bold text-sub">긴 휴식 (분)</label>
                <input
                  id={longBreakMinId}
                  type="number"
                  min={MIN_MIN}
                  max={MAX_MIN}
                  value={longBreakMin}
                  onChange={(e) => setLongBreakMin(Number(e.target.value))}
                  className={settingInputClass}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={longBreakEveryId} className="text-[0.625rem] font-bold text-sub">긴 휴식 주기 (세트)</label>
                <input
                  id={longBreakEveryId}
                  type="number"
                  min={2}
                  max={MAX_SETS}
                  value={longBreakEvery}
                  onChange={(e) => setLongBreakEvery(Number(e.target.value))}
                  className={settingInputClass}
                />
              </div>
            </>
          )}
          <div className="flex">
            <button
              type="button"
              onClick={() => {
                saveSettings(focusMin, breakMin, setsTarget, longBreakMin, longBreakEvery)
                // 적용하면 패널이 닫혀 이 버튼이 사라진다
                settingsButtonRef.current?.focus()
              }}
              className="px-btn flex-1"
            >
              적용
            </button>
          </div>
        </div>
      )}

      {(setsDone != null || showCoin || completedCount > 0) && (
        <div className="flex flex-col gap-[2px] font-dungeon text-[.6875rem]">
          {setsDone != null && <p className="text-primary">{setsDone}세트 완료</p>}
          {showCoin && <p className="text-primary">+{coinToast} C 획득</p>}
          {completedCount > 0 && <p className="text-sub">오늘 집중 {completedCount}번</p>}
        </div>
      )}
    </div>
  )
}
