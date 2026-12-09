import { Fragment, useEffect, useMemo, useState } from 'react'
import { CAT_DUOTONE } from '../../assets/pixel/icons.generated'
import { getCategory } from '../../constants/categories'
import useReducedMotion from '../../hooks/useReducedMotion'
import { formatDueLabel } from '../../utils/dates'
import { PixelCheckbox } from '../common/PixelCheckbox'
import PixelIcon from '../common/PixelIcon'
import { sortByDeadline } from '../dashboard/taskTabs'
import HotSpot from './HotSpot'
import { DEMO_DUMP_PARTS } from './sandboxData'

const ROW_STAGGER_MS = 160

const catColor = (task) => CAT_DUOTONE[getCategory(task.category).icon].line

export default function SandboxResult({ tasks, picked, now, onToggle, onAdd }) {
  const reduced = useReducedMotion()
  const rows = useMemo(() => sortByDeadline(tasks), [tasks])
  const [shown, setShown] = useState(0)
  const [hoverId, setHoverId] = useState(null)
  const [focusId, setFocusId] = useState(null)
  const activeId = hoverId ?? focusId
  const pickedCount = tasks.filter((task) => picked.has(task.taskId)).length

  useEffect(() => {
    if (reduced) return undefined
    const timers = rows.map((_, k) => setTimeout(() => setShown((n) => Math.max(n, k + 1)), k * ROW_STAGGER_MS))
    return () => timers.forEach(clearTimeout)
  }, [rows, reduced])

  const visible = reduced ? rows.length : shown

  return (
    <>
      <div className="sbx-res">
        <div>
          <p className="sbx-lbl font-galmuri font-bold">적은 글</p>
          <p className="sbx-orig px-frame bg-card [--px-c:var(--line)]">
            {DEMO_DUMP_PARTS.map(({ i, text }, k) => {
              const task = tasks[i]
              const active = task != null && task.taskId === activeId
              return (
                <Fragment key={i}>
                  {k > 0 && ' '}
                  <span className={active ? 'sbx-hl' : undefined} style={active ? { '--sbx-c': catColor(task) } : undefined}>
                    {text}
                  </span>
                </Fragment>
              )
            })}
          </p>
        </div>
        <div>
          <p className="sbx-lbl sbx-lbl-row font-galmuri font-bold">
            <span>
              {`찾아낸 할 일 ${tasks.length}개`}
              <span className="font-sans text-[.8125rem] font-normal text-sub"> — 추가할 것만 골라요</span>
            </span>
            <HotSpot n={2} title="AI 정리" side="end">
              문장에서 할 일만 골라 종류·마감·걸리는 시간을 붙이고, 급한 순서로 줄 세워요.
            </HotSpot>
          </p>
          <div role="list" className="sbx-rows">
            {rows.map((task, k) => {
              const cat = getCategory(task.category)
              const on = picked.has(task.taskId)
              return (
                <div
                  key={task.taskId}
                  role="listitem"
                  className={`sbx-tr${k > 0 ? ' px-dots' : ''}`}
                  data-show={k < visible ? '' : undefined}
                  data-off={on ? undefined : ''}
                  data-active={task.taskId === activeId ? '' : undefined}
                  style={{ '--sbx-c': catColor(task) }}
                  onMouseEnter={() => setHoverId(task.taskId)}
                  onMouseLeave={() => setHoverId(null)}
                  onFocus={() => setFocusId(task.taskId)}
                  onBlur={() => setFocusId(null)}
                >
                  <PixelCheckbox
                    checked={on}
                    label={`${task.title} 추가`}
                    onChange={() => onToggle(task.taskId)}
                    className="sbx-chk"
                  />
                  <span className="sbx-chip">
                    <PixelIcon name={cat.icon} cat={cat.icon} size={24} />
                    {cat.label}
                  </span>
                  <span className="sbx-tt font-galmuri">{task.title}</span>
                  <span className="sbx-td font-dungeon text-warn">{formatDueLabel(task.deadline, now)}</span>
                  <span className="sbx-tm">{`${task.estimatedMinutes}분`}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="sbx-foot">
        <p className="sbx-hint">할 일에 마우스를 올리면 원문의 어느 부분에서 나왔는지 같은 색으로 보여요.</p>
        <button type="button" onClick={onAdd} disabled={pickedCount === 0} className="sbx-go px-btn">
          {`태스크에 추가 (${pickedCount})`}
          <PixelIcon name="play" size={24} />
        </button>
      </div>
    </>
  )
}
