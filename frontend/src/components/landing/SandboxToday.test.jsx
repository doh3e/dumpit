// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HotSpotGroup } from './HotSpot'
import SandboxToday from './SandboxToday'
import { demoTasks } from './sandboxAdapter'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../services/api', () => ({ default: api, API_BASE_URL: '' }))

// 시안의 "오늘" = 2026-09-14(월) 15:12. 실제 시계는 일부러 다른 날 밤(목 23:00)으로 둔다 —
// 체험판이 실제 시계를 읽으면 마감 글자·코인·히어로가 어긋나 테스트가 잡는다
const NOW = new Date(2026, 8, 14, 15, 12)
const WALL_CLOCK = new Date(2026, 8, 17, 23, 0)
const ALL = demoTasks(NOW)

function renderToday(picked = ALL) {
  return render(
    <HotSpotGroup>
      <SandboxToday picked={picked} now={NOW} />
    </HotSpotGroup>,
  )
}

const hero = () => screen.getByRole('region', { name: '지금 할 일' })
const heroCheck = () => screen.getByRole('button', { name: '완료하기 지금 할 일' })
const coins = () => screen.getByRole('img', { name: /^보유 코인/ })
const list = () => screen.getByRole('region', { name: /^해야 할 일/ })
const listHeading = () => within(list()).getByRole('heading')
const tab = (name) => within(screen.getByRole('group', { name: '할 일 날짜 필터' })).getByRole('button', { name })
const rowTitles = () => within(list()).queryAllByRole('checkbox').map((c) => c.getAttribute('aria-label').replace(/ 완료$/, ''))
const coinPops = () => [...document.querySelectorAll('.coin-pop')].map((el) => el.textContent)

