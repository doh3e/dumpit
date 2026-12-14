export const TOUR_SEEN_KEY = 'dumpit_help_seen'

export const TOUR_STEPS = [
  {
    id: 'hero',
    title: '하루 제목과 지금 할 일',
    body: '오늘 할 일을 한 줄로 요약하고, 먼저 할 일 하나를 맨 위에 띄워요. 큰 체크를 누르면 완료되고 코인이 쌓여요.',
    selectors: ['[data-tour="hero-area"]', '[data-testid="dashboard-hero"]'],
    preferredSide: 'below',
  },
  {
    id: 'orbit',
    title: '오늘의 궤도',
    body: '행성은 지금 시각에 떠 있고, 오늘 할 일은 마감 시각에 점으로 찍혀요.',
    selectors: ['[data-testid="dashboard-orbit"]'],
    preferredSide: 'below',
  },
  {
    id: 'tasks-calendar',
    title: '해야 할 일과 달력',
    body: '+ 태스크 추가로 할 일을 적고 탭으로 나눠 봐요. 구글 캘린더를 연결하면 달력에서 일정도 가져올 수 있어요.',
    selectors: ['[data-tour="tasks-calendar"]', '[data-testid="dashboard-tasks"]'],
    preferredSide: 'above',
  },
  {
    id: 'sidebar',
    title: '왼쪽 메뉴',
    body: '브레인덤프는 줄글을 할 일과 아이디어로 나눠 줘요. 뽀모도로 타이머는 메뉴 아래에 있어요.',
    selectors: ['[data-tour="sidebar"]', '[data-tour="menu-button"]'],
    preferredSide: 'right',
  },
]

let active = false
let pending = false
const listeners = new Set()

function notify() {
  const blocking = active || pending
  listeners.forEach((listener) => listener({ active, pending, blocking }))
}

export function isTourActive() {
  return active
}

export function isTourBlocking() {
  return active || pending
}

export function setTourActive(next) {
  const normalized = Boolean(next)
  if (active === normalized) return
  active = normalized
  notify()
}

export function setTourPending(next) {
  const normalized = Boolean(next)
  if (pending === normalized) return
  pending = normalized
  notify()
}

export function setTourState(nextActive, nextPending = pending) {
  const a = Boolean(nextActive)
  const p = Boolean(nextPending)
  if (active === a && pending === p) return
  active = a
  pending = p
  notify()
}

export function subscribeTourState(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function hasTourBeenSeen() {
  try {
    return Boolean(localStorage.getItem(TOUR_SEEN_KEY))
  } catch {
    return true
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, '1')
  } catch {
    // 스토리지 접근 불가 환경에서는 무시한다
  }
}
