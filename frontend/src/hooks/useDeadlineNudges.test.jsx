/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useDeadlineNudges from './useDeadlineNudges'
import DeadlineNudgeMenu from '../components/DeadlineNudgeMenu'

const get = vi.fn()
const notify = vi.fn(() => Promise.resolve())

vi.mock('../services/api', () => ({ default: { get: (...a) => get(...a) } }))
vi.mock('../utils/notifications', () => ({
  getNotificationPermission: () => 'granted',
  showBrowserNotification: (...a) => notify(...a),
}))
vi.mock('../services/userSettings', () => ({
  getUserSettings: () => ({ notificationsEnabled: true, notificationThresholds: [60] }),
}))

function Probe() {
  const { nudges, urgentCount } = useDeadlineNudges()
  return (
    <MemoryRouter>
      <span data-testid="count">{urgentCount}</span>
      <DeadlineNudgeMenu variant="mobile-card" nudges={nudges} />
    </MemoryRouter>
  )
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

describe('useDeadlineNudges', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    get.mockReset()
    notify.mockClear()
    get.mockResolvedValue({
      data: [{ taskId: 7, title: '보고서', deadline: new Date(Date.now() + 3600_000).toISOString(), overdue: false }],
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('메뉴를 열지 않아도 마감 알림을 보낸다', async () => {
    render(<Probe />)
    await flush()

    expect(screen.getByTestId('count')).toHaveTextContent('1')
    expect(notify).toHaveBeenCalled()
    expect(notify.mock.calls[0][0]).toBe('Dumpit! 마감 알림')
  })

  it('60초마다 다시 가져오고, 메뉴를 열어도 폴러는 하나다', async () => {
    render(<Probe />)
    await flush()
    expect(get).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '마감 임박 알림' }))
    await flush()
    expect(get).toHaveBeenCalledTimes(1)

    await act(async () => { vi.advanceTimersByTime(60000) })
    await flush()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('같은 마감은 한 번만 알린다', async () => {
    render(<Probe />)
    await flush()
    const first = notify.mock.calls.length
    await act(async () => { vi.advanceTimersByTime(60000) })
    await flush()
    expect(notify.mock.calls.length).toBe(first)
  })
})
