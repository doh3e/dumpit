import { useState, useEffect, useMemo, useCallback, useId, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { getApiErrorMessage, isErrorToasted } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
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
import { toOrbitItem } from '../components/dashboard/orbitItems'
import TaskListCard from '../components/dashboard/TaskListCard'
import { heroFallbackTask, nextTaskText } from '../components/dashboard/taskTabs'
import { centerOf, originOf, returnFocusToHero } from '../components/dashboard/completionEffects'
import AccountRestoredModal from '../components/AccountRestoredModal'
import DashboardTour from '../components/tour/DashboardTour'
import { hasTourBeenSeen, markTourSeen, setTourPending, setTourState } from '../components/tour/tourState'
import { DEMO_TASKS } from '../components/landing/sandboxData'
import { demoSections, toDemoTask } from '../components/landing/sandboxAdapter'
import PixelBurst from '../components/PixelBurst'
import RocketLaunch from '../components/RocketLaunch'
import { announce } from '../utils/announce'
import { dayTitle } from '../utils/dayTitle'
import { parseDate, isSameLocalDate, formatTime, formatDueLabel } from '../utils/dates'
import { calcCompletionCoins } from '../utils/taskRewards'

const SECTION_KEYS = ['overdue', 'today', 'tomorrow', 'next7Days', 'later', 'someday', 'recentDone']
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
  const [searchParams, setSearchParams] = useSearchParams()
  const [tasks, setTasks] = useState([])
  const [planning, setPlanning] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [tourOpen, setTourOpen] = useState(false)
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
  const autoTourCheckedRef = useRef(false)
  const effectSeq = useRef(0)
  const togglingIds = useRef(new Set())
  const stickerSeq = useRef(new Map())
  const calendarHeadingId = useId()
  const [guard] = useState(createMutationGuard)
  const modalOpenRef = useRef(false)
  useEffect(() => { modalOpenRef.current = showAddModal || editingTask != null || tourOpen }, [showAddModal, editingTask, tourOpen])

  const tourRequested = searchParams.get('tour') === '1'

  useEffect(() => {
    if (loading && (tourRequested || !hasTourBeenSeen())) {
      setTourPending(true)
    }
  }, [loading, tourRequested])

  useEffect(() => () => setTourState(false, false), [])

  useEffect(() => {
    if (loading) return
    if (!planning) {
      setTourState(false, false)
      return
    }
    if (tourRequested) {
      autoTourCheckedRef.current = true
      setTourOpen(true)
      setTourState(true, false)
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('tour')
        return next
      }, { replace: true })
      return
    }
    if (!autoTourCheckedRef.current) {
      autoTourCheckedRef.current = true
      if (!hasTourBeenSeen()) {
        setTourOpen(true)
        setTourState(true, false)
        return
      }
    }
    setTourPending(false)
  }, [loading, planning, tourRequested, setSearchParams])

  const handleCloseTour = useCallback(() => {
    markTourSeen()
    setTourOpen(false)
    setTourState(false, false)
  }, [])

  useEffect(() => subscribeUserSettings(setSettings), [])

  // 성공하면 true, 실패하면 false로 끝난다(reject하지 않는다).
  // 다시 불러오기 실패는 있던 목록을 지우지 않는다 — 달력(가져오기 중복 방지 상태를 품은 인스턴스)이 다시 마운트되지 않게 한다.
  // 처음 불러오기 실패는 본문 문구가 알리고, 403·5xx는 인터셉터가 이미 알린다.
  const applyPlanning = useCallback((res) => {
    const data = res.data || {}
    setPlanning(data)
    setTasks(Array.isArray(data.tasks) ? data.tasks : [])
    loadedRef.current = true
    setSyncKey((n) => n + 1)
  }, [])

  const fetchTasks = useCallback(() => {
    return api.get('/dashboard/planning')
      .then((res) => {
        applyPlanning(res)
        return true
      })
      .catch((err) => {
        if (loadedRef.current && !isErrorToasted(err)) notifyToast('목록을 새로 불러오지 못했어요')
        return false
      })
      .finally(() => setLoading(false))
  }, [applyPlanning])

  useEffect(() => { fetchTasks() }, [fetchTasks])

  // 창 복귀·주기 갱신. 조용히 실패하고(알림 없음, 목록 유지), 시작 뒤 사용자 변경이 있었으면 응답을 버린다.
  // 일정 추가·수정 모달은 요청을 모달 안에서 보내 변경 직전에 bump할 수 없으므로, 열 때 bump하고 열려 있는 동안은 건너뛴다.
  const refreshQuietly = useCallback(() => {
    if (modalOpenRef.current) return Promise.resolve()
    const token = guard.begin()
    return api.get('/dashboard/planning', { silent: true })
      .then((res) => {
        if (guard.isStale(token) || modalOpenRef.current) return
        applyPlanning(res)
        setLoading(false)
      })
      .catch(() => {})
  }, [guard, applyPlanning])
  useLiveRefresh(refreshQuietly)

  // 서버 sections(오늘·마감 지남 칸)는 불러온 시각 기준이다 — 자정을 넘기면 한 번 다시 받는다
  const dayRef = useRef(now)
  useEffect(() => {
    if (isSameLocalDate(dayRef.current, now)) return
    dayRef.current = now
    fetchTasks()
  }, [now, fetchTasks])

  // 타이머(사이드바·모바일 팝업)가 IN_PROGRESS 전환 후 쏘는 이벤트 — 뱃지·섹션 갱신
  useEffect(() => {
    const handler = () => { guard.bump(); fetchTasks() }
    window.addEventListener('dumpit:tasks-updated', handler)
    return () => window.removeEventListener('dumpit:tasks-updated', handler)
  }, [guard, fetchTasks])

  // 집중 타이머가 도는 동안 히어로가 그 태스크를 보여준다
  const [pomodoroFocus, setPomodoroFocusState] = useState(getPomodoroFocus)
  useEffect(() => subscribePomodoroFocus(setPomodoroFocusState), [])

  const applyTaskPatch = useCallback((patch) => {
    setTasks((prev) => replaceTask(prev, patch))
    setPlanning((prev) => replacePlanningTask(prev, patch))
  }, [])

  const handleTaskUpdated = useCallback((updatedTask) => {
    guard.bump()
    setEditingTask(null)
    if (updatedTask?.taskId) {
      applyTaskPatch(updatedTask)
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    }
    fetchTasks()
  }, [guard, applyTaskPatch, fetchTasks])

  // 열린 모달의 스냅샷(editingTask)을 목록에 덮지 않는다 — 그사이 다시 불러온 제목 등이 옛 값으로 돌아간다.
  // 응답·되돌리기는 같은 태스크의 가장 최근 요청 것만 반영한다.
  const handleStickerChange = async ({ taskId, stickerCode }) => {
    const previous = editingTask?.taskId === taskId ? (editingTask.stickerCode ?? null) : null
    guard.bump()
    const seq = (stickerSeq.current.get(taskId) ?? 0) + 1
    stickerSeq.current.set(taskId, seq)
    const sync = (code) => {
      applyTaskPatch({ taskId, stickerCode: code })
      setEditingTask((prev) => (prev?.taskId === taskId ? { ...prev, stickerCode: code } : prev))
    }
    sync(stickerCode)
    try {
      const res = await api.put(`/tasks/${taskId}/sticker`, { code: stickerCode })
      guard.bump()
      if (stickerSeq.current.get(taskId) !== seq) return
      sync(res.data?.stickerCode !== undefined ? res.data.stickerCode : stickerCode)
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    } catch (err) {
      guard.bump()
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
    guard.bump()
    try {
      const next = task.status === 'DONE' ? 'TODO' : 'DONE'
      let res
      try {
        res = await api.patch(`/tasks/${task.taskId}`, { status: next })
      } catch (err) {
        if (!isErrorToasted(err)) notifyToast(getApiErrorMessage(err, '할 일 상태를 바꾸지 못했어요.'))
        throw err
      } finally {
        guard.bump()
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

  useEffect(() => {
    if (heroFocusRequest) returnFocusToHero(heroRef.current)
  }, [heroFocusRequest])

  const taskList = useMemo(() => (Array.isArray(tasks) ? tasks : []), [tasks])
  const sections = planning?.sections || null

  // 첫 로그인 빈 대시보드에서는 둘러보기 실행 동안만 예시 할 일 3개를 메모리 상태로 보여 준다(서버 저장 없음)
  const tourDemoTasks = useMemo(() => {
    if (!tourOpen || taskList.length > 0) return null
    return DEMO_TASKS.slice(0, 3).map((seed, index) => toDemoTask(seed, index, now))
  }, [tourOpen, taskList.length, now])

  const displayTasks = tourDemoTasks ?? taskList
  const displaySections = useMemo(
    () => (tourDemoTasks ? demoSections(tourDemoTasks, now) : sections),
    [tourDemoTasks, sections, now],
  )

  const focusTask = useMemo(() => {
    if (!pomodoroFocus || tourDemoTasks) return null
    return taskList.find((t) => String(t.taskId) === String(pomodoroFocus.taskId) && isOpen(t)) || null
  }, [pomodoroFocus, taskList, tourDemoTasks])

  const realTodayTasks = useMemo(() => taskList.filter((t) => {
    if (t.status === 'CANCELLED') return false
    const d = parseDate(t.deadline)
    return d && isSameLocalDate(d, now)
  }), [taskList, now])

  const displayTodayTasks = useMemo(() => displayTasks.filter((t) => {
    if (t.status === 'CANCELLED') return false
    const d = parseDate(t.deadline)
    return d && isSameLocalDate(d, now)
  }), [displayTasks, now])

  const allDoneToday = realTodayTasks.length > 0 && realTodayTasks.every((t) => t.status === 'DONE')
  const displayAllDone = displayTodayTasks.length > 0 && displayTodayTasks.every((t) => t.status === 'DONE')
  const heroAllDone = displayAllDone && !focusTask

  const suggested = tourDemoTasks ? tourDemoTasks[0] : planning?.nowSuggestion?.task
  const heroTask = focusTask ?? (isOpen(suggested) ? suggested : null) ?? heroFallbackTask(displaySections)
  const heroState = heroAllDone ? 'done' : heroTask ? 'task' : 'empty'
  const heroDeadline = parseDate(heroTask?.deadline)
  const heroDueText = heroDeadline
    ? (isSameLocalDate(heroDeadline, now) ? formatTime(heroDeadline) : formatDueLabel(heroDeadline, now))
    : null

  const orbitItems = useMemo(() => displayTodayTasks.map(toOrbitItem), [displayTodayTasks])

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
          <div data-tour="hero-area">
            <DayTitle text={dayTitle(displayTasks, now)} />

            <div ref={heroRef} data-testid="dashboard-hero">
              <NowHeroCard
                state={heroState}
                task={heroTask}
                dueText={heroDueText}
                overdue={heroDeadline != null && heroDeadline < now}
                description={heroTask?.description}
                nextText={nextTaskText(displaySections, now, heroState === 'task' ? heroTask : null)}
                onComplete={tourDemoTasks ? undefined : handleHeroComplete}
              />
            </div>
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

          <div
            data-tour="tasks-calendar"
            className="mt-[34px] grid grid-cols-1 gap-[32px] lg:grid-cols-[minmax(0,1fr)_196px]"
          >
            <div data-testid="dashboard-tasks" className="min-w-0">
              <TaskListCard
                initialTab={searchParams.get('tab')}
                sections={displaySections}
                now={now}
                onToggle={tourDemoTasks ? () => {} : handleListToggle}
                onEdit={(task) => {
                  if (tourDemoTasks) return
                  guard.bump()
                  setEditingTask(task)
                }}
                actions={(
                  <button type="button" onClick={() => { guard.bump(); setShowAddModal(true) }} className="px-btn px-hit shrink-0">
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
                <MiniCalendar
                  tasks={displayTasks}
                  syncKey={syncKey}
                  onTaskAdded={() => {
                    if (tourDemoTasks) return Promise.resolve(false)
                    guard.bump()
                    return fetchTasks()
                  }}
                />
              </div>
            </section>
          </div>
        </>
      )}

      {showAddModal && (
        <AddTaskModal
          onClose={() => { setShowAddModal(false); modalOpenRef.current = false; refreshQuietly() }}
          onCreated={() => { guard.bump(); setShowAddModal(false); fetchTasks() }}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          onClose={() => { setEditingTask(null); modalOpenRef.current = false; refreshQuietly() }}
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

      <DashboardTour
        open={tourOpen}
        onFinish={handleCloseTour}
        onSkip={handleCloseTour}
      />
    </div>
  )
}
