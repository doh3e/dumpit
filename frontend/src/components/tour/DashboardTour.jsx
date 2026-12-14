import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TOUR_STEPS } from './tourState'

const SPOT_PAD = 4
const BUBBLE_GAP = 14
const VIEWPORT_MARGIN = 12
const DEFAULT_BUBBLE_W = 352
const DEFAULT_BUBBLE_H = 180

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function findVisibleTarget(selectors) {
  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      return { el, rect }
    }
  }
  // jsdom 등 레이아웃 엔진이 없는 테스트 환경에서는 첫 번째 일치 요소를 반환한다
  for (const selector of selectors) {
    const el = document.querySelector(selector)
    if (el) return { el, rect: el.getBoundingClientRect() }
  }
  return { el: null, rect: null }
}

function computeLayout(rect, preferredSide, bubbleW, bubbleH) {
  const vw = window.innerWidth || 1280
  const vh = window.innerHeight || 800
  const width = Math.min(bubbleW || DEFAULT_BUBBLE_W, vw - VIEWPORT_MARGIN * 2)
  const height = bubbleH || DEFAULT_BUBBLE_H

  if (!rect || (rect.width === 0 && rect.height === 0)) {
    return {
      spot: null,
      bubbleStyle: {
        left: `${Math.round((vw - width) / 2)}px`,
        top: `${Math.round((vh - height) / 2)}px`,
      },
      tail: null,
    }
  }

  const x0 = clamp(Math.round(rect.left - SPOT_PAD), 2, vw - 2)
  const y0 = clamp(Math.round(rect.top - SPOT_PAD), 2, vh - 2)
  const x1 = clamp(Math.round(rect.right + SPOT_PAD), x0 + 4, vw - 2)
  const y1 = clamp(Math.round(rect.bottom + SPOT_PAD), y0 + 4, vh - 2)
  const spot = { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }
  const targetCenterX = (x0 + x1) / 2
  const targetCenterY = (y0 + y1) / 2

  const canPlace = {
    below: y1 + BUBBLE_GAP + height <= vh - VIEWPORT_MARGIN,
    above: y0 - BUBBLE_GAP - height >= VIEWPORT_MARGIN,
    right: x1 + BUBBLE_GAP + width <= vw - VIEWPORT_MARGIN,
    left: x0 - BUBBLE_GAP - width >= VIEWPORT_MARGIN,
  }

  const order = preferredSide === 'right'
    ? ['right', 'below', 'above', 'left']
    : preferredSide === 'above'
      ? ['above', 'below', 'right', 'left']
      : ['below', 'above', 'right', 'left']

  const side = order.find((candidate) => canPlace[candidate]) || order[0]

  let left
  let top
  let tailDir
  let tailOffset

  if (side === 'below') {
    left = clamp(Math.round(targetCenterX - width / 2), VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
    top = clamp(Math.round(y1 + BUBBLE_GAP), VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN)
    tailDir = 'up'
    tailOffset = clamp(Math.round(targetCenterX - left - 6), 16, width - 28)
  } else if (side === 'above') {
    left = clamp(Math.round(targetCenterX - width / 2), VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
    top = clamp(Math.round(y0 - BUBBLE_GAP - height), VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN)
    tailDir = 'down'
    tailOffset = clamp(Math.round(targetCenterX - left - 6), 16, width - 28)
  } else if (side === 'right') {
    left = clamp(Math.round(x1 + BUBBLE_GAP), VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
    top = clamp(Math.round(y0 + 12), VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN)
    tailDir = 'left'
    tailOffset = clamp(Math.round(targetCenterY - top - 6), 16, height - 28)
  } else {
    left = clamp(Math.round(x0 - BUBBLE_GAP - width), VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
    top = clamp(Math.round(y0 + 12), VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN)
    tailDir = 'right'
    tailOffset = clamp(Math.round(targetCenterY - top - 6), 16, height - 28)
  }

  const tailStyle = tailDir === 'up' || tailDir === 'down'
    ? { left: `${tailOffset}px` }
    : { top: `${tailOffset}px` }

  return {
    spot,
    bubbleStyle: { left: `${left}px`, top: `${top}px` },
    tail: { dir: tailDir, style: tailStyle },
  }
}

export default function DashboardTour({ open, onFinish, onSkip }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [layout, setLayout] = useState({ spot: null, bubbleStyle: {}, tail: null })
  const bubbleRef = useRef(null)
  const primaryBtnRef = useRef(null)
  const skipBtnRef = useRef(null)
  const previousFocusRef = useRef(null)
  const descId = useId()

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0]
  const isLast = stepIndex === TOUR_STEPS.length - 1

  const handleFinish = useCallback(() => {
    onFinish?.()
  }, [onFinish])

  const handleSkip = useCallback(() => {
    onSkip?.()
  }, [onSkip])

  const handleNext = useCallback(() => {
    if (isLast) {
      handleFinish()
    } else {
      setStepIndex((prev) => Math.min(prev + 1, TOUR_STEPS.length - 1))
    }
  }, [isLast, handleFinish])

  // 열릴 때 첫 단계로 초기화 및 기존 초점 저장/복원
  useEffect(() => {
    if (!open) return undefined
    setStepIndex(0)
    previousFocusRef.current = document.activeElement
    return () => {
      previousFocusRef.current?.focus?.()
    }
  }, [open])

  // 단계 전환 시 대상 요소 스크롤 및 위치 계산
  const measure = useCallback(() => {
    if (!open) return
    const { rect } = findVisibleTarget(step.selectors)
    const bubbleRect = bubbleRef.current?.getBoundingClientRect()
    const bw = bubbleRect?.width || DEFAULT_BUBBLE_W
    const bh = bubbleRect?.height || DEFAULT_BUBBLE_H
    setLayout(computeLayout(rect, step.preferredSide, bw, bh))
  }, [open, step])

  useLayoutEffect(() => {
    if (!open) return undefined
    const { el, rect } = findVisibleTarget(step.selectors)
    if (el && rect && (rect.width > 0 || rect.height > 0)) {
      const vh = window.innerHeight || 800
      if (rect.top < 0 || rect.bottom > vh) {
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      }
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, step, measure])

  // 말풍선 안으로 초점 이동
  useEffect(() => {
    if (!open) return
    primaryBtnRef.current?.focus()
  }, [open, stepIndex])

  // 포커스 트랩 + Enter/Escape 키보드 조작
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleSkip()
        return
      }
      if (e.key === 'Enter') {
        if (document.activeElement === skipBtnRef.current) return
        e.preventDefault()
        handleNext()
        return
      }
      if (e.key === 'Tab') {
        const container = bubbleRef.current
        if (!container) return
        const focusables = [...container.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        if (focusables.length === 0) {
          e.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, handleNext, handleSkip])

  if (!open) return null

  return createPortal(
    <>
      {/* 덮개 클릭은 실수 종료를 막기 위해 닫히지 않는다 */}
      <div
        data-testid="tour-backdrop"
        aria-hidden="true"
        className={`px-tour-backdrop ${layout.spot ? '' : 'px-tour-backdrop-dim'}`.trim()}
      />

      {layout.spot && (
        <div
          data-testid="tour-spotlight"
          aria-hidden="true"
          className="px-tour-spot"
          style={{
            left: `${layout.spot.left}px`,
            top: `${layout.spot.top}px`,
            width: `${layout.spot.width}px`,
            height: `${layout.spot.height}px`,
          }}
        />
      )}

      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-label={`화면 둘러보기 ${stepIndex + 1} / ${TOUR_STEPS.length}`}
        aria-describedby={descId}
        className="px-pop px-tour-bubble"
        style={layout.bubbleStyle}
      >
        <div className="flex items-baseline justify-between gap-2.5">
          <h2 className="font-galmuri text-base font-bold text-dark">{step.title}</h2>
          <span className="font-dungeon text-xs text-sub whitespace-nowrap">
            {stepIndex + 1} / {TOUR_STEPS.length}
          </span>
        </div>

        <p id={descId} className="mt-1.5 text-[0.90625rem] leading-relaxed text-dark">
          {step.body}
        </p>

        <div className="mt-3.5 flex items-center gap-2">
          {isLast ? (
            <span className="text-xs text-sub">다시 보기: 도움말</span>
          ) : (
            <button
              ref={skipBtnRef}
              type="button"
              onClick={handleSkip}
              className="px-tbtn !pl-0"
            >
              건너뛰기
            </button>
          )}
          <span className="flex-1" />
          <button
            ref={primaryBtnRef}
            type="button"
            onClick={handleNext}
            className="px-btn !min-h-[40px] !px-5"
          >
            {isLast ? '시작하기' : '다음'}
          </button>
        </div>

        {layout.tail && (
          <i
            aria-hidden="true"
            className={`px-tour-tail px-tour-tail-${layout.tail.dir}`}
            style={layout.tail.style}
          />
        )}
      </div>
    </>,
    document.body,
  )
}
