import { isClientItem } from '../utils/dumpItems'

export const RESULT_DRAFT_PREFIX = 'dumpit:brain-dump-result:v2:'
export const RESULT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

// 원문·문장·항목은 GET으로 다시 받는다. 여기에는 덤프 id와 사용자의 편집만 둔다.
const DRAFT_FIELDS = ['version', 'dumpId', 'updatedAt', 'edits', 'added', 'nextClientKey']

function assertAccountKey(accountKey) {
  if (typeof accountKey !== 'string' || accountKey.trim().length === 0) {
    throw new TypeError('유효한 계정 키가 필요합니다.')
  }
  return accountKey
}

function assertNow(now) {
  if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) {
    throw new TypeError('유효한 검사 시각이 필요합니다.')
  }
  return now
}

function draftKey(accountKey) {
  return `${RESULT_DRAFT_PREFIX}${encodeURIComponent(assertAccountKey(accountKey))}`
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function removeQuietly(key) {
  try {
    localStorage.removeItem(key)
  } catch { /* 저장소를 못 쓰는 환경에서는 지우기도 건너뛴다. */ }
}

function parseDraft(raw, now) {
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }

  if (!isPlainObject(value)) return null
  const fields = Object.keys(value)
  if (fields.length !== DRAFT_FIELDS.length || !DRAFT_FIELDS.every((field) => Object.hasOwn(value, field))) {
    return null
  }
  if (value.version !== 2) return null
  if (typeof value.dumpId !== 'string' || value.dumpId.length === 0) return null
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt < 0) return null
  if (value.updatedAt > now || now - value.updatedAt >= RESULT_DRAFT_TTL_MS) return null
  if (!isPlainObject(value.edits) || !Object.values(value.edits).every(isPlainObject)) return null
  if (!Array.isArray(value.added) || !value.added.every((item) => isPlainObject(item) && typeof item.key === 'string')) {
    return null
  }
  if (!Number.isInteger(value.nextClientKey) || value.nextClientKey < 0) return null

  return value
}

function readKey(key, now) {
  let raw
  try {
    raw = localStorage.getItem(key)
  } catch {
    return null
  }
  if (raw === null) return null

  const draft = parseDraft(raw, now)
  if (draft === null) removeQuietly(key)
  return draft
}

export function readResultDraft(accountKey, now = Date.now()) {
  const key = draftKey(accountKey)
  return readKey(key, assertNow(now))
}

/** @returns 저장한 초안. 저장소 예외면 null. */
export function writeResultDraft(accountKey, draft, now = Date.now()) {
  const key = draftKey(accountKey)
  assertNow(now)

  const stored = {
    version: 2,
    dumpId: draft.dumpId,
    updatedAt: now,
    edits: draft.edits,
    added: draft.added,
    nextClientKey: draft.nextClientKey,
  }
  try {
    localStorage.setItem(key, JSON.stringify(stored))
  } catch {
    return null
  }
  return stored
}

export function clearResultDraft(accountKey) {
  removeQuietly(draftKey(accountKey))
}

export function pruneExpiredResultDrafts(now = Date.now()) {
  const checkedAt = assertNow(now)
  const keys = []

  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(RESULT_DRAFT_PREFIX)) keys.push(key)
    }
  } catch {
    return
  }

  for (const key of keys) {
    readKey(key, checkedAt)
  }
}

/**
 * 서버에서 받은 항목 위에 편집을 덮고 구제 항목을 붙인다.
 * 서버에 없는 키의 편집은 버리고, 서버 키와 겹치는 추가 항목도 버린다.
 * 항목 모양이 깨졌거나 키가 다른 편집·추가도 버린다(편집은 서버 항목으로 돌아간다).
 */
export function applyResultDraft(clientItems, draft) {
  const serverKeys = new Set(clientItems.map((item) => item.key))
  const merged = clientItems.map((item) => {
    const edit = Object.hasOwn(draft.edits, item.key) ? draft.edits[item.key] : null
    return edit !== null && edit.key === item.key && isClientItem(edit) ? edit : item
  })
  const added = draft.added.filter((item) => isClientItem(item) && !serverKeys.has(item.key))
  return [...merged, ...added]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const x = Math.min(...(a.item.sourceSegments ?? []))
      const y = Math.min(...(b.item.sourceSegments ?? []))
      return x === y ? a.index - b.index : x < y ? -1 : 1
    })
    .map(({ item }) => item)
}
