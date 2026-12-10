// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  PENDING_PREFIX,
  PENDING_TTL_MS,
  clearPendingDump,
  pruneExpiredPendingDumps,
  readPendingDump,
  textHash,
  writePendingDump,
} from './brainDumpPending'

const NOW = 2_000_000_000_000
const ACCOUNT = 'a@example.com'
const KEY = `${PENDING_PREFIX}${encodeURIComponent(ACCOUNT)}`
const marker = { requestId: 'r1', textHash: textHash('할 일') }

describe('brainDumpPending', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('쓰고_읽기', () => {
    expect(writePendingDump(ACCOUNT, marker, NOW)).toEqual({ ...marker, startedAt: NOW })
    expect(readPendingDump(ACCOUNT, NOW + 1000)).toEqual({ ...marker, startedAt: NOW })
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ ...marker, startedAt: NOW })
  })

  it('10분이_지나면_null이고_지운다', () => {
    writePendingDump(ACCOUNT, marker, NOW)
    expect(readPendingDump(ACCOUNT, NOW + PENDING_TTL_MS - 1)).not.toBeNull()
    expect(readPendingDump(ACCOUNT, NOW + PENDING_TTL_MS)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('모양이_다르면_지운다', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...marker, startedAt: NOW, rawText: '원문' }))
    expect(readPendingDump(ACCOUNT, NOW)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
    localStorage.setItem(KEY, '{')
    expect(readPendingDump(ACCOUNT, NOW)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('계정별_키', () => {
    writePendingDump(ACCOUNT, marker, NOW)
    writePendingDump('b@example.com', { ...marker, requestId: 'r2' }, NOW)
    clearPendingDump(ACCOUNT)
    expect(readPendingDump(ACCOUNT, NOW)).toBeNull()
    expect(readPendingDump('b@example.com', NOW).requestId).toBe('r2')
  })

  it('textHash는_같은_글이면_같고_다르면_다르다', () => {
    expect(textHash('내일 회의 준비')).toBe(textHash('내일 회의 준비'))
    expect(textHash('내일 회의 준비')).not.toBe(textHash('내일 회의 준비.'))
    expect(textHash('ab')).not.toBe(textHash('ba'))
    expect(textHash('')).toMatch(/^0:[0-9a-f]{8}$/)
  })

  it('pruneExpiredPendingDumps', () => {
    writePendingDump('old@example.com', marker, NOW)
    writePendingDump('new@example.com', marker, NOW + PENDING_TTL_MS)
    localStorage.setItem('other', 'x')
    pruneExpiredPendingDumps(NOW + PENDING_TTL_MS)
    expect(localStorage.getItem(`${PENDING_PREFIX}${encodeURIComponent('old@example.com')}`)).toBeNull()
    expect(readPendingDump('new@example.com', NOW + PENDING_TTL_MS)).not.toBeNull()
    expect(localStorage.getItem('other')).toBe('x')
  })

  it('localStorage_예외는_삼키고_null', () => {
    const boom = () => { throw new Error('blocked') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'key').mockImplementation(boom)
    expect(readPendingDump(ACCOUNT, NOW)).toBeNull()
    expect(writePendingDump(ACCOUNT, marker, NOW)).toBeNull()
    expect(() => clearPendingDump(ACCOUNT)).not.toThrow()
    expect(() => pruneExpiredPendingDumps(NOW)).not.toThrow()
  })
})
