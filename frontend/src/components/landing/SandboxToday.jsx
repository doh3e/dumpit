import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { isEventImported } from '../../utils/calendarImport'
import { formatTime, isSameLocalDate, parseDate } from '../../utils/dates'
import { dayTitle } from '../../utils/dayTitle'
import PixelBurst from '../PixelBurst'
import CalendarView from '../calendar/CalendarView'
import PixelIcon from '../common/PixelIcon'
import PixelLogo from '../common/PixelLogo'
import CoinPop from '../dashboard/CoinPop'
import DayTitle from '../dashboard/DayTitle'
import NowHeroCard from '../dashboard/NowHeroCard'
import OrbitLine from '../dashboard/OrbitLine'
import TaskListCard from '../dashboard/TaskListCard'
import UndoToast from '../dashboard/UndoToast'
import { centerOf, originOf, returnFocusToHero } from '../dashboard/completionEffects'
import { heroFallbackTask, nextTaskText } from '../dashboard/taskTabs'
import HotSpot from './HotSpot'
import { demoEvents, demoOrbitItems, demoSections, importedTask } from './sandboxAdapter'
import { demoNow } from './sandboxData'

const START_COINS = 420
// 시안·설계 §4.6의 ±38. TaskRow 기본값(calcCompletionCoins)은 실제 시계로 마감 지남을 판정해 체험판 날짜와 어긋난다
const REWARD = 38
const ENERGY = '85/100'
const MAX_EFFECTS = 3

const demoRowProps = (task) => ({ coins: REWARD, sourceLabel: task.gc ? '구글 캘린더' : undefined })

function isTodayTask(task, now) {
  const deadline = parseDate(task.deadline)
  return deadline != null && isSameLocalDate(deadline, now)
}

