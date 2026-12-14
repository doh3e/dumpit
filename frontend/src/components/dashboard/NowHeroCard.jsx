import { useEffect, useId, useRef, useState } from 'react'
import { BigCheckButton } from '../common/PixelCheckbox'
import PixelArt from '../common/PixelArt'
import useReducedMotion from '../../hooks/useReducedMotion'

const CHECK_HOLD_MS = 550

function firstLine(text) {
  if (typeof text !== 'string') return ''
  return text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? ''
}

export default function NowHeroCard({ state, task, dueText, overdue, description, nextText, onComplete }) {
  const reducedMotion = useReducedMotion()
  const labelId = useId()
  const heroRef = useRef(null)
  const titleRef = useRef(null)
  const busyRef = useRef(false)
  const mountedRef = useRef(false)
  const timerRef = useRef(null)
  const releasedRef = useRef(false)
  // 끝내는 동안은 누른 순간의 할 일을 붙잡는다 — 부모가 먼저 다음 일로 바꿔도 체크 연출이 끝날 때까지 넘기지 않는다.
  const [held, setHeld] = useState(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTimeout(timerRef.current)
    }
  }, [])

  const view = held ?? { state, task, dueText, overdue, description }
  const viewState = view.state === 'task' && !view.task ? 'empty' : view.state
  const checking = held !== null

  // 체크 버튼이 사라지거나 비활성이 되면 포커스가 body로 빠지므로 제목으로 옮긴다.
  useEffect(() => {
    if (held || !releasedRef.current) return
    releasedRef.current = false
    if (viewState === 'task') return
    const active = document.activeElement
    if (!active || active === document.body || heroRef.current?.contains(active)) titleRef.current?.focus()
  }, [held, viewState])

  async function handleComplete(event) {
    if (busyRef.current || viewState !== 'task') return
    busyRef.current = true
    const current = view.task
    const originRect = event.currentTarget.getBoundingClientRect()
    setHeld({ state: 'task', task: current, dueText: view.dueText, overdue: view.overdue, description: view.description })

    let completed = true
    try {
      await onComplete?.(current, originRect)
    } catch {
      completed = false
    }
    if (!mountedRef.current) return

    const release = () => {
      busyRef.current = false
      releasedRef.current = true
      setHeld(null)
    }
    if (!completed || reducedMotion) release()
    else timerRef.current = setTimeout(release, CHECK_HOLD_MS)
  }

  const title = viewState === 'task'
    ? view.task.title
    : viewState === 'done' ? '오늘 할 일을 다 끝냈어요' : '지금 할 일이 없어요'
  const subLine = viewState === 'task' ? firstLine(view.description) : nextText

  return (
    <section
      ref={heroRef}
      aria-labelledby={labelId}
      aria-busy={checking ? 'true' : undefined}
      className="hero-box px-frame bg-card"
    >
      <div className="min-w-0">
        <p id={labelId} className="font-galmuri text-sm font-bold text-primary">지금 할 일</p>
        <p
          ref={titleRef}
          tabIndex={-1}
          className={`mt-[6px] break-words font-galmuri text-[1.625rem] font-bold leading-[1.25] ${checking ? 'line-through text-sub' : 'text-dark'}`}
        >
          {title}
        </p>
        {viewState === 'task' && view.dueText && (
          <p className={`mt-[8px] font-dungeon text-[.9375rem] ${view.overdue ? 'text-danger' : 'text-warn'}`}>
            {view.overdue ? `${view.dueText} 마감 지남` : `${view.dueText} 마감`}
          </p>
        )}
        {subLine && <p className="mt-[6px] truncate text-sm text-sub">{subLine}</p>}
      </div>
      <div className="hero-side">
        {viewState === 'done' ? (
          <PixelArt name="finish" scale={2} />
        ) : (
          <BigCheckButton label="지금 할 일" done={checking} disabled={viewState !== 'task'} onClick={handleComplete}>
            <span className="font-galmuri text-sm font-bold text-primary">완료하기</span>
          </BigCheckButton>
        )}
      </div>
    </section>
  )
}
