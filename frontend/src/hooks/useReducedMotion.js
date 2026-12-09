import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

// matchMedia가 없는 환경(jsdom 등)은 줄이지 않은 것으로 본다.
function reducedMotionQuery() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
  return window.matchMedia(QUERY)
}

// prefers-reduced-motion 실시간 감지 — 앱을 켜둔 채 OS 설정을 바꿔도 반영된다.
export default function useReducedMotion() {
  const [reduced, setReduced] = useState(() => reducedMotionQuery()?.matches ?? false)
  useEffect(() => {
    const mq = reducedMotionQuery()
    if (!mq) return undefined
    const onChange = (e) => setReduced(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}
