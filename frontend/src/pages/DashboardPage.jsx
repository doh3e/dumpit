import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import api, { getApiErrorMessage } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { notifyToast } from '../services/notifyToast'
import MiniCalendar from '../components/MiniCalendar'
import AddTaskModal from '../components/AddTaskModal'
import EditTaskModal from '../components/EditTaskModal'
import TaskBoardModal from '../components/TaskBoardModal'
import NowHeroCard from '../components/dashboard/NowHeroCard'
import TaskListCard from '../components/dashboard/TaskListCard'
import AccountRestoredModal from '../components/AccountRestoredModal'
import PixelBurst from '../components/PixelBurst'
import RocketLaunch from '../components/RocketLaunch'
import { parseDate, isSameLocalDate, isToday, formatTime, formatDeadline } from '../utils/dates'
import { calcCompletionCoins } from '../utils/taskRewards'
import { getPomodoroFocus, subscribePomodoroFocus } from '../services/pomodoroFocus'

const SECTION_KEYS = ['overdue', 'today', 'tomorrow', 'next7Days', 'later', 'someday', 'recentDone']

function replaceTask(list, updatedTask) {
  if (!Array.isArray(list) || !updatedTask?.taskId) return list
  return list.map((task) => task.taskId === updatedTask.taskId ? { ...task, ...updatedTask } : task)
}

function replacePlanningTask(planning, updatedTask) {
  if (!planning || !updatedTask?.taskId) return planning

  const nextSections = planning.sections
    ? {
        ...planning.sections,
        ...Object.fromEntries(
          SECTION_KEYS.map((key) => [key, replaceTask(planning.sections[key], updatedTask)])
        ),
      }
    : planning.sections

  const nowSuggestion = planning.nowSuggestion?.task?.taskId === updatedTask.taskId
    ? {
        ...planning.nowSuggestion,
        title: planning.nowSuggestion.type === 'CURRENT_EVENT'
          ? `지금은 ${updatedTask.title} 중이에요.`
          : planning.nowSuggestion.title,
        task: { ...planning.nowSuggestion.task, ...updatedTask },
      }
    : planning.nowSuggestion

  return {
    ...planning,
    tasks: replaceTask(planning.tasks, updatedTask),
    sections: nextSections,
    nowSuggestion,
    focusRecommendations: Array.isArray(planning.focusRecommendations)
      ? planning.focusRecommendations.map((recommendation) => (
          recommendation.task?.taskId === updatedTask.taskId
            ? { ...recommendation, task: { ...recommendation.task, ...updatedTask } }
            : recommendation
        ))
      : planning.focusRecommendations,
  }
}

