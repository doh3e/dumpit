import { useEffect, useRef } from 'react'

/**
 * 창 focus, 화면 재표시, 보이는 동안의 주기(intervalMs)마다 refetch()를 부른다.
 * 자동 신호만 minGapMs 최소 간격으로 묶는다. 명시적 갱신(첫 로드, 변경 후 재조회)은
 * 호출자가 refetch를 직접 불러야 하며 이 훅을 거치지 않는다.
 * 최신 refetch를 ref로 쓰므로 useCallback이 필요 없다. enabled=false면 아무것도 걸지 않는다.
 */
export default function useLiveRefresh(refetch, { intervalMs = 60000, minGapMs = 5000, enabled = true } = {}) {
  const refetchRef = useRef(refetch)
  useEffect(() => { refetchRef.current = refetch })

  useEffect(() => {
    if (!enabled) return undefined
    let lastRun = -Infinity
    const run = () => {
      const now = Date.now()
      if (now - lastRun < minGapMs) return
      lastRun = now
      // 자동 갱신 실패는 조용히 넘긴다. 화면의 토스트·상태는 각 refetch가 정한다.
      Promise.resolve(refetchRef.current?.()).catch(() => {})
    }
    const onFocus = () => run()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') run()
    }
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') run()
    }, intervalMs)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs, minGapMs])
}

/**
 * 늦게 도착한 자동 갱신 응답을 버리기 위한 판정기.
 * 화면은 사용자 변경 요청의 앞뒤로 bump()를 부르고, 자동 갱신을 시작할 때 token = begin()을 받아
 * 응답이 오면 isStale(token)이 참일 때 반영하지 않는다. 첫 로드와 직접 부른 갱신은 거르지 않는다.
 */
export function createMutationGuard() {
  let seq = 0
  return {
    begin: () => seq,
    bump: () => { seq += 1 },
    isStale: (token) => token !== seq,
  }
}