// 실제 대시보드(DashboardPage)와 같은 부품·같은 배치를 가짜 데이터로 돌린다. API를 부르지 않는다.
// 랜딩에는 앱의 알림 영역(utils/announce)이 없어 완료·가져오기 문구는 여기 있는 live region이 읽는다.
export default function SandboxToday({ picked, now: nowProp }) {
  const [now] = useState(() => nowProp ?? demoNow())
  const [tasks, setTasks] = useState(() => picked ?? [])
  const [coins, setCoins] = useState(START_COINS)
  const [undo, setUndo] = useState(null)
  const [bursts, setBursts] = useState([])
  const [coinPops, setCoinPops] = useState([])
  const [said, setSaid] = useState(null)
  const [heroFocusRequest, setHeroFocusRequest] = useState(0)
  const [shown, setShown] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }))
  const heroRef = useRef(null)
  const seq = useRef(0)
  // 같은 틱 연타는 다시 그리기(disabled) 전에 들어온다 — 가져온 일정 id를 동기로 막는다
  const importedIds = useRef(new Set())
  const calendarHeadingId = useId()

  const events = useMemo(() => demoEvents(now), [now])
  const sections = useMemo(() => demoSections(tasks, now), [tasks, now])
  const orbitItems = useMemo(() => demoOrbitItems(tasks, now), [tasks, now])
  const todayTasks = tasks.filter((task) => isTodayTask(task, now))
  const heroTask = heroFallbackTask(sections)
  const allDoneToday = todayTasks.length > 0 && todayTasks.every((task) => task.status === 'DONE')
  const heroState = allDoneToday ? 'done' : heroTask ? 'task' : 'empty'
  const heroDeadline = parseDate(heroTask?.deadline)

  useEffect(() => {
    if (heroFocusRequest) returnFocusToHero(heroRef.current)
  }, [heroFocusRequest])

  const say = (text) => {
    seq.current += 1
    setSaid({ id: seq.current, text })
  }

  const showEffects = (origin, amount, burst) => {
    if (!origin) return
    seq.current += 1
    const effect = { id: seq.current, ...origin }
    if (burst) setBursts((prev) => (prev.length >= MAX_EFFECTS ? prev : [...prev, effect]))
    setCoinPops((prev) => (prev.length >= MAX_EFFECTS ? prev : [...prev, { ...effect, amount }]))
  }

  const setDone = (task, done, origin) => {
    setTasks((prev) => prev.map((t) => (t.taskId === task.taskId ? { ...t, status: done ? 'DONE' : 'TODO' } : t)))
    setCoins((n) => n + (done ? REWARD : -REWARD))
    showEffects(origin, done ? REWARD : -REWARD, done)
  }

  const handleListToggle = (task, event) => {
    setDone(task, task.status !== 'DONE', originOf(event))
  }

  const handleHeroComplete = async (task, rect) => {
    setDone(task, true, centerOf(rect))
    const message = `"${task.title}" 완료`
    seq.current += 1
    setUndo({ key: seq.current, message, taskId: task.taskId })
    say(message)
  }

  // 그사이 목록에서 이미 체크를 풀었으면 되돌릴 것이 없다 — 코인·튀김 없이 알림만 닫는다(대시보드와 같다)
  const handleUndo = (taskId) => {
    const current = tasks.find((task) => task.taskId === taskId)
    if (current?.status === 'DONE') {
      setDone(current, false, centerOf(heroRef.current?.querySelector('button')?.getBoundingClientRect()))
    }
    setHeroFocusRequest((n) => n + 1)
  }

  const importStateOf = (event) => (isEventImported(event, tasks) ? 'done' : 'idle')

  const handleImport = (event) => {
    if (importedIds.current.has(event.id)) return
    importedIds.current.add(event.id)
    setTasks((prev) => [...prev, importedTask(event, Math.max(0, ...prev.map((task) => task.taskId)) + 1)])
    say(`"${event.summary}" 태스크로 가져왔어요`)
  }

  const moveMonth = (delta) => {
    setShown(({ year, month }) => {
      const first = new Date(year, month + delta, 1)
      return { year: first.getFullYear(), month: first.getMonth() }
    })
  }

  return (
    <div className="sbx-today">
      <div className="sbx-dtop">
        <PixelLogo variant="text" scale={1} />
        <div className="sbx-stats font-dungeon text-dark">
          <span role="img" aria-label={`AI 사용량 ${ENERGY}`}>
            <PixelIcon name="energy" size={24} />
            {ENERGY}
          </span>
          <span role="img" aria-label={`보유 코인 ${coins}개`}>
            <PixelIcon name="coin" size={24} />
            {coins}
          </span>
        </div>
      </div>

      <div className="sbx-title-row">
        <div className="min-w-0">
          <DayTitle text={dayTitle(tasks, now)} />
        </div>
        <HotSpot n={3} title="하루 제목">오늘 할 일들의 모양을 한 줄로 요약해요.</HotSpot>
      </div>

      <div ref={heroRef}>
        <NowHeroCard
          state={heroState}
          task={heroTask}
          dueText={heroDeadline ? formatTime(heroDeadline) : null}
          overdue={heroDeadline != null && heroDeadline < now}
          description={heroTask?.description}
          nextText={nextTaskText(sections, now, heroState === 'task' ? heroTask : null)}
          onComplete={handleHeroComplete}
        />
      </div>

      {/* 키보드 순서상 히어로 바로 뒤 — 대시보드처럼 보이는 자리는 화면 아래(fixed)다 */}
      {undo && (
        <UndoToast
          key={undo.key}
          live={false}
          message={undo.message}
          onUndo={() => handleUndo(undo.taskId)}
          onClose={() => setUndo(null)}
        />
      )}

      <div className="sbx-orbit">
        <HotSpot n={4} title="완료 체크" side="end" className="sbx-hot-check">
          누르면 끝나요. 코인이 쌓이고 다음 할 일이 올라와요. 아래 목록 체크도 똑같아요.
        </HotSpot>
        <HotSpot n={5} title="오늘의 궤도" className="sbx-hot-orbit">
          행성이 지금 시각에 떠 있고, 오늘 할 일은 마감 시각에 점으로 찍혀요.
        </HotSpot>
        <OrbitLine now={now} items={orbitItems} />
      </div>

      <div className="sbx-grid-wrap">
        <div className="sbx-grid">
          <div className="min-w-0">
            <TaskListCard
              sections={sections}
              onToggle={handleListToggle}
              now={now}
              rowProps={demoRowProps}
              actions={(
                <HotSpot n={6} title="탭" side="end">
                  오늘·내일·일주일·언젠가로 나눠 봐요. 마감 없는 일은 언젠가에.
                </HotSpot>
              )}
            />
          </div>

          <section aria-labelledby={calendarHeadingId} className="sbx-cal">
            <div className="flex min-h-[40px] items-center justify-between gap-3">
              <h2 id={calendarHeadingId} className="font-galmuri text-[1.125rem] font-bold text-dark">달력</h2>
              <HotSpot n={7} title="달력" side="end">
                구글 캘린더 일정이 파란 점으로 보여요. 날짜를 눌러 일정을 태스크로 가져올 수 있어요.
              </HotSpot>
            </div>
            {/* DashboardPage 달력 칸과 같은 식 — 목록 탭 띠와 달력 머리 띠(36px)의 위 끝을 맞춘다 */}
            <div className="mt-[calc(6px_+_(2.75rem_-_36px)_/_2)]">
              <CalendarView
                year={shown.year}
                month={shown.month}
                today={now}
                tasks={tasks}
                events={events}
                onPrevMonth={() => moveMonth(-1)}
                onNextMonth={() => moveMonth(1)}
                importStateOf={importStateOf}
                onImport={handleImport}
              />
            </div>
          </section>
        </div>
      </div>

      <p role="status" className="sr-only">
        {said && <span key={said.id}>{said.text}</span>}
      </p>

      {bursts.map((b) => (
        <PixelBurst key={b.id} x={b.x} y={b.y} onDone={() => setBursts((prev) => prev.filter((p) => p.id !== b.id))} />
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
    </div>
  )
}
