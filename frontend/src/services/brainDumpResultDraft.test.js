// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  RESULT_DRAFT_PREFIX,
  RESULT_DRAFT_TTL_MS,
  applyResultDraft,
  clearResultDraft,
  pruneExpiredResultDrafts,
  readResultDraft,
  writeResultDraft,
} from './brainDumpResultDraft'

const NOW = 2_000_000_000_000
const ACCOUNT = 'a@example.com'
const item = (key, seg, title = key) => ({
  key,
  kind: 'TASK',
  sourceSegments: [seg],
  selected: true,
  task: {
    title, description: null, deadline: null, deadlineMode: 'NONE', estimatedMinutes: null, priorityScore: null, category: 'OTHER',
  },
  idea: null,
})
const baseDraft = () => ({ dumpId: 'd1', edits: { i1: item('i1', 1, '고침') }, added: [item('c1', 0)], nextClientKey: 2 })

describe('brainDumpResultDraft', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('쓰고_읽기', () => {
    const written = writeResultDraft(ACCOUNT, baseDraft(), NOW)
    expect(written).toEqual({ version: 2, updatedAt: NOW, ...baseDraft() })
    expect(readResultDraft(ACCOUNT, NOW + 1000)).toEqual(written)
  })

  it('7일_지나면_null이고_지운다', () => {
    writeResultDraft(ACCOUNT, baseDraft(), NOW)
    const key = `${RESULT_DRAFT_PREFIX}${encodeURIComponent(ACCOUNT)}`
    expect(readResultDraft(ACCOUNT, NOW + RESULT_DRAFT_TTL_MS - 1)).not.toBeNull()
    expect(readResultDraft(ACCOUNT, NOW + RESULT_DRAFT_TTL_MS)).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('모르는_칸이_있으면_지운다', () => {
    const key = `${RESULT_DRAFT_PREFIX}${encodeURIComponent(ACCOUNT)}`
    localStorage.setItem(key, JSON.stringify({ version: 2, updatedAt: NOW, ...baseDraft(), rawText: '원문' }))
    expect(readResultDraft(ACCOUNT, NOW)).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('계정별_키', () => {
    writeResultDraft(ACCOUNT, baseDraft(), NOW)
    writeResultDraft('b@example.com', { ...baseDraft(), dumpId: 'd2' }, NOW)
    expect(readResultDraft(ACCOUNT, NOW).dumpId).toBe('d1')
    expect(readResultDraft('b@example.com', NOW).dumpId).toBe('d2')
    clearResultDraft(ACCOUNT)
    expect(readResultDraft(ACCOUNT, NOW)).toBeNull()
    expect(readResultDraft('b@example.com', NOW)).not.toBeNull()
  })

  it('applyResultDraft는_편집을_덮고_구제_항목을_붙인다', () => {
    const server = [item('i1', 1), item('i2', 3)]
    const result = applyResultDraft(server, baseDraft())
    expect(result.map((x) => x.key)).toEqual(['c1', 'i1', 'i2'])
    expect(result[1].task.title).toBe('고침')
  })

  it('없는_키의_편집은_버린다', () => {
    const result = applyResultDraft([item('i2', 3)], { ...baseDraft(), added: [] })
    expect(result.map((x) => x.key)).toEqual(['i2'])
  })

  it('항목_모양이_깨진_편집과_추가는_버린다', () => {
    const server = [item('i1', 1), item('i2', 3), item('i3', 5)]
    const draft = {
      ...baseDraft(),
      edits: {
        i1: { ...item('i1', 1, '고침'), task: { title: '고침' } },
        i2: { ...item('i2', 3, '고침'), kind: 'IDEA' },
        i3: item('i9', 5, '다른 키'),
      },
      added: [
        { ...item('c1', 2), selected: 'yes' },
        { ...item('c2', 4), task: null, kind: 'IDEA', idea: { title: '구제', content: '', category: 'OTHER', parentKey: null } },
      ],
    }
    const result = applyResultDraft(server, draft)
    expect(result.map((x) => x.key)).toEqual(['i1', 'i2', 'c2', 'i3'])
    expect(result.slice(0, 2).map((x) => x.task.title)).toEqual(['i1', 'i2'])
    expect(result[3].task.title).toBe('i3')
  })

  it('pruneExpiredResultDrafts', () => {
    writeResultDraft('old@example.com', baseDraft(), NOW)
    writeResultDraft('new@example.com', baseDraft(), NOW + RESULT_DRAFT_TTL_MS)
    localStorage.setItem('other', 'x')
    pruneExpiredResultDrafts(NOW + RESULT_DRAFT_TTL_MS)
    expect(readResultDraft('old@example.com', NOW + RESULT_DRAFT_TTL_MS)).toBeNull()
    expect(readResultDraft('new@example.com', NOW + RESULT_DRAFT_TTL_MS)).not.toBeNull()
    expect(localStorage.getItem('other')).toBe('x')
  })

  it('localStorage_예외는_삼키고_null', () => {
    const boom = () => { throw new Error('blocked') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom)
    vi.spyOn(Storage.prototype, 'key').mockImplementation(boom)
    expect(readResultDraft(ACCOUNT, NOW)).toBeNull()
    expect(writeResultDraft(ACCOUNT, baseDraft(), NOW)).toBeNull()
    expect(() => clearResultDraft(ACCOUNT)).not.toThrow()
    expect(() => pruneExpiredResultDrafts(NOW)).not.toThrow()
  })
})
