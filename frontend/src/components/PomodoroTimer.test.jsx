// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import PomodoroTimer from './PomodoroTimer'

// 타이머만 검증한다 — 서버 호출·코인 갱신은 이 테스트의 관심사가 아니다
vi.mock('../services/api', () => ({
  default: { post: vi.fn().mockResolvedValue({ data: { coins: 1 } }) },
}))
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ refreshCoins: vi.fn() }),
}))

const elapsed = () => screen.getByTestId('pomodoro-elapsed').textContent
const timerLabel = () => screen.getByRole('timer').getAttribute('aria-label')

/** 가짜 타이머로 시간을 흘린다 — 상태 갱신과 대기 중인 프라미스를 함께 정리 */
async function advance(ms) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

async function click(name) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
}

describe('PomodoroTimer', () => {
  beforeEach(() => {
    localStorage.clear()
    // 집중 1분 / 휴식 1분 / 2세트 — 전환을 빨리 통과시키기 위한 값
    localStorage.setItem('dumpit_pomodoro_focus', '1')
    localStorage.setItem('dumpit_pomodoro_break', '1')
    localStorage.setItem('dumpit_pomodoro_sets', '2')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    cleanup()
    delete window.dumpitDesktop
  })

  describe('카운트다운', () => {
    it('집중 중에는 1초마다 지난 시간이 늘고 남은 시간이 준다', async () => {
      render(<PomodoroTimer />)
      expect(elapsed()).toBe('00:00')
      expect(timerLabel()).toBe('집중 남은 시간 1분 0초')

      await click('시작')
      await advance(1000)
      expect(elapsed()).toBe('00:01')
      await advance(1000)
      expect(elapsed()).toBe('00:02')
      await advance(1000)

      expect(elapsed()).toBe('00:03')
      expect(timerLabel()).toBe('집중 남은 시간 0분 57초')
    })

    /**
     * 회귀 방지: 페이즈 전환은 setRunning(false) 직후 setRunning(true)를 같은 배치에서 실행해
     * running의 최종값이 변하지 않는다. 카운트다운 effect가 running에만 의존하면 재실행되지 않고,
     * 인터벌은 이미 정리된 뒤라 타이머가 멈춘 채로 남는다.
     */
    it('집중 → 휴식으로 넘어간 뒤에도 계속 흐른다', async () => {
      render(<PomodoroTimer />)

      await click('시작')
      await advance(60_000)

      expect(elapsed()).toBe('00:00')
      expect(timerLabel()).toBe('휴식 남은 시간 1분 0초')

      await advance(5000)

      expect(elapsed()).toBe('00:05') // 멈춰 있으면 00:00 그대로다
      expect(timerLabel()).toBe('휴식 남은 시간 0분 55초')
    })

    it('휴식 → 집중으로 넘어간 뒤에도 계속 흐른다', async () => {
      render(<PomodoroTimer />)

      await click('시작')
      await advance(60_000)
      await advance(60_000)

      expect(elapsed()).toBe('00:00')
      expect(timerLabel()).toBe('집중 남은 시간 1분 0초')

      await advance(5000)

      expect(elapsed()).toBe('00:05')
    })

    it('일시정지하면 멈추고 재개하면 이어간다', async () => {
      render(<PomodoroTimer />)

      await click('시작')
      await advance(3000)
      await click('일시정지')

      const paused = elapsed()
      await advance(5000)
      expect(elapsed()).toBe(paused)

      await click('시작')
      await advance(2000)
      expect(elapsed()).toBe('00:05')
      expect(timerLabel()).toBe('집중 남은 시간 0분 55초')
    })

    it('세트 1이면 휴식 후 자동으로 다음 집중을 시작하지 않는다', async () => {
      localStorage.setItem('dumpit_pomodoro_sets', '1')
      render(<PomodoroTimer />)

      await click('시작')
      await advance(60_000) // 집중 끝 → 휴식(세트 1도 휴식은 있다)
      await advance(60_000)

      expect(elapsed()).toBe('00:00')
      expect(screen.getByRole('button', { name: '시작' })).toBeTruthy()

      await advance(5000)
      expect(elapsed()).toBe('00:00') // 멈춰 있어야 정상
    })

    it('2세트는 휴식을 거쳐 두 번째 집중 뒤 휴식 없이 끝나고 완료 세트를 알린다', async () => {
      render(<PomodoroTimer />)

      await click('시작')
      await advance(60_000)
      expect(screen.getByText('BREAK 1/2')).toBeInTheDocument()
      await advance(60_000)
      expect(screen.getByText('FOCUS 2/2')).toBeInTheDocument()
      await advance(60_000)

      expect(screen.getByText('2세트 완료')).toBeInTheDocument()
      expect(screen.getByText('오늘 집중 2번')).toBeInTheDocument()
      expect(screen.getByText('FOCUS 1/2')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '시작' })).toBeTruthy()
      await advance(5000)
      expect(elapsed()).toBe('00:00')
    })
  })

  describe('사이드바 플레이어', () => {
    it('재생 버튼은 --pomo-focus 채움, 휴식 진행선은 --pomo-break-line', async () => {
      render(<PomodoroTimer />)

      const play = { background: 'var(--pomo-focus)', color: 'var(--on-pomo-focus)' }
      expect(screen.getByRole('button', { name: '시작' })).toHaveStyle(play)
      expect(screen.getByTestId('pomodoro-fill')).toHaveStyle({ background: 'var(--pomo-focus)' })
      expect(screen.getByTestId('pomodoro-knob')).toHaveStyle({ background: 'var(--pomo-focus)' })

      await click('시작')
      await advance(30_000)
      expect(screen.getByRole('button', { name: '일시정지' })).toHaveStyle(play)
      expect(screen.getByTestId('pomodoro-fill')).toHaveStyle({ width: '50%' })
      expect(screen.getByTestId('pomodoro-knob')).toHaveStyle({ left: '50%' })

      await advance(30_000)
      expect(screen.getByTestId('pomodoro-fill')).toHaveStyle({ background: 'var(--pomo-break-line)' })
      expect(screen.getByTestId('pomodoro-knob')).toHaveStyle({ background: 'var(--pomo-break-line)' })
      expect(screen.getByRole('button', { name: '일시정지' })).toHaveStyle(play)

      await click('일시정지')
      expect(screen.getByRole('button', { name: '시작' })).toHaveStyle(play)
    })

    it('데스크톱 페이로드가 --on-pomo-break를 breakOn, --pomo-break-line을 breakLine으로 보낸다', async () => {
      document.documentElement.style.setProperty('--on-pomo-break', '#FFFBF0')
      document.documentElement.style.setProperty('--pomo-break-line', '#932B20')
      const updatePomodoroState = vi.fn()
      window.dumpitDesktop = { updatePomodoroState }
      render(<PomodoroTimer />)

      try {
        const payload = updatePomodoroState.mock.calls.find(([state]) => state.active)?.[0]
        expect(Object.keys(payload.colors)).toEqual([
          'focus', 'break', 'breakOn', 'breakLine', 'ring', 'soft', 'bg', 'card', 'fg', 'sub', 'line', 'edge',
          'chip', 'shadowSm', 'onAccent', 'onFocus', 'accentText', 'pxLine',
        ])
        expect(payload.colors.breakOn).toBe('#FFFBF0')
        expect(payload.colors.breakLine).toBe('#932B20')

        await click('시작')
        await advance(60_000)

        expect(screen.getByTestId('pomodoro-fill')).toHaveStyle({ background: 'var(--pomo-break-line)' })
      } finally {
        document.documentElement.style.removeProperty('--on-pomo-break')
        document.documentElement.style.removeProperty('--pomo-break-line')
      }
    })

    it('데스크톱 페이로드에 위젯 창용 상태와 해석된 색을 담는다', async () => {
      localStorage.setItem('dumpit_pomodoro_focus', '25')
      localStorage.setItem('dumpit_pomodoro_sets', '1')
      const root = document.documentElement
      root.style.setProperty('--on-pomo-focus', '#FFFFFF')
      root.style.setProperty('--accent-text', '#112233')
      root.style.setProperty('--px-line', '#445566')
      const updatePomodoroState = vi.fn()
      window.dumpitDesktop = { updatePomodoroState }
      render(<PomodoroTimer />)

      try {
        const last = () => updatePomodoroState.mock.calls.map(([s]) => s).filter((s) => s.active).at(-1)
        expect(last()).toMatchObject({
          modeLabel: 'FOCUS 1/1', elapsed: '00:00', total: '25:00', idle: true, completedCount: 0,
        })
        expect(last().colors.onFocus).toBe('rgb(255, 255, 255)')
        expect(last().colors.accentText).toBe('rgb(17, 34, 51)')
        expect(last().colors.pxLine).toBe('rgb(68, 85, 102)')

        await click('시작')
        await advance(2000)
        expect(last()).toMatchObject({ idle: false, elapsed: '00:02' })
      } finally {
        root.style.removeProperty('--on-pomo-focus')
        root.style.removeProperty('--accent-text')
        root.style.removeProperty('--px-line')
      }
    })

    it('openSettings 명령은 설정 칸을 연다', async () => {
      let handler
      window.dumpitDesktop = {
        updatePomodoroState: vi.fn(),
        onPomodoroCommand: (fn) => { handler = fn; return () => {} },
      }
      render(<PomodoroTimer />)
      const btn = screen.getByRole('button', { name: '뽀모도로 설정' })
      expect(btn).toHaveAttribute('aria-expanded', 'false')

      await act(async () => { handler('openSettings') })
      expect(btn).toHaveAttribute('aria-expanded', 'true')
      await advance(16)
      expect(btn).toHaveFocus()
    })

    it('테마·스킨이 그대로면 타이머가 흘러도 색 프로브를 다시 풀지 않는다', async () => {
      const updatePomodoroState = vi.fn()
      window.dumpitDesktop = { updatePomodoroState }
      document.documentElement.style.setProperty('--px-line', '#445566')
      const spy = vi.spyOn(window, 'getComputedStyle')
      const probeCalls = () => spy.mock.calls.filter(([el]) => !el.isConnected).length
      render(<PomodoroTimer />)
      try {
        const first = probeCalls()
        expect(first).toBeGreaterThan(0)

        await click('시작')
        await advance(3000)
        expect(updatePomodoroState.mock.calls.filter(([s]) => s.active).length).toBeGreaterThanOrEqual(3)
        expect(probeCalls()).toBe(first)

        await act(async () => { document.documentElement.dataset.contrast = 'high' })
        expect(probeCalls()).toBeGreaterThan(first)
      } finally {
        delete document.documentElement.dataset.contrast
        document.documentElement.style.removeProperty('--px-line')
        spy.mockRestore()
      }
    })

    it('대기 중 고대비를 바꾸면 데스크톱 위젯에 바뀐 색을 다시 보낸다', async () => {
      const root = document.documentElement
      root.style.setProperty('--on-pomo-break', '#B53528')
      const updatePomodoroState = vi.fn()
      window.dumpitDesktop = { updatePomodoroState }
      render(<PomodoroTimer />)

      try {
        updatePomodoroState.mockClear()
        await act(async () => {
          root.style.setProperty('--on-pomo-break', '#FFFBF0')
          root.dataset.contrast = 'high'
        })

        const payload = updatePomodoroState.mock.calls.find(([state]) => state.active)?.[0]
        expect(payload?.colors.breakOn).toBe('#FFFBF0')
      } finally {
        delete root.dataset.contrast
        root.style.removeProperty('--on-pomo-break')
      }
    })

    it('대기 중 그만하기는 비활성, 시작 후 활성', async () => {
      render(<PomodoroTimer />)

      const stop = screen.getByRole('button', { name: '그만하기' })
      expect(stop).toBeDisabled()
      expect(stop).toHaveClass('disabled:opacity-40')

      await click('시작')
      await advance(3000)
      expect(stop).toBeEnabled()

      await click('일시정지')
      expect(stop).toBeEnabled()

      await click('시작')
      await advance(57_000)
      expect(timerLabel()).toBe('휴식 남은 시간 1분 0초')

      // 그만하기 = 기존 초기화: 멈추고 집중 처음으로
      await click('그만하기')
      expect(elapsed()).toBe('00:00')
      expect(timerLabel()).toBe('집중 남은 시간 1분 0초')
      expect(screen.getByText('FOCUS 1/2')).toBeInTheDocument()
      expect(stop).toBeDisabled()
      await advance(3000)
      expect(elapsed()).toBe('00:00')
    })

    it('그만하기로 비활성이 되면 포커스는 재생 버튼으로 옮겨 간다', async () => {
      render(<PomodoroTimer />)

      await click('시작')
      await advance(3000)
      const stop = screen.getByRole('button', { name: '그만하기' })
      stop.focus()
      expect(stop).toHaveFocus()

      await click('그만하기')

      expect(stop).toBeDisabled()
      expect(screen.getByRole('button', { name: '시작' })).toHaveFocus()
    })

    it('윗줄은 뽀모도로와 FOCUS 1/1, 일시정지하면 PAUSE', async () => {
      localStorage.setItem('dumpit_pomodoro_sets', '1')
      render(<PomodoroTimer />)

      expect(screen.getByText('뽀모도로')).toHaveClass('font-galmuri', 'font-bold', 'text-dark')
      expect(screen.getByText('FOCUS 1/1')).toHaveClass('font-dungeon', 'text-primary')
      // 125% 글자에서 156px을 넘으면 글자를 쪼개지 않고 오른쪽 묶음을 다음 줄로 내린다
      expect(screen.getByText('뽀모도로')).toHaveClass('whitespace-nowrap')
      expect(screen.getByText('FOCUS 1/1')).toHaveClass('whitespace-nowrap')
      expect(screen.getByText('뽀모도로').parentElement).toHaveClass('flex-wrap', 'items-baseline')

      await click('시작')
      await advance(2000)
      expect(screen.getByText('FOCUS 1/1')).toBeInTheDocument()

      await click('일시정지')
      expect(screen.getByText('PAUSE')).toBeInTheDocument()
      expect(screen.queryByText('FOCUS 1/1')).not.toBeInTheDocument()
    })

    it('집중할 일 select로 고르면 제목이 칸에 2줄 제한으로 보인다', async () => {
      const tasks = [
        { taskId: 1, title: '발표 자료 초안 정리하기', status: 'IN_PROGRESS' },
        { taskId: 2, title: '빨래 널기', status: 'IN_PROGRESS' },
      ]
      render(<PomodoroTimer tasks={tasks} />)

      const select = screen.getByRole('combobox', { name: '집중할 일' })
      expect(select).toBeEnabled()
      expect(select).toHaveClass('absolute', 'inset-0', 'opacity-0')
      const field = select.parentElement
      expect(field).toHaveClass('px-frame', 'bg-card', 'hover:[--px-c:var(--px-line)]')
      expect(field.querySelector('svg')).toHaveAttribute('width', '24')
      expect(field.querySelector('svg')).not.toHaveClass('opacity-40')
      expect(screen.getByText('집중할 일', { selector: 'span' })).toHaveClass('text-sub')
      expect(screen.getByText('선택 안 함', { selector: 'span' })).toBeInTheDocument()
      // 보이는 이름표·제목은 select의 이름·값과 같은 말이라 낭독에서 뺀다
      expect(screen.getByText('집중할 일', { selector: 'span' }).parentElement).toHaveAttribute('aria-hidden', 'true')

      await act(async () => {
        fireEvent.change(select, { target: { value: '1' } })
      })

      expect(screen.getByText('발표 자료 초안 정리하기', { selector: 'span' }))
        .toHaveClass('px-clamp2', 'font-galmuri', 'font-bold')
    })

    it('할 일이 없으면 집중할 일 칸은 비활성이고 할 일이 없어요를 보인다', () => {
      render(<PomodoroTimer />)

      const select = screen.getByRole('combobox', { name: '집중할 일' })
      expect(select).toBeDisabled()
      expect(screen.getByText('할 일이 없어요', { selector: 'span' })).toBeInTheDocument()
      const field = select.parentElement
      expect(field).not.toHaveClass('hover:[--px-c:var(--px-line)]')
      expect(field.querySelector('svg')).toHaveClass('opacity-40')
    })

    it('위젯 열기는 데스크톱에서만, 세 버튼과 위젯 열기는 px-hit', async () => {
      const web = render(<PomodoroTimer />)
      expect(screen.queryByRole('button', { name: '뽀모도로 위젯 열기' })).not.toBeInTheDocument()
      web.unmount()

      const openPomodoroWidget = vi.fn()
      window.dumpitDesktop = { updatePomodoroState: vi.fn(), openPomodoroWidget }
      const { container } = render(<PomodoroTimer />)

      const widget = screen.getByRole('button', { name: '뽀모도로 위젯 열기' })
      const stop = screen.getByRole('button', { name: '그만하기' })
      const play = screen.getByRole('button', { name: '시작' })
      const settings = screen.getByRole('button', { name: '뽀모도로 설정' })
      for (const button of [widget, stop, play, settings]) {
        expect(button).toHaveClass('px-hit')
        expect(button.querySelector('svg')).toHaveAttribute('width', '24')
      }
      // ■·⚙는 바탕 없는 같은 크기 아이콘, ▶만 큰 채움
      for (const button of [widget, stop, settings]) {
        expect(button.className).not.toMatch(/\bbg-|rounded|border/)
        expect(button.style.background).toBe('')
      }
      expect(stop).toHaveClass('w-[36px]', 'h-[36px]')
      expect(settings).toHaveClass('w-[36px]', 'h-[36px]')
      expect(play).toHaveClass('w-[48px]', 'h-[48px]')
      expect(screen.queryByRole('button', { name: /초기화|다음/ })).not.toBeInTheDocument()
      expect(container.querySelector('circle')).toBeNull()
      expect(container.querySelector('img')).toBeNull()

      fireEvent.click(widget)
      expect(openPomodoroWidget).toHaveBeenCalledOnce()
    })

    it('설정은 펼침 상태를 알리고 계단 테두리 카드와 px-btn 적용을 연다', async () => {
      render(<PomodoroTimer />)

      const settings = screen.getByRole('button', { name: '뽀모도로 설정' })
      expect(settings).toHaveAttribute('aria-expanded', 'false')

      await click('뽀모도로 설정')
      expect(settings).toHaveAttribute('aria-expanded', 'true')
      const apply = screen.getByRole('button', { name: '적용' })
      expect(apply).toHaveClass('px-btn')
      const panel = screen.getByLabelText('집중 (분)').closest('.px-frame')
      expect(panel).toHaveClass('bg-card')
      expect(panel.className).not.toMatch(/rounded/)

      await act(async () => {
        fireEvent.change(screen.getByLabelText('집중 (분)'), { target: { value: '2' } })
      })
      await click('적용')
      expect(settings).toHaveAttribute('aria-expanded', 'false')
      expect(timerLabel()).toBe('집중 남은 시간 2분 0초')
      expect(localStorage.getItem('dumpit_pomodoro_focus')).toBe('2')
    })

    it('적용으로 설정 칸이 닫히면 포커스는 설정 버튼으로 돌아온다', async () => {
      render(<PomodoroTimer />)

      await click('뽀모도로 설정')
      const apply = screen.getByRole('button', { name: '적용' })
      apply.focus()
      expect(apply).toHaveFocus()

      await click('적용')

      expect(screen.queryByRole('button', { name: '적용' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: '뽀모도로 설정' })).toHaveFocus()
    })
  })
})
