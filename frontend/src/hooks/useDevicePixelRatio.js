import { useSyncExternalStore } from 'react'

// Chromium은 페이지 줌(데스크톱 0.9 포함)을 이 값에 넣는다.
export function getDevicePixelRatio() {
  return window.devicePixelRatio || 1
}

// 아이콘 수만큼 리스너를 만들지 않도록 모듈에 구독 하나만 둔다.
const listeners = new Set()
let lastDpr = 1
let resolutionQuery = null

function onPossibleChange() {
  const dpr = getDevicePixelRatio()
  if (dpr === lastDpr) return
  lastDpr = dpr
  watchResolution(dpr)
  for (const listener of listeners) listener()
}

// (resolution: Ndppx)는 그 값에서 벗어날 때 한 번만 change가 오므로 바뀔 때마다 새 값으로 다시 건다.
function watchResolution(dpr) {
  resolutionQuery?.removeEventListener('change', onPossibleChange)
  resolutionQuery = null
  if (typeof window.matchMedia !== 'function') return
  resolutionQuery = window.matchMedia(`(resolution: ${dpr}dppx)`)
  resolutionQuery.addEventListener('change', onPossibleChange)
}

function subscribe(listener) {
  listeners.add(listener)
  if (listeners.size === 1) {
    lastDpr = getDevicePixelRatio()
    watchResolution(lastDpr)
    window.addEventListener('resize', onPossibleChange)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    window.removeEventListener('resize', onPossibleChange)
    resolutionQuery?.removeEventListener('change', onPossibleChange)
    resolutionQuery = null
  }
}

export default function useDevicePixelRatio() {
  return useSyncExternalStore(subscribe, getDevicePixelRatio)
}
