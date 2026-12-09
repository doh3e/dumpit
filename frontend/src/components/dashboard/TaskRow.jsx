import { Fragment } from 'react'
import { getCategory } from '../../constants/categories'
import { STICKER_SPRITES } from '../../shop/registry'
import { calcCompletionCoins } from '../../utils/taskRewards'
import { PixelCheckbox } from '../common/PixelCheckbox'
import PixelIcon from '../common/PixelIcon'

function metaParts(task, cat, sourceLabel) {
  const parts = [cat.label]
  // 레거시 ROUTINE 카테고리는 카테고리 이름이 이미 "루틴"이다
  if (task.routineId && task.category !== 'ROUTINE') parts.push('루틴')
  if (task.estimatedMinutes) parts.push(`${task.estimatedMinutes}분 소요`)
  if (sourceLabel) parts.push(sourceLabel)
  return parts
}

export default function TaskRow({
  task, done = false, overdue = false, coins, dueText, sourceLabel, onToggle, onEdit, className = '',
}) {
  const cat = getCategory(task.category)
  const isSub = !!task.parentTaskId
  // 끝낸 행은 서버가 실제 지급한 금액(일일 점감 반영)이다. 끝나지 않은 행은 예상 보상이다.
  const amount = coins ?? (done ? (task.coinsGranted ?? calcCompletionCoins(task)) : calcCompletionCoins(task))
  const sticker = task.stickerCode ? STICKER_SPRITES[task.stickerCode] : null
  const inProgress = !done && task.status === 'IN_PROGRESS'

  return (
    <div className={`task-row ${className}`.trim()} data-sub={isSub ? '' : undefined}>
      <PixelCheckbox
        checked={done}
        label={`${task.title} 완료`}
        onChange={(_next, event) => onToggle?.(task, event)}
        className="task-row-chk"
      />
      <PixelIcon name={cat.icon} cat={cat.icon} size={24} className="task-row-cat" />
      <div className="task-row-main">
        <div className="flex min-w-0 items-center gap-[6px]">
          <span className={`truncate font-galmuri text-base leading-[1.25] ${done ? 'line-through text-sub' : 'text-dark'}`}>
            {isSub && <span className="sr-only">서브태스크 </span>}
            {task.title}
          </span>
          {sticker && (
            <img
              src={sticker.img}
              alt={sticker.name}
              title={sticker.name}
              width={16}
              height={16}
              className="flex-none"
              style={{ imageRendering: 'pixelated' }}
            />
          )}
        </div>
        <p className="mt-[2px] text-[.78125rem] leading-[1.4] text-sub [word-break:keep-all]">
          {metaParts(task, cat, sourceLabel).map((part, i) => (
            <Fragment key={i}>{i > 0 && ' · '}<span>{part}</span></Fragment>
          ))}
          {inProgress && <>{' · '}<span className="text-primary">진행 중</span></>}
          {overdue && <>{' · '}<span className="text-danger">마감 지남</span></>}
        </p>
      </div>
      <span className={`task-row-due font-dungeon text-[.875rem] ${overdue ? 'text-danger' : 'text-dark'}`}>
        {dueText}
      </span>
      {amount > 0 ? (
        <span
          role="img"
          aria-label={done ? `받은 코인 ${amount}개` : `완료하면 코인 ${amount}개`}
          className="task-row-coin font-dungeon text-[.875rem] text-sub"
        >
          <PixelIcon name="coin" size={24} />
          {`+${amount}`}
        </span>
      ) : <span className="task-row-coin font-dungeon text-[.875rem]" />}
      {onEdit ? (
        <button
          type="button"
          onClick={() => onEdit(task)}
          className="task-row-edit px-hit border-0 bg-transparent p-0 text-[.8125rem] text-sub hover:text-dark"
        >
          수정
        </button>
      ) : <span className="task-row-edit" />}
    </div>
  )
}
