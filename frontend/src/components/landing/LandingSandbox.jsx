import { useEffect, useMemo, useRef, useState } from 'react'
import useReducedMotion from '../../hooks/useReducedMotion'
import ProcessLog from '../common/ProcessLog'
import { HotSpotGroup } from './HotSpot'
import PixelWindow from './PixelWindow'
import SandboxDump from './SandboxDump'
import SandboxResult from './SandboxResult'
import SandboxToday from './SandboxToday'
import { demoTasks } from './sandboxAdapter'
import { demoNow } from './sandboxData'

const STEPS = [
  { n: 1, label: '브레인덤프' },
  { n: 2, label: 'AI 정리' },
  { n: 3, label: '오늘 하루' },
]
const STEP_OF = { dump: 1, process: 2, result: 2, today: 3 }

// 미리 정한 가상 결과를 보여 주므로 과거형 문구가 사실과 맞는다
const LOG_LINES = ['문장을 나누는 중…', '할 일 6개를 찾았어요', '마감과 걸리는 시간을 붙였어요', '급한 순서로 줄 세웠어요']
const TICK_MS = 90
const TICK_MS_REDUCED = 10
const CELLS = 20
const TICKS_PER_LINE = 5
const TICKS_TO_RESULT = 22

export default function LandingSandbox({ now: nowProp }) {
  const [now] = useState(() => nowProp ?? demoNow())
  const tasks = useMemo(() => demoTasks(now), [now])
  const [view, setView] = useState('dump')
  const [ticks, setTicks] = useState(0)
  const [picked, setPicked] = useState(() => new Set(tasks.map((task) => task.taskId)))
  const reduced = useReducedMotion()
  const paneRef = useRef(null)
  const focusPane = useRef(false)
  const step = STEP_OF[view]

  useEffect(() => {
    if (view !== 'process') return undefined
    const id = setInterval(() => setTicks((t) => t + 1), reduced ? TICK_MS_REDUCED : TICK_MS)
    return () => clearInterval(id)
  }, [view, reduced])

  useEffect(() => {
    if (view === 'process' && ticks >= TICKS_TO_RESULT) setView('result')
  }, [view, ticks])

  // 창 안의 버튼(정리하기·추가)은 누르면 사라진다 — 포커스가 body로 빠지지 않게 새 화면으로 옮긴다
  useEffect(() => {
    if (!focusPane.current) return
    focusPane.current = false
    paneRef.current?.focus({ preventScroll: true })
  }, [view])

  const go = (next, { moveFocus = false } = {}) => {
    focusPane.current = moveFocus
    if (next === 'process') setTicks(0)
    setView(next)
  }

  const goStep = (n) => go(n === 1 ? 'dump' : n === 2 ? 'result' : 'today')

  const toggle = (taskId) => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })
  }

  const current = STEPS[step - 1]
  return (
    <HotSpotGroup>
      <div className="sbx">
        <div role="group" aria-label="체험 단계" className="sbx-steps">
          {STEPS.map(({ n, label }) => (
            <button
              key={n}
              type="button"
              aria-label={`${n}단계 ${label}`}
              aria-pressed={n === step}
              data-past={n < step ? '' : undefined}
              onClick={() => goStep(n)}
              className="sbx-step px-hit font-galmuri font-bold"
            >
              <span className="sbx-num font-dungeon" aria-hidden="true">{n}</span>
              {label}
            </button>
          ))}
        </div>
        <PixelWindow title="덤핏 체험">
          <div
            ref={paneRef}
            tabIndex={-1}
            role="group"
            aria-label={`${current.n}단계 ${current.label}`}
            className="sbx-pane"
          >
            {view === 'dump' && <SandboxDump onRun={() => go('process', { moveFocus: true })} />}
            {view === 'process' && (
              <ProcessLog
                steps={LOG_LINES.filter((_, k) => ticks >= k * TICKS_PER_LINE)}
                filled={Math.min(ticks, CELLS)}
              />
            )}
            {view === 'result' && (
              <SandboxResult
                tasks={tasks}
                picked={picked}
                now={now}
                onToggle={toggle}
                onAdd={() => go('today', { moveFocus: true })}
              />
            )}
            {view === 'today' && <SandboxToday picked={tasks.filter((task) => picked.has(task.taskId))} now={now} />}
          </div>
        </PixelWindow>
      </div>
    </HotSpotGroup>
  )
}