// 히어로는 끝낸 뒤 체크 연출(550ms) 동안 그 일을 붙잡는다
async function completeHero() {
  fireEvent.click(heroCheck())
  await act(async () => {})
  act(() => { vi.advanceTimersByTime(550) })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(WALL_CLOCK)
  Object.values(api).forEach((fn) => fn.mockReset())
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('③ 오늘 하루 — 윗줄·하루 제목', () => {
  it('윗줄은 로고·에너지 85/100·코인 420이고 화면에 "AI" 글씨는 없다', () => {
    renderToday()
    expect(screen.getByRole('img', { name: '덤핏' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'AI 사용량 85/100' })).toHaveTextContent('85/100')
    expect(coins()).toHaveAccessibleName('보유 코인 420개')
    expect(coins()).toHaveTextContent(/^420$/)
    expect(screen.queryByText(/AI/)).toBeNull()
  })

  it('하루 제목은 dayTitle(데모 태스크, now)다', () => {
    renderToday()
    expect(screen.getByText('낮엔 일, 저녁엔 나를 챙기는 하루')).toHaveClass('px-highlight')
  })

  it('뽀모도로는 본문에 없다', () => {
    renderToday()
    expect(screen.queryByText(/뽀모도로|집중/)).toBeNull()
  })
})

describe('③ 히어로', () => {
  it('오늘 할 일 중 끝나지 않은 가장 이른 것이다', () => {
    renderToday()
    expect(within(hero()).getByText('발표 자료 만들기')).toBeInTheDocument()
    expect(within(hero()).getByText('18:00 마감')).toHaveClass('text-warn')
  })

  it('큰 체크 → 코인 458·+38 튀김·되돌리기 알림, 550ms 뒤 다음 할 일, 되돌리기 → 420·-38, 포커스는 히어로 체크', async () => {
    renderToday()
    fireEvent.click(heroCheck())
    await act(async () => {})

    expect(coins()).toHaveTextContent(/^458$/)
    expect(coinPops()).toEqual(['+38'])
    const undo = screen.getByRole('button', { name: '되돌리기' })
    const toast = undo.closest('.undo-toast')
    expect(toast).toHaveTextContent('"발표 자료 만들기" 완료')
    expect(screen.getByRole('status')).toHaveTextContent('"발표 자료 만들기" 완료')
    // 키보드 순서상 히어로 바로 뒤, 궤도선 앞이다
    const orbit = screen.getByRole('group', { name: '활동 시간 9시부터 22시까지' })
    expect(hero().compareDocumentPosition(toast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(toast.compareDocumentPosition(orbit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // 연출 동안은 끝낸 일을 붙잡고, 목록 행은 바로 끝냄으로 바뀐다
    expect(within(hero()).getByText('발표 자료 만들기')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '발표 자료 만들기 완료' })).toHaveAttribute('aria-checked', 'true')
    act(() => { vi.advanceTimersByTime(550) })
    expect(within(hero()).getByText('헬스장 가기')).toBeInTheDocument()
    expect(within(hero()).getByText('19:30 마감')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    expect(screen.queryByRole('button', { name: '되돌리기' })).toBeNull()
    expect(coins()).toHaveTextContent(/^420$/)
    expect(coinPops()).toEqual(['+38', '-38'])
    expect(within(hero()).getByText('발표 자료 만들기')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '발표 자료 만들기 완료' })).toHaveAttribute('aria-checked', 'false')
    expect(heroCheck()).toHaveFocus()
  })

  it('되돌리기 전에 목록에서 이미 해제했으면 코인·상태를 다시 바꾸지 않는다', async () => {
    renderToday()
    await completeHero()
    fireEvent.click(screen.getByRole('checkbox', { name: '발표 자료 만들기 완료' }))
    expect(coins()).toHaveTextContent(/^420$/)

    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    expect(coins()).toHaveTextContent(/^420$/)
    expect(coinPops().filter((t) => t === '-38')).toHaveLength(1)
    expect(screen.getByRole('checkbox', { name: '발표 자료 만들기 완료' })).toHaveAttribute('aria-checked', 'false')
  })

  it('오늘 할 일을 다 끝내면 완주 상태와 "다음은 …"을 보인다', async () => {
    renderToday()
    await completeHero()
    await completeHero()
    await completeHero()
    expect(within(hero()).getByText('오늘 할 일을 완주했어요')).toBeInTheDocument()
    expect(within(hero()).getByText('다음은 내일 10:00 팀 회의')).toBeInTheDocument()
    expect(within(hero()).queryByRole('button', { name: '완료하기 지금 할 일' })).toBeNull()
    expect(coins()).toHaveTextContent(/^534$/)
  })

  it('②에서 고르지 않은 일은 ③에 없다', () => {
    renderToday(ALL.filter((task) => task.title !== '발표 자료 만들기'))
    expect(within(hero()).getByText('헬스장 가기')).toBeInTheDocument()
    fireEvent.click(tab('전부'))
    expect(rowTitles()).not.toContain('발표 자료 만들기')
    expect(listHeading()).toHaveTextContent(/^해야 할 일 5$/)
  })
})

describe('③ 궤도선', () => {
  it('활동 시간 9~22시, 오늘 마감인 할 일만 점으로 찍고 끝낸 일은 끝냄으로 표시한다', async () => {
    renderToday()
    const orbit = screen.getByRole('group', { name: '활동 시간 9시부터 22시까지' })
    const dotNames = () => within(orbit).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(dotNames()).toEqual([
      '발표 자료 만들기, 18:00 마감, 90분 소요',
      '헬스장 가기, 19:30 마감, 60분 소요',
      '도서관 책 반납, 21:00 마감, 15분 소요',
    ])
    // 행성은 주입한 now(15:12) 자리다: (15.2 - 9) / 13
    expect(orbit.querySelector('.orbit-planet').style.left).toBe('47.7%')
    await completeHero()
    expect(dotNames()[0]).toBe('발표 자료 만들기, 18:00 마감, 90분 소요, 끝냄')
  })
})

describe('③ 목록', () => {
  it('행 체크 ↔ 해제: 코인 ±38과 튀김, 행은 줄 그어 제자리에 남고 개수만 준다', () => {
    renderToday()
    const box = () => screen.getByRole('checkbox', { name: '헬스장 가기 완료' })
    expect(listHeading()).toHaveTextContent(/^해야 할 일 3$/)

    fireEvent.click(box())
    expect(box()).toHaveAttribute('aria-checked', 'true')
    expect(coins()).toHaveTextContent(/^458$/)
    expect(coinPops()).toEqual(['+38'])
    expect(rowTitles()).toEqual(['발표 자료 만들기', '헬스장 가기', '도서관 책 반납'])
    expect(listHeading()).toHaveTextContent(/^해야 할 일 2$/)

    fireEvent.click(box())
    expect(box()).toHaveAttribute('aria-checked', 'false')
    expect(coins()).toHaveTextContent(/^420$/)
    expect(coinPops()).toEqual(['+38', '-38'])
    expect(listHeading()).toHaveTextContent(/^해야 할 일 3$/)
    // U+2212(−)는 둥근모 서브셋에 없다
    expect(document.body.textContent).not.toMatch(/−/)
  })

  it('행은 "수정"이 없고 보상은 늘 +38이다(실제 시계와 무관)', () => {
    renderToday()
    expect(screen.queryByRole('button', { name: '수정' })).toBeNull()
    expect(within(list()).getAllByRole('img', { name: '완료하면 코인 38개' })).toHaveLength(3)
  })

  it('탭 개수는 실제 대시보드 규칙(taskTabs)과 같다', () => {
    renderToday()
    expect(rowTitles()).toEqual(['발표 자료 만들기', '헬스장 가기', '도서관 책 반납'])
    fireEvent.click(tab('내일'))
    expect(tab('내일')).toHaveAttribute('aria-pressed', 'true')
    expect(listHeading()).toHaveTextContent(/^해야 할 일 1$/)
    expect(rowTitles()).toEqual(['팀 회의'])
    fireEvent.click(tab('일주일'))
    expect(listHeading()).toHaveTextContent(/^해야 할 일 5$/)
    fireEvent.click(tab('언젠가'))
    expect(rowTitles()).toEqual(['기타 배워 보기'])
    fireEvent.click(tab('전부'))
    expect(listHeading()).toHaveTextContent(/^해야 할 일 6$/)
  })

  it('마감 글자는 주입한 now 기준이다', () => {
    renderToday()
    fireEvent.click(tab('전부'))
    const dueOf = (title) => screen.getByRole('checkbox', { name: `${title} 완료` }).closest('.task-row').querySelector('.task-row-due').textContent
    expect(dueOf('발표 자료 만들기')).toBe('오늘 18:00')
    expect(dueOf('팀 회의')).toBe('내일 10:00')
    expect(dueOf('엄마 생신 선물 사기')).toBe('9/18(금) 18:00')
    expect(dueOf('기타 배워 보기')).toBe('언젠가')
  })

  it('빈 탭 문구는 실제와 같다', () => {
    renderToday(ALL.filter((task) => task.deadline != null))
    fireEvent.click(tab('언젠가'))
    expect(within(list()).getByText('이 칸엔 할 일이 없어요.')).toBeInTheDocument()
    expect(listHeading()).toHaveTextContent(/^해야 할 일 0$/)
  })
})

describe('③ 달력', () => {
  it('오늘 표시와 가상 구글 일정 4개(파란 점)를 보인다', () => {
    renderToday()
    expect(screen.getByRole('button', { name: '9월 14일, 할 일 3개' })).toHaveAttribute('aria-current', 'date')
    const eventDays = screen.getAllByRole('button', { name: /일정 1개$/ }).map((b) => b.getAttribute('aria-label'))
    expect(eventDays).toEqual(['9월 15일, 할 일 1개, 일정 1개', '9월 17일, 일정 1개', '9월 19일, 일정 1개', '9월 25일, 일정 1개'])
  })

  it('날짜를 고정하고 가져오기 → 데모 태스크가 "전부"에 더해지고 버튼은 done, 다시 가져오지 않는다', () => {
    renderToday()
    fireEvent.click(screen.getByRole('button', { name: '9월 15일, 할 일 1개, 일정 1개' }))
    const pop = screen.getByRole('group', { name: '9월 15일 일정' })
    fireEvent.click(within(pop).getByRole('button', { name: '+ 태스크로 가져오기' }))

    const done = within(pop).getByRole('button', { name: '태스크로 가져왔어요' })
    expect(done).toBeDisabled()
    fireEvent.click(done)
    expect(screen.getByRole('status')).toHaveTextContent('"치과 정기 검진" 태스크로 가져왔어요')

    fireEvent.click(tab('전부'))
    expect(listHeading()).toHaveTextContent(/^해야 할 일 7$/)
    expect(rowTitles().filter((t) => t === '치과 정기 검진')).toHaveLength(1)
    const row = screen.getByRole('checkbox', { name: '치과 정기 검진 완료' }).closest('.task-row')
    expect(row).toHaveTextContent('건강 · 30분 소요 · 구글 캘린더')
    expect(row.querySelector('.task-row-due')).toHaveTextContent('내일 15:30')
    expect(within(row).getByRole('img', { name: '완료하면 코인 38개' })).toBeInTheDocument()

    fireEvent.click(tab('내일'))
    expect(rowTitles()).toEqual(['팀 회의', '치과 정기 검진'])
    expect(screen.getByRole('button', { name: '9월 15일, 할 일 2개, 일정 1개' })).toBeInTheDocument()
  })

  it('다시 그리기 전 같은 틱의 연타도 하나만 더한다', () => {
    renderToday()
    fireEvent.click(screen.getByRole('button', { name: '9월 17일, 일정 1개' }))
    const button = screen.getByRole('button', { name: '+ 태스크로 가져오기' })
    act(() => {
      button.click()
      button.click()
    })
    fireEvent.click(tab('전부'))
    expect(rowTitles().filter((t) => t === '동아리 정기 모임')).toHaveLength(1)
    expect(listHeading()).toHaveTextContent(/^해야 할 일 7$/)
  })
})

describe('③ 번호 칸 3~7', () => {
  const COPY = [
    [3, '하루 제목', '오늘 할 일들의 모양을 한 줄로 요약해요.'],
    [4, '완료 체크', '누르면 끝나요. 코인이 쌓이고 다음 할 일이 올라와요. 아래 목록 체크도 똑같아요.'],
    [5, '오늘의 궤도', '행성이 지금 시각에 떠 있고, 오늘 할 일은 마감 시각에 점으로 찍혀요.'],
    [6, '탭', '오늘·내일·일주일·언젠가로 나눠 봐요. 마감 없는 일은 언젠가에.'],
    [7, '달력', '구글 캘린더 일정이 파란 점으로 보여요. 날짜를 눌러 일정을 태스크로 가져올 수 있어요.'],
  ]

  it.each(COPY)('번호 %i(%s) 말풍선은 시안 문구다', (n, title, text) => {
    renderToday()
    const hot = screen.getByRole('button', { name: `설명 ${n}: ${title}` })
    fireEvent.click(hot)
    const tip = document.getElementById(hot.getAttribute('aria-controls'))
    expect(tip).toHaveTextContent(text)
    expect(tip.textContent).not.toContain('!')
  })
})

describe('③ API', () => {
  it('완료·되돌리기·목록·탭·가져오기를 해도 API를 한 번도 부르지 않는다', async () => {
    renderToday()
    await completeHero()
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '도서관 책 반납 완료' }))
    fireEvent.click(tab('일주일'))
    fireEvent.click(screen.getByRole('button', { name: '9월 17일, 일정 1개' }))
    fireEvent.click(screen.getByRole('button', { name: '+ 태스크로 가져오기' }))
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled()
  })
})
