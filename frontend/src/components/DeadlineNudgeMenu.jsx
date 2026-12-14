import { Link } from 'react-router-dom'
import { parseDate } from '../utils/dates'
import { formatRemaining } from '../hooks/useDeadlineNudges'
import { getCategory } from '../constants/categories'
import PixelIcon from './common/PixelIcon'

function formatDeadline(value) {
  const date = parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return ''

  return date.toLocaleString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * 머리줄 계정 메뉴 안에 바로 펼쳐지는 24시간 이내 마감 임박 목록 (설계 §4, parts_v1 B2).
 */
export default function DeadlineNudgeMenu({ nudges = [], onSelect }) {
  const urgentCount = nudges.length

  return (
    <section aria-label="마감 임박">
      <div className="px-nudge-head">
        <span className="font-galmuri font-bold text-[0.9375rem] text-dark">마감 임박</span>
        <span className="ml-auto font-dungeon text-xs text-sub">24시간 이내</span>
      </div>

      <div className="px-dots">
        {urgentCount === 0 ? (
          <p className="px-4 py-4 text-sm text-sub">급한 마감이 없어요</p>
        ) : (
          <div className="max-h-72 overflow-y-auto">
            {nudges.slice(0, 8).map((task) => {
              const cat = getCategory(task.category)
              return (
                <Link
                  key={task.taskId}
                  to="/dashboard"
                  onClick={onSelect}
                  className="px-nudge-row"
                >
                  <PixelIcon name={cat.icon} cat={cat.icon} size={24} className="px-nudge-row-ico" />
                  <span className="min-w-0 truncate text-[0.90625rem] font-bold text-dark">
                    {task.title}
                  </span>
                  <span className={`font-dungeon text-[0.8125rem] whitespace-nowrap ${task.overdue ? 'text-danger' : 'text-warn'}`}>
                    {formatRemaining(task.deadline)}
                  </span>
                  <span className="px-nudge-row-due font-dungeon text-xs text-sub">
                    {formatDeadline(task.deadline)} 마감
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
