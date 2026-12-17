import { useEffect, useId, useRef } from 'react'
import DumpItemEditor, { TitleInput } from './DumpItemEditor'
import { PixelCheckbox } from '../common/PixelCheckbox'
import PixelIcon from '../common/PixelIcon'
import { getCategory } from '../../constants/categories'
import { formatDueLabel } from '../../utils/dates'
import { MOVED_NOTICE } from '../../utils/dumpFlow'
import { highlightColor, leadPart } from '../../utils/dumpItems'

const KINDS = [['TASK', '할 일'], ['IDEA', '아이디어'], ['BOTH', '둘 다']]

// 머리줄에서 이 요소들을 누르면 그 요소의 일만 한다(펼치기·접기 아님).
const OWN_CLICK = 'button, input, select, textarea, a, label'

const itemTitle = (item) => leadPart(item).title
const itemCategory = (item) => leadPart(item).category

export function KindToggle({ title, kind, onKind }) {
  return (
    <span role="group" aria-label={`${title} 종류`} data-field="kind" className="px-strip dump-kt">
      {KINDS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={kind === value}
          onClick={() => onKind(value)}
          className="px-tab px-hit whitespace-nowrap"
        >
          {label}
        </button>
      ))}
    </span>
  )
}

function TaskMeta({ task, now, withCategory }) {
  const due = task.deadlineMode !== 'NONE' && task.deadline
    ? <span className="dump-due font-dungeon">{formatDueLabel(task.deadline, now)}</span>
    : <span className="font-dungeon">언젠가</span>
  return (
    <>
      {due}
      {task.estimatedMinutes ? ` · ${task.estimatedMinutes}분` : ''}
      {withCategory ? ` · ${getCategory(task.category).label}` : ''}
    </>
  )
}

function ideaMeta(idea, withCategory) {
  const parts = withCategory ? [getCategory(idea.category).label] : []
  if (idea.content) parts.push(idea.content)
  return parts.join(' · ')
}

/** 머리줄. 단추·입력 칸 밖을 누르면 펼치거나 접는다. */
export function HeadLine({ className, onToggle, children }) {
  const handleClick = (event) => {
    if (!event.target.closest(OWN_CLICK)) onToggle()
  }
  return (
    // 키보드는 같은 일을 하는 ExpandIcon 단추로 한다 — 줄 전체는 마우스로 누르기 쉽게 넓힌 자리다.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div className={className} onClick={handleClick}>{children}</div>
  )
}

/** 펼치기 단추. 보이는 모양은 카테고리 아이콘이고, 행 어디를 눌러도 같은 일을 한다(키보드는 이 단추로). */
export function ExpandIcon({ title, category, expanded, onToggle }) {
  const { icon } = getCategory(category)
  return (
    <button
      type="button"
      aria-label={`${title} 편집`}
      aria-expanded={expanded}
      onClick={onToggle}
      className="dump-catbtn px-hit"
    >
      <PixelIcon name={icon} cat={icon} size={24} />
    </button>
  )
}

/**
 * 항목 한 줄(시안 A3·A3-2·A4). 접힘: 체크 · 카테고리 · 제목+요약 · 종류 토글. 펼침: 제목 칸과 편집 칸.
 * 둘 다(접힘)는 할 일·아이디어 두 줄이다.
 */