export default function DashboardPage() {
  const { refreshCoins } = useAuth()
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showTaskBoard, setShowTaskBoard] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [coinToast, setCoinToast] = useState(null)
  const [planning, setPlanning] = useState(null)
  const [bursts, setBursts] = useState([])
  const [showRocket, setShowRocket] = useState(false)

  const fetchTasks = useCallback(() => {
    return api.get('/dashboard/planning')
      .then((res) => {
        const data = res.data || {}
        setPlanning(data)
        setTasks(Array.isArray(data.tasks) ? data.tasks : [])
      })
      .catch(() => {
        setPlanning(null)
        setTasks([])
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

  const handleTaskUpdated = useCallback((updatedTask) => {
    setEditingTask(null)
    if (updatedTask?.taskId) {
      setTasks((prev) => replaceTask(prev, updatedTask))
      setPlanning((prev) => replacePlanningTask(prev, updatedTask))
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    }
    fetchTasks()
  }, [fetchTasks])

  const handleStickerChange = useCallback(async (task, code) => {
    const previousCode = task.stickerCode ?? null
    const optimisticTask = { ...task, stickerCode: code }
    setTasks((prev) => replaceTask(prev, optimisticTask))
    setPlanning((prev) => replacePlanningTask(prev, optimisticTask))
    try {
      const res = await api.put(`/tasks/${task.taskId}/sticker`, { code })
      setTasks((prev) => replaceTask(prev, res.data))
      setPlanning((prev) => replacePlanningTask(prev, res.data))
      window.dispatchEvent(new CustomEvent('dumpit:tasks-updated'))
    } catch (err) {
      const rollbackTask = { ...task, stickerCode: previousCode }
      setTasks((prev) => replaceTask(prev, rollbackTask))
      setPlanning((prev) => replacePlanningTask(prev, rollbackTask))
      notifyToast(getApiErrorMessage(err, '스티커를 변경하지 못했어요.'))
    }
  }, [])

  const toggleStatus = async (task, event) => {
    const next = task.status === 'DONE' ? 'TODO' : 'DONE'
    const clickX = event?.clientX
    const clickY = event?.clientY
    try {
      const res = await api.patch(`/tasks/${task.taskId}`, { status: next })
      fetchTasks()
      refreshCoins()

      if (next === 'DONE') {
        // 픽셀 버스트 — 체크 위치에서, 연타 시 동시 3개까지만
        if (clickX != null) {
          setBursts((prev) => prev.length >= 3 ? prev : [...prev, { id: Date.now(), x: clickX, y: clickY }])
        }
        // 서버가 확정한 실지급액(일일 점감 반영) — 프론트 재계산과 다를 수 있다
        const coins = res.data?.coinsGranted ?? calcCompletionCoins(task)
        if (coins > 0) {
          setCoinToast({ coins, taskTitle: task.title })
          setTimeout(() => setCoinToast(null), 2500)
        }
      }
    } catch { /* ignore */ }
  }

  const taskList = useMemo(() => (Array.isArray(tasks) ? tasks : []), [tasks])
  const sections = planning?.sections || null

  const focusTask = useMemo(() => {
    if (!pomodoroFocus) return null
    return taskList.find((t) =>
      String(t.taskId) === String(pomodoroFocus.taskId)
      && t.status !== 'DONE' && t.status !== 'CANCELLED'
    ) || null
  }, [pomodoroFocus, taskList])

  const heroSuggestion = useMemo(() => {
    if (!focusTask) return planning?.nowSuggestion
    const topTaskId = planning?.nowSuggestion?.task?.taskId
    const isTopPick = topTaskId != null && String(topTaskId) === String(focusTask.taskId)
    return {
      type: 'FOCUS_SESSION',
      title: `지금은 ${focusTask.title} 중이에요.`,
      message: isTopPick
        ? '뽀모도로 타이머가 돌고 있어요. 끝까지 화이팅!'
        : '추천은 잠시 뒤로 — 지금 집중하는 일을 먼저 끝내요.',
      task: focusTask,
      availableFocusMinutes: null,
    }
  }, [focusTask, planning])

  // 오늘 진행률 (궤도 링) — 마감이 오늘인 태스크 기준
  const { todayDone, todayTotal } = useMemo(() => {
    const now = new Date()
    const todayAll = taskList.filter((t) => {
      if (t.status === 'CANCELLED') return false
      const d = parseDate(t.deadline)
      return d && isSameLocalDate(d, now)
    })
    return {
      todayDone: todayAll.filter((t) => t.status === 'DONE').length,
      todayTotal: todayAll.length,
    }
  }, [taskList])
  const allDoneToday = todayTotal > 0 && todayDone === todayTotal
  const heroAllDone = allDoneToday && !focusTask

  // 전부 완료 상태에선 히어로에 태스크가 안 보이므로 최상위 추천을 큐에서 빼지 않는다 (모바일 홈과 동일 규칙)
  const heroTask = heroAllDone ? null : heroSuggestion?.task || null
  const heroTaskId = heroTask?.taskId ?? null
  // 미니 큐: 오늘 남은 일(마감순) 우선, 모자라면 추천 상위로 채움
  const heroQueue = useMemo(() => {
    const seen = new Set(heroTaskId != null ? [heroTaskId] : [])
    const queue = []
    const todayByDeadline = [...(planning?.sections?.today || [])].sort((a, b) => {
      const ad = parseDate(a.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER
      const bd = parseDate(b.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER
      return ad - bd
    })
    for (const task of todayByDeadline) {
      if (queue.length >= 2) break
      if (seen.has(task.taskId)) continue
      seen.add(task.taskId)
      queue.push({ task, bucket: 'TODAY' })
    }
    for (const recommendation of planning?.focusRecommendations || []) {
      if (queue.length >= 2) break
      if (!recommendation.task || seen.has(recommendation.task.taskId)) continue
      seen.add(recommendation.task.taskId)
      queue.push(recommendation)
    }
    return queue
  }, [planning, heroTaskId])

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
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="page-refined-heading">대시보드</h1>
          <p className="mt-2 text-sm font-semibold text-sub">
            오늘의 할 일을 확인하고 시간을 효율적으로 관리해보세요
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowTaskBoard(true)}
            disabled={!sections}
            className="btn-refined btn-refined-text text-sm"
            aria-label="태스크 전체 보기"
          >
            태스크 전체 보기 <span aria-hidden="true">→</span>
          </button>
          <button onClick={() => setShowAddModal(true)} className="btn-refined btn-refined-primary text-sm">
            태스크 추가
          </button>
          <Link to="/brain-dump" className="btn-refined text-sm">
            브레인덤프
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="surface-refined px-5 py-12 text-center">
          <p className="font-bold text-sub">불러오는 중...</p>
        </div>
      ) : !planning ? (
        <div className="surface-refined px-5 py-12 text-center">
          <p className="font-extrabold text-dark text-base">할 일을 불러오지 못했어요</p>
          <p className="text-xs text-sub mt-2">잠시 후 새로고침 해주세요</p>
        </div>
      ) : (
        <>
          {/* TODO(Task 13): state·dueText·nextText 계산을 새 대시보드 규칙으로 완성한다 */}
          <NowHeroCard
            state={heroAllDone ? 'done' : heroTask ? 'task' : 'empty'}
            task={heroTask}
            dueText={heroTask?.deadline
              ? (isToday(heroTask.deadline) ? formatTime(heroTask.deadline) : formatDeadline(heroTask.deadline))
              : null}
            overdue={(parseDate(heroTask?.deadline)?.getTime() ?? Infinity) < Date.now()}
            description={heroTask?.description}
            nextText={heroQueue[0] ? `다음은 ${heroQueue[0].task.title}` : '남은 할 일이 없어요'}
            onComplete={(task, rect) => toggleStatus(task, {
              clientX: rect.left + rect.width / 2,
              clientY: rect.top + rect.height / 2,
            })}
          />

          {/* 사이드바 몫을 빼면 lg에선 칸이 너무 좁아 달력이 비좁다 — xl부터 2열 */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <TaskListCard
              sections={sections}
              onToggle={toggleStatus}
              onEdit={setEditingTask}
              onStickerChange={handleStickerChange}
            />

            <div className="surface-refined p-5">
              <div className="flex items-baseline gap-2 mb-4">
                <h3 className="font-galmuri font-bold text-dark">달력</h3>
                <span className="text-[0.625rem] text-sub font-medium">날짜를 클릭해서 일정을 태스크로 추가해보세요!</span>
              </div>
              <MiniCalendar tasks={taskList} onTaskAdded={fetchTasks} />
            </div>
          </div>
        </>
      )}

      {showAddModal && (
        <AddTaskModal
          onClose={() => setShowAddModal(false)}
          onCreated={() => { setShowAddModal(false); fetchTasks() }}
        />
      )}

      {showTaskBoard && sections && (
        <TaskBoardModal
          sections={sections}
          onClose={() => setShowTaskBoard(false)}
          onEditTask={(task) => {
            setShowTaskBoard(false)
            setEditingTask(task)
          }}
          onToggleTask={toggleStatus}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          onClose={() => setEditingTask(null)}
          onUpdated={handleTaskUpdated}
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

      {showRocket && <RocketLaunch onDone={() => setShowRocket(false)} />}

      <AccountRestoredModal />

      {coinToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100%-2rem)] animate-bounce">
          <div className="card-retro !py-3 !px-5 bg-starlight text-on-warn flex items-center gap-3">
            <span className="font-dungeon text-2xl text-on-warn shrink-0">+{coinToast.coins} C</span>
            <div className="min-w-0">
              <p className="text-[0.625rem] font-bold text-on-warn opacity-70">완료!</p>
              <p className="text-xs font-extrabold text-on-warn truncate max-w-[200px]">{coinToast.taskTitle}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
