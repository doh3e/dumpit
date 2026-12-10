import { useId, useMemo, useState } from 'react'
import TabStrip from '../common/TabStrip'
import TaskRow from './TaskRow'
import { TASK_TABS, countOpen, doneToday, tabRows } from './taskTabs'
import { formatDueLabel, formatTime } from '../../utils/dates'

function doneDueText(task) {
  const at = formatTime(task.completedAt)
  return at ? `${at} 완료` : undefined
}

// 목록을 상자나 max-h 스크롤로 감싸지 않는다(설계 §2-2) — 행 구분은 점선뿐이다.
// now는 "오늘" 마감 글자·오늘 끝낸 일의 기준 시계다 — 부모 화면과 같은 시계를 넘긴다(대시보드는 분 시계, 체험판은 가짜 날짜).
// rowProps는 랜딩 체험판용이다: 행마다 더 넘길 TaskRow props(coins·sourceLabel).
// initialTab은 처음 열 때만 읽는다(대시보드 ?tab=). TASK_TABS에 없는 값은 "오늘"이다.
export default function TaskListCard({ sections, onToggle, onEdit, actions, now: nowProp, rowProps, initialTab }) {
  const headingId = useId()
  const [tab, setTab] = useState(() => (TASK_TABS.some(({ id }) => id === initialTab) ? initialTab : 'today'))
  const [doneOpen, setDoneOpen] = useState(false)
  const rows = useMemo(() => tabRows(sections, tab), [sections, tab])
  const doneRows = useMemo(() => doneToday(sections, nowProp), [sections, nowProp])
  const now = nowProp ?? new Date()

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="flex min-h-[40px] items-center justify-between gap-3">
        {/* 사이 공백은 접근성 이름("해야 할 일 3")용이다. flex 항목 끝 공백은 폭이 없어서 보이는 간격은 gap 8px뿐이다 */}
        <h2 id={headingId} className="flex items-baseline gap-[8px] font-galmuri text-[1.125rem] font-bold text-dark">
          해야 할 일{' '}
          <span className="font-dungeon text-base font-normal text-sub">{countOpen(rows)}</span>
        </h2>
        {actions}
      </div>

      {/* TabStrip은 44px 스크롤러 가운데 36px 띠를 둔다 — 띠 기준으로 위 10px·아래 6px이 되게 4px씩 뺀다 */}
      <div className="mb-[2px] mt-[6px]">
        <TabStrip tabs={TASK_TABS} value={tab} onChange={setTab} label="할 일 날짜 필터" />
      </div>

      {rows.length === 0 ? (
        <p className="px-[4px] py-[14px] text-[.8125rem] text-sub">이 칸엔 할 일이 없어요.</p>
      ) : (
        <div className="task-rows">
          {rows.map(({ task, overdue }, i) => (
            <TaskRow
              key={task.taskId}
              task={task}
              done={task.status === 'DONE'}
              overdue={overdue}
              dueText={formatDueLabel(task.deadline, now)}
              onToggle={onToggle}
              onEdit={onEdit}
              className={i > 0 ? 'px-dots' : ''}
              {...rowProps?.(task)}
            />
          ))}
        </div>
      )}

      {doneRows.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={doneOpen}
            onClick={() => setDoneOpen((prev) => !prev)}
            className="px-hit mt-[12px] border-0 bg-transparent px-[4px] py-0 text-[.8125rem] text-sub hover:text-dark"
          >
            오늘 끝낸 일 {doneRows.length}개 보기
          </button>
          {doneOpen && (
            <div className="task-rows mt-[6px]">
              {doneRows.map((task, i) => (
                <TaskRow
                  key={task.taskId}
                  task={task}
                  done
                  dueText={doneDueText(task)}
                  onToggle={onToggle}
                  onEdit={onEdit}
                  className={i > 0 ? 'px-dots' : ''}
                  {...rowProps?.(task)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
