/* @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthContext'
import { useAuth } from '../hooks/useAuth'
import { readPendingDump, textHash, writePendingDump } from '../services/brainDumpPending'
import { readResultDraft, writeResultDraft } from '../services/brainDumpResultDraft'
import { readFormDraft, writeFormDraft } from '../services/formDraft'

const mocks = vi.hoisted(() => ({
  applySkins: vi.fn(),
  clearDraft: vi.fn(),
  clearSkins: vi.fn(),
  get: vi.fn(),
  loadUserSettings: vi.fn(),
  post: vi.fn(),
  pruneExpiredDrafts: vi.fn(),
  resetUserSettings: vi.fn(),
  startUserSettingsSession: vi.fn(),
}))

vi.mock('../services/api', () => ({ default: { get: mocks.get, post: mocks.post } }))
vi.mock('../shop/applySkins.js', () => ({
  applySkins: (...args) => mocks.applySkins(...args),
  clearSkins: (...args) => mocks.clearSkins(...args),
}))
vi.mock('../services/brainDumpDraft', () => ({
  clearDraft: (...args) => mocks.clearDraft(...args),
  pruneExpiredDrafts: (...args) => mocks.pruneExpiredDrafts(...args),
}))
vi.mock('../services/userSettings', () => ({
  loadUserSettings: (...args) => mocks.loadUserSettings(...args),
  resetUserSettings: (...args) => mocks.resetUserSettings(...args),
  startUserSettingsSession: (...args) => mocks.startUserSettingsSession(...args),
}))

let auth

function Probe() {
  auth = useAuth()
  return (
    <>
      <p>{auth.user?.email ?? 'anonymous'}</p>
      <p>{auth.loading ? 'loading' : 'ready'}</p>
    </>
  )
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

async function renderProvider() {
  await act(async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await Promise.resolve()
  })
}

describe('AuthProvider 계정 수명', () => {
  beforeEach(() => {
    mocks.applySkins.mockReset()
    mocks.clearDraft.mockReset()
    mocks.clearSkins.mockReset()
    mocks.get.mockReset()
    mocks.loadUserSettings.mockReset().mockResolvedValue(undefined)
    mocks.post.mockReset().mockResolvedValue({ data: {} })
    mocks.pruneExpiredDrafts.mockReset()
    mocks.resetUserSettings.mockReset()
    mocks.startUserSettingsSession.mockReset()
    HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it.each([
    [{ response: { status: 503 } }, '503'],
    [new Error('network unavailable'), 'network'],
  ])('startup %s failure ends loading without clearing local auth state', async (error) => {
    mocks.get.mockRejectedValueOnce(error)

    await renderProvider()

    expect(mocks.pruneExpiredDrafts).toHaveBeenCalledWith()
    expect(await screen.findByText('anonymous')).toBeInTheDocument()
    expect(screen.getByText('ready')).toBeInTheDocument()
    expect(mocks.clearSkins).not.toHaveBeenCalled()
    expect(mocks.resetUserSettings).not.toHaveBeenCalled()
    expect(mocks.clearDraft).not.toHaveBeenCalled()
  })

  it.each([
    [{ response: { status: 503 } }, '503'],
    [new Error('network unavailable'), 'network'],
  ])('refresh %s failure preserves the signed-in user, skins, and settings', async (error) => {
    mocks.get
      .mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
      .mockRejectedValueOnce(error)
    await renderProvider()

    await act(async () => { await auth.refreshCoins() })

    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(mocks.applySkins).toHaveBeenCalledTimes(1)
    expect(mocks.clearSkins).not.toHaveBeenCalled()
    expect(mocks.resetUserSettings).not.toHaveBeenCalled()
  })

  it.each([401, 403])('refresh %i clears authentication for an invalid session', async (status) => {
    mocks.get
      .mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
      .mockRejectedValueOnce({ response: { status } })
    await renderProvider()

    await act(async () => { await auth.refreshCoins() })

    expect(screen.getByText('anonymous')).toBeInTheDocument()
    expect(mocks.clearSkins).toHaveBeenCalledTimes(1)
    expect(mocks.resetUserSettings).toHaveBeenCalledTimes(1)
  })

  it('refresh with an invalid 200 auth payload clears authentication', async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
      .mockResolvedValueOnce({ data: { coins: 99, equipments: {} } })
    await renderProvider()

    await act(async () => { await auth.refreshCoins() })

    expect(screen.getByText('anonymous')).toBeInTheDocument()
    expect(mocks.clearSkins).toHaveBeenCalledTimes(1)
    expect(mocks.resetUserSettings).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['성공 응답', (startupA) => startupA.resolve({ data: { email: 'a@example.com', equipments: {} } })],
    ['401 실패', (startupA) => startupA.reject({ response: { status: 401 } })],
    ['403 실패', (startupA) => startupA.reject({ response: { status: 403 } })],
  ])('늦은 startup A %s가 최신 refresh B 계정을 덮지 않는다', async (_caseName, settleStartupA) => {
    const startupA = deferred()
    const refreshB = deferred()
    mocks.get.mockReturnValueOnce(startupA.promise).mockReturnValueOnce(refreshB.promise)
    await renderProvider()

    let refresh
    await act(async () => {
      refresh = auth.refreshCoins()
      refreshB.resolve({ data: { email: 'b@example.com', equipments: {} } })
      await refresh
    })
    settleStartupA(startupA)
    await act(async () => { await startupA.promise.catch(() => {}) })

    expect(screen.getByText('b@example.com')).toBeInTheDocument()
    expect(mocks.startUserSettingsSession).toHaveBeenCalledTimes(1)
    expect(mocks.startUserSettingsSession).toHaveBeenCalledWith('b@example.com')
  })

  it('명시적 로그아웃은 기존 서버 오류 계약을 유지하면서 해당 계정 초안을 마지막으로 정리한다', async () => {
    mocks.get.mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
    await renderProvider()
    mocks.post.mockRejectedValueOnce(new Error('server down'))

    await act(async () => { await expect(auth.logout()).rejects.toThrow('server down') })

    expect(mocks.clearDraft).toHaveBeenCalledWith('a@example.com')
    expect(mocks.resetUserSettings).toHaveBeenCalled()
    expect(screen.getByText('anonymous')).toBeInTheDocument()
  })

  it('로그아웃하면 그 계정의 결과 초안 v2와 보내는 중 표식, 폼 임시저장을 지우고 다른 계정 것은 둔다', async () => {
    localStorage.clear()
    sessionStorage.clear()
    mocks.get.mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
    await renderProvider()
    const draft = { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 }
    writeResultDraft('a@example.com', draft)
    writeResultDraft('b@example.com', draft)
    writePendingDump('a@example.com', { requestId: 'r1', textHash: textHash('글') })
    writePendingDump('b@example.com', { requestId: 'r2', textHash: textHash('글') })
    writeFormDraft('a@example.com', 'task:new', { title: '내 초안' })
    writeFormDraft('b@example.com', 'task:new', { title: '남의 초안' })

    await act(async () => { await auth.logout() })

    expect(readResultDraft('a@example.com')).toBeNull()
    expect(readPendingDump('a@example.com')).toBeNull()
    expect(readFormDraft('a@example.com', 'task:new')).toBeNull()
    expect(readResultDraft('b@example.com')).toMatchObject({ dumpId: 'd1' })
    expect(readPendingDump('b@example.com')).toMatchObject({ requestId: 'r2' })
    expect(readFormDraft('b@example.com', 'task:new')).toEqual({ title: '남의 초안' })
    expect(mocks.clearDraft).toHaveBeenCalledWith('a@example.com')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('로그아웃 초안 삭제 실패를 인증 실패로 바꾸지 않고 reload 전에 알린다', async () => {
    mocks.get.mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
    mocks.clearDraft.mockImplementationOnce(() => { throw new Error('민감한 저장 오류') })
    await renderProvider()
    writePendingDump('a@example.com', { requestId: 'r1', textHash: textHash('글') })

    await act(async () => { await auth.logout() })

    expect(readPendingDump('a@example.com')).toBeNull()

    expect(screen.getByText('anonymous')).toBeInTheDocument()
    const dialog = screen.getByRole('dialog', { name: '초안 삭제 실패' })
    expect(dialog).toHaveTextContent('로그아웃했지만 이 기기의 원문 초안을 지우지 못했어요.')
    expect(dialog).not.toHaveTextContent('민감한 저장 오류')
    expect(screen.getByRole('button', { name: '확인' })).toBeVisible()
  })

  it('원문 초안 삭제가 실패해도 결과 초안은 지운다', async () => {
    mocks.get.mockResolvedValueOnce({ data: { email: 'a@example.com', equipments: {} } })
    mocks.clearDraft.mockImplementationOnce(() => { throw new Error('저장 오류') })
    await renderProvider()
    writeResultDraft('a@example.com', { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 })

    await act(async () => { await auth.logout() })

    expect(readResultDraft('a@example.com')).toBeNull()
    expect(screen.getByRole('dialog', { name: '초안 삭제 실패' })).toBeVisible()
  })
})
