import { useId } from 'react'
import DeadlineModeField from '../DeadlineModeField'
import PixelIcon from '../common/PixelIcon'
import PixelMark from '../common/PixelMark'
import { getCategory, TASK_CATEGORIES } from '../../constants/categories'
import { MOVED_NOTICE } from '../../utils/dumpFlow'
import {
  MAX_IDEA_CONTENT_LENGTH,
  MAX_TASK_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  withDeadlineMode,
} from '../../utils/dumpItems'

const DEADLINE_MODES = ['TODAY', 'NONE', 'CUSTOM']

// 칸 아래에 붙일 수 있는 서버 검증 칸(DUMP_ITEM_INVALID.field). 그 밖(key·kind, 지금 종류에 없는 칸)은 편집 칸 맨 위에 둔다.
const TASK_FIELDS = ['task.title', 'task.deadline', 'task.estimatedMinutes', 'task.description', 'task.category']
const IDEA_FIELDS = ['idea.title', 'idea.content', 'idea.category', 'idea.parentKey']

const pad = (value) => String(value).padStart(2, '0')
const toInputValue = (deadline) => (deadline ? deadline.slice(0, 16) : '')
const localMinute = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  + `T${pad(date.getHours())}:${pad(date.getMinutes())}`

function placedFields(kind) {
  if (kind === 'TASK') return TASK_FIELDS
  if (kind === 'IDEA') return IDEA_FIELDS
  return [...TASK_FIELDS, ...IDEA_FIELDS]
}

/**
 * 7칸 카테고리(루틴 제외, 결정 7). 고른 칸은 카드 바탕 + 계단 테두리, 옆에 이름.
 * 둘 다는 카테고리 칸이 둘이라 "할 일 카테고리"·"아이디어 카테고리"로 이름을 가른다(name).
 */
function CategoryField({ labelId, name, value, onPick }) {
  return (
    <>
      <span role="group" aria-labelledby={name ? undefined : labelId} aria-label={name} className="dump-cats">
        {TASK_CATEGORIES.map((category) => (
          <button
            key={category.value}
            type="button"
            aria-label={category.label}
            title={category.label}
            aria-pressed={value === category.value}
            onClick={() => onPick(category.value)}
            className="px-hit"
          >
            <PixelIcon name={category.icon} cat={category.icon} size={24} />
          </button>
        ))}
      </span>
      <span className="dump-cl">{getCategory(value).label}</span>
    </>
  )
}

function FieldError({ id, message, wide = false }) {
  if (!message) return null
  return <p id={id} role="alert" className={`dump-err${wide ? ' is-wide' : ''}`}>{message}</p>
}

/** 펼친 묶음의 제목 칸. 홑 종류는 행 머리줄이, 둘 다의 아이디어 묶음은 편집 칸이 그린다. */
export function TitleInput({ label, field, value, onValue, invalid, errorId, inputRef }) {
  return (
    <input
      ref={inputRef}
      type="text"
      aria-label={label}
      data-field={field}
      value={value}
      maxLength={MAX_TITLE_LENGTH}
      onChange={(event) => onValue(event.target.value)}
      aria-invalid={invalid ? 'true' : undefined}
      aria-describedby={invalid ? errorId : undefined}
      className="dump-fld dump-ttlf px-frame font-galmuri"
    />
  )
}

function TaskFields({ task, setTask, changeMode, now, errorOf, ids, categoryName }) {
  const changeMinutes = (raw) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4)
    setTask({ estimatedMinutes: digits === '' ? null : Number(digits) })
  }
  return (
    <>
      <span className="dump-el">마감</span>
      <div className="dump-ev" data-field="task.deadline">
        <DeadlineModeField
          variant="strip"
          modes={DEADLINE_MODES}
          mode={task.deadlineMode}
          onModeChange={changeMode}
          deadline={toInputValue(task.deadline)}
          onDeadlineChange={(event) => setTask({ deadline: event.target.value ? `${event.target.value}:00` : null })}
          minDeadline={localMinute(now)}
        />
      </div>
      <FieldError id={ids.error} message={errorOf('task.deadline')} />

      <label htmlFor={ids.minutes} className="dump-el">예상 시간</label>
      <div className="dump-ev" data-field="task.estimatedMinutes">
        <input
          id={ids.minutes}
          type="text"
          inputMode="numeric"
          placeholder="—"
          value={task.estimatedMinutes ?? ''}
          onChange={(event) => changeMinutes(event.target.value)}
          aria-invalid={errorOf('task.estimatedMinutes') ? 'true' : undefined}
          className="dump-fld dump-fld-num px-frame font-dungeon"
        />
        <span className="dump-unit">분</span>
      </div>
      <FieldError id={ids.error} message={errorOf('task.estimatedMinutes')} />

      <label htmlFor={ids.description} className="dump-el">설명</label>
      <div className="dump-ev" data-field="task.description">
        <input
          id={ids.description}
          type="text"
          placeholder="설명 (선택)"
          value={task.description ?? ''}
          maxLength={MAX_TASK_DESCRIPTION_LENGTH}
          onChange={(event) => setTask({ description: event.target.value })}
          aria-invalid={errorOf('task.description') ? 'true' : undefined}
          className="dump-fld dump-fld-grow px-frame"
        />
      </div>
      <FieldError id={ids.error} message={errorOf('task.description')} />

      <span id={ids.taskCategory} className="dump-el">카테고리</span>
      <div className="dump-ev" data-field="task.category">
        <CategoryField
          labelId={ids.taskCategory}
          name={categoryName}
          value={task.category}
          onPick={(category) => setTask({ category })}
        />
      </div>
      <FieldError id={ids.error} message={errorOf('task.category')} />
    </>
  )
}