export default function DumpItemRow({
  item, expanded, sep, dark, now, clock, moved, error, parentOptions, focusTitle,
  onFocused, onToggleExpand, onChange, onKind, onHover,
}) {
  const errorId = useId()
  const rowRef = useRef(null)
  const titleRef = useRef(null)
  const title = itemTitle(item)
  const kindToggle = <KindToggle title={title} kind={item.kind} onKind={onKind} />
  const check = (
    <PixelCheckbox
      checked={item.selected}
      label={`${title} 고르기`}
      onChange={(selected) => onChange((current) => ({ ...current, selected }))}
      className="dump-chk"
    />
  )

  useEffect(() => {
    if (!focusTitle || !titleRef.current) return
    titleRef.current.focus()
    onFocused?.()
  }, [focusTitle, onFocused])

  // 확정 검증이 막은 칸으로 간다. 오류가 새로 올 때만 — 다른 칸을 고치는 동안 초점을 뺏지 않는다.
  useEffect(() => {
    const row = rowRef.current
    if (!error || !row) return
    const area = row.querySelector(`[data-field="${error.field}"]`)
    const target = (area?.matches('input, select') ? area : area?.querySelector('input, select'))
      ?? area?.querySelector('[aria-pressed="true"]')
      ?? row.querySelector('.dump-catbtn')
    row.scrollIntoView?.({ block: 'nearest' })
    target?.focus({ preventScroll: true })
  }, [error])

  let line
  if (!expanded && item.kind === 'BOTH') {
    const { task, idea } = item
    const ideaIcon = getCategory(idea.category).icon
    line = (
      <HeadLine className="dump-ih dump-both" onToggle={onToggleExpand}>
        {check}
        <div className="dump-bls">
          <div className="dump-bl">
            <ExpandIcon title={title} category={task.category} expanded={false} onToggle={onToggleExpand} />
            <div className="dump-blm">
              <p className="dump-blt">
                <span className="dump-tag font-dungeon">할 일</span>
                <span className="dump-ttl font-galmuri">{task.title}</span>
              </p>
              <p className="dump-meta"><TaskMeta task={task} now={now} withCategory={false} /></p>
            </div>
          </div>
          <div className="dump-bl">
            <PixelIcon name={ideaIcon} cat={ideaIcon} size={24} className="dump-cat" />
            <div className="dump-blm">
              <p className="dump-blt">
                <span className="dump-tag font-dungeon">아이디어</span>
                <span className="dump-ttl font-galmuri">{idea.title}</span>
              </p>
              <p className="dump-meta">{ideaMeta(idea, false)}</p>
            </div>
          </div>
        </div>
        {kindToggle}
      </HeadLine>
    )
  } else if (!expanded) {
    line = (
      <HeadLine className="dump-ih" onToggle={onToggleExpand}>
        {check}
        <ExpandIcon title={title} category={itemCategory(item)} expanded={false} onToggle={onToggleExpand} />
        <div className="dump-im">
          <p className="dump-ttl font-galmuri">{title}</p>
          <p className="dump-meta">
            {item.kind === 'TASK'
              ? <TaskMeta task={item.task} now={now} withCategory />
              : ideaMeta(item.idea, true)}
          </p>
        </div>
        {kindToggle}
      </HeadLine>
    )
  } else {
    const side = item.kind === 'IDEA' ? 'idea' : 'task'
    const titleField = (
      <TitleInput
        inputRef={titleRef}
        label={side === 'idea' ? '아이디어 제목' : '할 일 제목'}
        field={`${side}.title`}
        value={item[side].title}
        onValue={(value) => onChange((current) => ({ ...current, [side]: { ...current[side], title: value } }))}
        invalid={error?.field === `${side}.title`}
        errorId={errorId}
      />
    )
    line = (
      <HeadLine className="dump-ih" onToggle={onToggleExpand}>
        {check}
        <ExpandIcon title={title} category={itemCategory(item)} expanded onToggle={onToggleExpand} />
        {item.kind === 'BOTH'
          ? <div className="dump-im dump-tf"><span className="dump-tag font-dungeon">할 일</span>{titleField}</div>
          : <div className="dump-im">{titleField}</div>}
        {kindToggle}
      </HeadLine>
    )
  }

  return (
    // 가리키기·초점은 원문 칠하기를 미리 보이기만 한다. 행의 조작은 안쪽 단추·입력 칸이 맡는다.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={rowRef}
      className={`dump-it${sep ? ' dump-sep' : ''}${expanded ? ' is-sel' : ''}`}
      style={{ '--c': highlightColor(itemCategory(item), dark) }}
      onMouseEnter={() => onHover(item.key, 'mouse')}
      onMouseLeave={() => onHover(null, 'mouse')}
      onFocus={() => onHover(item.key, 'focus')}
      onBlur={() => onHover(null, 'focus')}
    >
      {line}
      {expanded ? (
        <DumpItemEditor
          item={item}
          onChange={onChange}
          moved={moved}
          error={error}
          parentOptions={parentOptions}
          now={now}
          clock={clock}
          errorId={errorId}
        />
      ) : moved && <p className="dump-moved is-row">{MOVED_NOTICE[moved]}</p>}
    </div>
  )
}
