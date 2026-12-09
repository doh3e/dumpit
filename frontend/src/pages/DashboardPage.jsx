import { useState, useEffect, useMemo, useCallback, useId, useRef } from 'react'
import api, { getApiErrorMessage, isErrorToasted } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { notifyToast } from '../services/notifyToast'
import { getUserSettings, subscribeUserSettings } from '../services/userSettings'
import { getPomodoroFocus, subscribePomodoroFocus } from '../services/pomodoroFocus'
import { PLANET_SPRITES, spriteFor } from '../shop/registry'
import MiniCalendar from '../components/MiniCalendar'
import AddTaskModal from '../components/AddTaskModal'
import EditTaskModal from '../components/EditTaskModal'
import DayTitle from '../components/dashboard/DayTitle'
import NowHeroCard from '../components/dashboard/NowHeroCard'
import UndoToast from '../components/dashboard/UndoToast'
import CoinPop from '../components/dashboard/CoinPop'
import OrbitLine from '../components/dashboard/OrbitLine'
import TaskListCard from '../components/dashboard/TaskListCard'
import AccountRestoredModal from '../components/AccountRestoredModal'
import PixelBurst from '../components/PixelBurst'
import RocketLaunch from '../components/RocketLaunch'
import { announce } from '../utils/announce'
import { dayTitle } from '../utils/dayTitle'
import { parseDate, isSameLocalDate, formatTime, formatDueLabel } from '../utils/dates'
import { calcCompletionCoins } from '../utils/taskRewards'

const SECTION_KEYS = ['overdue', 'today', 'tomorrow', 'next7Days', 'later', 'someday', 'recentDone']
const NEXT_SECTION_KEYS = ['tomorrow', 'next7Days', 'later']
const MAX_EFFECTS = 3

function replaceTask(list, patch) {
  if (!Array.isArray(list) || !patch?.taskId) return list
  return list.map((task) => task.taskId === patch.taskId ? { ...task, ...patch } : task)
}

function replacePlanningTask(planning, patch) {
  if (!planning || !patch?.taskId) return planning
  const sections = planning.sections
    ? {
        ...planning.sections,
        ...Object.fromEntries(SECTION_KEYS.map((key) => [key, replaceTask(planning.sections[key], patch)])),
      }
    : planning.sections
  const nowSuggestion = planning.nowSuggestion?.task?.taskId === patch.taskId
    ? { ...planning.nowSuggestion, task: { ...planning.nowSuggestion.task, ...patch } }
    : planning.nowSuggestion
  return { ...planning, tasks: replaceTask(planning.tasks, patch), sections, nowSuggestion }
}

const isOpen = (task) => task != null && task.status !== 'DONE' && task.status !== 'CANCELLED'

function findTask(planning, tasks, taskId) {
  const sections = Object.values(planning?.sections ?? {}).filter(Array.isArray)
  for (const list of [tasks, ...sections]) {
    const found = list?.find((task) => task.taskId === taskId)
    if (found) return found
  }
  return null
}

function centerOf(rect) {
  if (!rect) return null
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

// 키보드로 누른 click은 clientX/Y가 0이라 누른 칸의 가운데를 쓴다.
function originOf(event) {
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  if (rect) return centerOf(rect)
  return event?.clientX != null ? { x: event.clientX, y: event.clientY } : null
}

function nextTaskText(sections, now) {
  const upcoming = NEXT_SECTION_KEYS
    .flatMap((key) => sections?.[key] ?? [])
    .filter((task) => isOpen(task) && parseDate(task.deadline))
    .sort((a, b) => parseDate(a.deadline) - parseDate(b.deadline))
  const next = upcoming[0]
  return next ? `다음은 ${formatDueLabel(next.deadline, now)} ${next.title}` : '남은 할 일이 없어요'
}

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(new Date())
        schedule()
      }, 60_000 - (Date.now() % 60_000))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [])
  return now
}