function IdeaFields({ idea, setIdea, parentOptions, errorOf, ids, categoryName }) {
  return (
    <>
      <label htmlFor={ids.content} className="dump-el">내용</label>
      <div className="dump-ev" data-field="idea.content">
        <input
          id={ids.content}
          type="text"
          placeholder="내용 (선택)"
          value={idea.content}
          maxLength={MAX_IDEA_CONTENT_LENGTH}
          onChange={(event) => setIdea({ content: event.target.value })}
          aria-invalid={errorOf('idea.content') ? 'true' : undefined}
          className="dump-fld dump-fld-grow px-frame"
        />
      </div>
      <FieldError id={ids.error} message={errorOf('idea.content')} />

      <span id={ids.ideaCategory} className="dump-el">카테고리</span>
      <div className="dump-ev" data-field="idea.category">
        <CategoryField
          labelId={ids.ideaCategory}
          name={categoryName}
          value={idea.category}
          onPick={(category) => setIdea({ category })}
        />
      </div>
      <FieldError id={ids.error} message={errorOf('idea.category')} />

      <label htmlFor={ids.parent} className="dump-el">머리글</label>
      <div className="dump-ev" data-field="idea.parentKey">
        <span className="dump-selwrap">
          <select
            id={ids.parent}
            value={idea.parentKey ?? ''}
            onChange={(event) => setIdea({ parentKey: event.target.value || null })}
            className="dump-fld dump-fld-sel px-frame"
          >
            <option value="">없음</option>
            {parentOptions.map((option) => (
              <option key={option.key} value={option.key}>{option.title}</option>
            ))}
          </select>
          <PixelMark name="chevron" size={12} />
        </span>
      </div>
      <FieldError id={ids.error} message={errorOf('idea.parentKey')} />
    </>
  )
}

/**
 * 펼친 항목의 편집 칸(시안 A3·A3-2·A4). 둘 다는 할 일 칸 → 점선 → [아이디어 꼬리표 + 제목 칸] → 아이디어 칸이다.
 * @param {{ item: object, onChange: (update: (item: object) => object) => void, moved: string|null,
 *   error: { field: string, message: string }|null, parentOptions: { key: string, title: string }[], now: Date,
 *   clock: () => Date, errorId: string }} props now는 이번 그림의 시각, clock은 누른 때의 시각(useDumpFlow 시계)이다.
 */
export default function DumpItemEditor({ item, onChange, moved, error, parentOptions, now, clock, errorId }) {
  const base = useId()
  const ids = {
    error: errorId,
    minutes: `${base}-min`,
    description: `${base}-desc`,
    taskCategory: `${base}-tcat`,
    content: `${base}-content`,
    ideaCategory: `${base}-icat`,
    parent: `${base}-parent`,
  }
  const errorOf = (field) => (error?.field === field ? error.message : null)
  const topError = error && !placedFields(item.kind).includes(error.field) ? error.message : null
  const setTask = (patch) => onChange((current) => ({ ...current, task: { ...current.task, ...patch } }))
  const setIdea = (patch) => onChange((current) => ({ ...current, idea: { ...current.idea, ...patch } }))
  const changeMode = (mode) => onChange((current) => ({ ...current, task: withDeadlineMode(current.task, mode, clock()) }))
  const notice = moved ? <p className="dump-moved">{MOVED_NOTICE[moved]}</p> : null
  const headTitleError = item.kind === 'IDEA' ? errorOf('idea.title') : errorOf('task.title')

  if (item.kind !== 'BOTH') {
    return (
      <div className="dump-ed">
        {notice}
        <FieldError id={ids.error} message={topError ?? headTitleError} wide />
        {item.kind === 'TASK'
          ? <TaskFields task={item.task} setTask={setTask} changeMode={changeMode} now={now} errorOf={errorOf} ids={ids} />
          : <IdeaFields idea={item.idea} setIdea={setIdea} parentOptions={parentOptions} errorOf={errorOf} ids={ids} />}
      </div>
    )
  }

  const { icon } = getCategory(item.idea.category)
  const ideaTitleError = errorOf('idea.title')
  return (
    <>
      <div className="dump-ed">
        {notice}
        <FieldError id={ids.error} message={topError ?? headTitleError} wide />
        <TaskFields
          task={item.task}
          setTask={setTask}
          changeMode={changeMode}
          now={now}
          errorOf={errorOf}
          ids={ids}
          categoryName="할 일 카테고리"
        />
      </div>
      <div className="dump-ih dump-ih-sub">
        <span />
        <PixelIcon name={icon} cat={icon} size={24} className="dump-cat" />
        <div className="dump-im dump-tf">
          <span className="dump-tag font-dungeon">아이디어</span>
          <TitleInput
            label="아이디어 제목"
            field="idea.title"
            value={item.idea.title}
            onValue={(title) => setIdea({ title })}
            invalid={Boolean(ideaTitleError)}
            errorId={ids.error}
          />
        </div>
      </div>
      <div className="dump-ed">
        <FieldError id={ids.error} message={ideaTitleError} wide />
        <IdeaFields
          idea={item.idea}
          setIdea={setIdea}
          parentOptions={parentOptions}
          errorOf={errorOf}
          ids={ids}
          categoryName="아이디어 카테고리"
        />
      </div>
    </>
  )
}
