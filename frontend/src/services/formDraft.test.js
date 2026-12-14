// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAllFormDrafts, clearFormDraft, readFormDraft, writeFormDraft } from './formDraft'

describe('formDraft (sessionStorage)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('계정·창별로 임시저장을 쓰고 읽고 지운다', () => {
    expect(readFormDraft('a@test.com', 'task:new')).toBeNull()
    expect(writeFormDraft('a@test.com', 'task:new', { title: '발표 준비' })).toBe(true)
    expect(writeFormDraft('a@test.com', 'task:edit:7', { title: '수정본' })).toBe(true)
    expect(writeFormDraft('b@test.com', 'task:new', { title: '다른 계정' })).toBe(true)

    expect(readFormDraft('a@test.com', 'task:new')).toEqual({ title: '발표 준비' })
    expect(readFormDraft('a@test.com', 'task:edit:7')).toEqual({ title: '수정본' })
    expect(readFormDraft('b@test.com', 'task:new')).toEqual({ title: '다른 계정' })

    clearFormDraft('a@test.com', 'task:new')
    expect(readFormDraft('a@test.com', 'task:new')).toBeNull()
    expect(readFormDraft('a@test.com', 'task:edit:7')).toEqual({ title: '수정본' })
  })

  it('clearAllFormDrafts는 해당 계정 키만 모두 삭제하고 다른 계정은 유지한다', () => {
    writeFormDraft('a@test.com', 'task:new', { title: '1' })
    writeFormDraft('a@test.com', 'task:edit:9', { title: '2' })
    writeFormDraft('b@test.com', 'task:new', { title: '3' })
    sessionStorage.setItem('unrelated-key', 'keep')

    clearAllFormDrafts('a@test.com')

    expect(readFormDraft('a@test.com', 'task:new')).toBeNull()
    expect(readFormDraft('a@test.com', 'task:edit:9')).toBeNull()
    expect(readFormDraft('b@test.com', 'task:new')).toEqual({ title: '3' })
    expect(sessionStorage.getItem('unrelated-key')).toBe('keep')
  })

  it('잘못된 키·깨진 JSON·스토리지 예외에도 안전하게 동작한다', () => {
    expect(readFormDraft('', 'task:new')).toBeNull()
    expect(writeFormDraft(null, 'task:new', { a: 1 })).toBe(false)

    sessionStorage.setItem('dumpit:form-draft:v1:a%40test.com:task%3Anew', '{broken')
    expect(readFormDraft('a@test.com', 'task:new')).toBeNull()

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(writeFormDraft('a@test.com', 'task:new', { title: 'x' })).toBe(false)
  })
})
