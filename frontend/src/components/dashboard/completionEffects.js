// 완료 연출(PixelBurst·CoinPop)의 자리와 되돌린 뒤 포커스 — 대시보드와 랜딩 체험판이 같이 쓴다

export function centerOf(rect) {
  if (!rect) return null
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

// 키보드로 누른 click은 clientX/Y가 0이라 누른 칸의 가운데를 쓴다.
export function originOf(event) {
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  if (rect) return centerOf(rect)
  return event?.clientX != null ? { x: event.clientX, y: event.clientY } : null
}

// 되돌린 뒤 알림이 사라지면 포커스가 body로 빠진다 — 다시 그린 히어로의 체크로 돌려보낸다(사용자가 다른 곳으로 옮겼으면 두기).
export function returnFocusToHero(hero) {
  const active = document.activeElement
  if (!hero || (active && active !== document.body && !hero.contains(active))) return
  const check = hero.querySelector('button')
  if (check && !check.disabled) check.focus()
  else hero.querySelector('[tabindex="-1"]')?.focus()
}