export default function DashboardPage() {
  const { user, refreshCoins } = useAuth()
  const [tasks, setTasks] = useState([])
  const [planning, setPlanning] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [bursts, setBursts] = useState([])
  const [coinPops, setCoinPops] = useState([])
  const [undo, setUndo] = useState(null)
  const [heroFocusRequest, setHeroFocusRequest] = useState(0)
  const [syncKey, setSyncKey] = useState(0)
  const [showRocket, setShowRocket] = useState(false)
  const [settings, setSettings] = useState(getUserSettings)
  const now = useMinuteClock()
  const heroRef = useRef(null)
  const loadedRef = useRef(false)
  const effectSeq = useRef(0)
  const togglingIds = useRef(new Set())
  const stickerSeq = useRef(new Map())
  const calendarHeadingId = useId()

  useEffect(() => subscribeUserSettings(setSettings), [])

  // 성공하면 true, 실패하면 false로 끝난다(reject하지 않는다).
  // 다시 불러오기 실패는 있던 목록을 지우지 않는다 — 달력(가져오기 중복 방지 상태를 품은 인스턴스)이 다시 마운트되지 않게 한다.
  // 처음 불러오기 실패는 본문 문구가 알리고, 403·5xx는 인터셉터가 이미 알린다.
  const fetchTasks = useCallback(() => {
    return api.get('/dashboard/planning')
      .then((res) => {
        const data = res.data || {}
        setPlanning(data)
        setTasks(Array.isArray(data.tasks) ? data.tasks : [])
        loadedRef.current = true
        setSyncKey((n) => n + 1)
        return true
      })
      .catch((err) => {
        if (loadedRef.current && !isErrorToasted(err)) notifyToast('목록을 새로 불러오지 못했어요')
        return false
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { fetchTasks() }, [fetchTasks])

  // 타이머(사이드바·모바일 팝업)가 IN_PROGRESS 전환 후 쏘는 이벤트 — 뱃지·섹션 갱신
  useEffect(() => {
    const handler = () => fetchTasks()
    window.addEventListener('dumpit:tasks-updated', handler)
    return () => window.removeEventListener('dumpit:tasks-updated', handler)
  }, [fetchTasks])

  // 집중 타이머가 도는 동안 히어로가 그 태스크를 보여준다
  const [pomodoroFocus, setPomodoroFocusState] = useState(getPomodoroFocus)
  useEffect(() => subscribePomodoroFocus(setPomodoroFocusState), [])

  const applyTaskPatch = useCallback((patch) => {
    setTasks((prev) => replaceTask(prev, patch))
    setPlanning((prev) => replacePlanningTask(prev, patch))
  }, [])

  const handleTaskUpdated = useCallback((updatedTask) => {
    setEditingTask(null)
    if (updatedTask?.taskId) {
      applyTaskPatch(updatedTask)
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    }
    fetchTasks()
  }, [applyTaskPatch, fetchTasks])

  // 열린 모달의 스냅샷(editingTask)을 목록에 덮지 않는다 — 그사이 다시 불러온 제목 등이 옛 값으로 돌아간다.
  // 응답·되돌리기는 같은 태스크의 가장 최근 요청 것만 반영한다.
  const handleStickerChange = async ({ taskId, stickerCode }) => {
    const previous = editingTask?.taskId === taskId ? (editingTask.stickerCode ?? null) : null
    const seq = (stickerSeq.current.get(taskId) ?? 0) + 1
    stickerSeq.current.set(taskId, seq)
    const sync = (code) => {
      applyTaskPatch({ taskId, stickerCode: code })
      setEditingTask((prev) => (prev?.taskId === taskId ? { ...prev, stickerCode: code } : prev))
    }
    sync(stickerCode)
    try {
      const res = await api.put(`/tasks/${taskId}/sticker`, { code: stickerCode })
      if (stickerSeq.current.get(taskId) !== seq) return
      sync(res.data?.stickerCode !== undefined ? res.data.stickerCode : stickerCode)
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    } catch (err) {
      if (stickerSeq.current.get(taskId) !== seq) return
      sync(previous)
      if (!isErrorToasted(err)) notifyToast(getApiErrorMessage(err, '스티커를 변경하지 못했어요.'))
    }
  }

  const showEffects = (origin, amount, burst) => {
    if (!origin) return
    if (burst) {
      setBursts((prev) => prev.length >= MAX_EFFECTS ? prev : [...prev, { id: ++effectSeq.current, ...origin }])
    }
    if (amount) {
      setCoinPops((prev) => prev.length >= MAX_EFFECTS ? prev : [...prev, { id: ++effectSeq.current, ...origin, amount }])
    }
  }

  // 다시 불러오기까지 끝난 뒤에 resolve한다 — 히어로의 체크 연출(550ms)이 그 뒤에 시작해야 끝낸 일이 미완료로 되돌아 보이지 않는다.
  // 같은 태스크가 진행 중이면 null(연타 무시), PATCH 실패는 알리고 다시 던진다.
  const toggleStatus = async (task, origin) => {
    if (togglingIds.current.has(task.taskId)) return null
    togglingIds.current.add(task.taskId)
    try {
      const next = task.status === 'DONE' ? 'TODO' : 'DONE'
      let res
      try {
        res = await api.patch(`/tasks/${task.taskId}`, { status: next })
      } catch (err) {
        if (!isErrorToasted(err)) notifyToast(getApiErrorMessage(err, '할 일 상태를 바꾸지 못했어요.'))
        throw err
      }
      const updated = res.data?.taskId ? res.data : { taskId: task.taskId, status: next }
      applyTaskPatch(updated)
      refreshCoins?.()
      if (next === 'DONE') {
        // 서버가 확정한 실지급액(일일 점감 반영) — 프론트 재계산과 다를 수 있다
        showEffects(origin, res.data?.coinsGranted ?? calcCompletionCoins(task), true)
      } else if (task.coinsGranted > 0) {
        showEffects(origin, -task.coinsGranted, false)
      }
      await fetchTasks()
      return updated
    } finally {
      togglingIds.current.delete(task.taskId)
    }
  }

  const handleListToggle = (task, event) => {
    toggleStatus(task, originOf(event)).catch(() => {})
  }

  const handleHeroComplete = async (task, rect) => {
    const updated = await toggleStatus(task, centerOf(rect))
    if (!updated) throw new Error('이미 바꾸는 중인 할 일')
    const message = `"${task.title}" 완료`
    setUndo({
      key: ++effectSeq.current,
      message,
      task: { ...task, ...updated, status: 'DONE', coinsGranted: updated.coinsGranted ?? calcCompletionCoins(task) },
    })
    announce(message)
  }

  const heroCheckOrigin = () => centerOf(heroRef.current?.querySelector('button')?.getBoundingClientRect())

  const handleUndo = (snapshot) => {
    // 그사이 목록에서 이미 체크를 풀었으면 되돌릴 것이 없다 — PATCH·음수 코인 없이 알림만 닫는다
    const current = findTask(planning, tasks, snapshot.taskId)
    if (current && current.status !== 'DONE') {
      setHeroFocusRequest((n) => n + 1)
      return
    }
    toggleStatus(snapshot, heroCheckOrigin())
      .catch(() => {})
      .finally(() => setHeroFocusRequest((n) => n + 1))
  }

  // 되돌린 뒤 알림이 사라지면 포커스가 body로 빠진다 — 다시 그린 히어로의 체크로 돌려보낸다(사용자가 다른 곳으로 옮겼으면 두기).
  useEffect(() => {
    if (!heroFocusRequest) return
    const hero = heroRef.current
    const active = document.activeElement
    if (!hero || (active && active !== document.body && !hero.contains(active))) return
    const check = hero.querySelector('button')
    if (check && !check.disabled) check.focus()
    else hero.querySelector('[tabindex="-1"]')?.focus()
  }, [heroFocusRequest])

  const taskList = useMemo(() => (Array.isArray(tasks) ? tasks : []), [tasks])
  const sections = planning?.sections || null

  const focusTask = useMemo(() => {
    if (!pomodoroFocus) return null
    return taskList.find((t) => String(t.taskId) === String(pomodoroFocus.taskId) && isOpen(t)) || null
  }, [pomodoroFocus, taskList])

  const todayTasks = useMemo(() => taskList.filter((t) => {
    if (t.status === 'CANCELLED') return false
    const d = parseDate(t.deadline)
    return d && isSameLocalDate(d, now)
  }), [taskList, now])
  const allDoneToday = todayTasks.length > 0 && todayTasks.every((t) => t.status === 'DONE')
  const heroAllDone = allDoneToday && !focusTask

  const suggested = planning?.nowSuggestion?.task
  const heroTask = focusTask ?? (isOpen(suggested) ? suggested : null)
  const heroDeadline = parseDate(heroTask?.deadline)
  const heroDueText = heroDeadline
    ? (isSameLocalDate(heroDeadline, now) ? formatTime(heroDeadline) : formatDueLabel(heroDeadline, now))
    : null

  const orbitItems = useMemo(() => todayTasks.map((t) => ({
    id: t.taskId,
    title: t.title,
    at: parseDate(t.deadline),
    minutes: t.estimatedMinutes ?? null,
    done: t.status === 'DONE',
  })), [todayTasks])

  // 하루 전체 완료 → 로켓 발사 (거짓→참 전환마다 매번, 페이지 로드 시 이미 전체 완료 상태면 재생 안 함)
  const prevAllDone = useRef(null)
  useEffect(() => {
    if (loading) return
    if (prevAllDone.current === null) {
      prevAllDone.current = allDoneToday
      return
    }
    if (allDoneToday && !prevAllDone.current) setShowRocket(true)
    prevAllDone.current = allDoneToday
  }, [allDoneToday, loading])

  return (
    <div>
      <h1 className="sr-only">대시보드</h1>

      {loading ? (
        <p className="py-12 text-center text-sm text-sub">불러오는 중...</p>
      ) : !planning ? (
        <div className="py-12 text-center">
          <p className="text-sm text-sub">할 일을 불러오지 못했어요</p>
          <p className="mt-2 text-xs text-sub">잠시 후 새로고침 해주세요</p>
        </div>
      ) : (
        <>
          <DayTitle text={dayTitle(taskList, now)} />

          <div ref={heroRef} data-testid="dashboard-hero">
            <NowHeroCard
              state={heroAllDone ? 'done' : heroTask ? 'task' : 'empty'}
              task={heroTask}
              dueText={heroDueText}
              overdue={heroDeadline != null && heroDeadline < now}
              description={heroTask?.description}
              nextText={nextTaskText(sections, now)}
              onComplete={handleHeroComplete}
            />
          </div>

          {/* 키보드 순서상 히어로 바로 뒤 — 끝낸 직후 Tab 한 번으로 되돌리기에 닿는다. 보이는 자리는 화면 아래(fixed)다 */}
          {undo && (
            <UndoToast
              key={undo.key}
              live={false}
              message={undo.message}
              onUndo={() => handleUndo(undo.task)}
              onClose={() => setUndo(null)}
            />
          )}

          {/* 줄 끝의 행성(반폭 16px)·시각 글자·점 44px 조작 영역(반폭 22px)이 궤도선 밖으로 나온다. 자르는 경계를 main 패딩 끝까지
              넓혀(-mx + px) 보이는 것은 자르지 않고, 그 밖만 가로로 잘라 페이지 가로 스크롤을 막는다(말풍선은 위로 뜬다).
              Layout <main>의 p-4 sm:p-6과 같아야 한다 */}
          <div data-testid="dashboard-orbit" className="-mx-4 overflow-x-clip px-4 sm:-mx-6 sm:px-6">
            <OrbitLine
              startHour={settings.routineStartHour}
              endHour={settings.routineEndHour}
              now={now}
              items={orbitItems}
              planet={spriteFor(PLANET_SPRITES, user?.equipments?.PLANET)}
            />
          </div>

          <div className="mt-[34px] grid grid-cols-1 gap-[32px] lg:grid-cols-[minmax(0,1fr)_196px]">
            <div data-testid="dashboard-tasks" className="min-w-0">
              <TaskListCard
                sections={sections}
                onToggle={handleListToggle}
                onEdit={setEditingTask}
                actions={(
                  <button type="button" onClick={() => setShowAddModal(true)} className="px-btn px-hit shrink-0">
                    <span aria-hidden="true">+</span> 태스크 추가
                  </button>
                )}
              />
            </div>

            <section
              data-testid="dashboard-calendar"
              aria-labelledby={calendarHeadingId}
              className="w-full min-w-0 max-w-[360px] lg:max-w-none"
            >
              <div className="flex min-h-[40px] items-center">
                <h2 id={calendarHeadingId} className="font-galmuri text-[1.125rem] font-bold text-dark">달력</h2>
              </div>
              {/* 목록 탭 띠와 달력 머리 띠(36px)의 위 끝을 맞춘다 — TaskListCard의 mt-[6px] + TabStrip 스크롤러 h-11(2.75rem)
                  가운데 36px 띠와 같은 식이다(기본 글자 크기에서 10px). 둘 중 하나를 바꾸면 여기도 바꾼다 */}
              <div className="mt-[calc(6px_+_(2.75rem_-_36px)_/_2)]">
                <MiniCalendar tasks={taskList} syncKey={syncKey} onTaskAdded={fetchTasks} />
              </div>
            </section>
          </div>
        </>
      )}

      {showAddModal && (
        <AddTaskModal
          onClose={() => setShowAddModal(false)}
          onCreated={() => { setShowAddModal(false); fetchTasks() }}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          onClose={() => setEditingTask(null)}
          onUpdated={handleTaskUpdated}
          onStickerChange={handleStickerChange}
        />
      )}

      {bursts.map((b) => (
        <PixelBurst
          key={b.id}
          x={b.x}
          y={b.y}
          onDone={() => setBursts((prev) => prev.filter((p) => p.id !== b.id))}
        />
      ))}

      {coinPops.map((pop) => (
        <CoinPop
          key={pop.id}
          x={pop.x}
          y={pop.y}
          amount={pop.amount}
          onDone={() => setCoinPops((prev) => prev.filter((p) => p.id !== pop.id))}
        />
      ))}

      {showRocket && <RocketLaunch onDone={() => setShowRocket(false)} />}

      <AccountRestoredModal />
    </div>
  )
}
