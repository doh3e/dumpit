// /v2를 보내는 중이라는 표식. 응답 전에 새로고침해도 같은 글은 같은 requestId로 다시 보내
// 서버가 앞서 만든 덤프를 200으로 돌려주게 한다(두 번 차감 막기). 결과 임시 저장 v2와 다른 키·모양이다.
// 앱 mobile/src/brainDump/pending.ts와 같은 규칙·키·모양이다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
export const PENDING_PREFIX = 'dumpit:brain-dump-pending:v1:'
// 서버 requestId 중복 창(UnifiedDumpServiceImpl.REQUEST_DEDUP_WINDOW)과 같다. 지나면 같은 id는 409라 쓸 수 없다.
export const PENDING_TTL_MS = 10 * 60 * 1000

const FIELDS = ['requestId', 'textHash', 'startedAt']

function keyOf(accountKey) {
  if (typeof accountKey !== 'string' || accountKey.trim().length === 0) {
    throw new TypeError('유효한 계정 키가 필요합니다.')
  }
  return `${PENDING_PREFIX}${encodeURIComponent(accountKey)}`
}

function removeQuietly(key) {
  try {
    localStorage.removeItem(key)
  } catch { /* 저장소를 못 쓰는 환경에서는 지우기도 건너뛴다. */ }
}

function parse(raw, now) {
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const fields = Object.keys(value)
  if (fields.length !== FIELDS.length || !FIELDS.every((field) => Object.hasOwn(value, field))) return null
  if (typeof value.requestId !== 'string' || value.requestId.length === 0) return null
  if (typeof value.textHash !== 'string') return null
  if (typeof value.startedAt !== 'number' || !Number.isFinite(value.startedAt)) return null
  if (value.startedAt > now || now - value.startedAt >= PENDING_TTL_MS) return null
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
  const marker = parse(raw, now)
  if (marker === null) removeQuietly(key)
  return marker
}

/** @returns {{ requestId: string, textHash: string, startedAt: number } | null} 10분이 지났거나 깨졌으면 지우고 null */
export function readPendingDump(accountKey, now = Date.now()) {
  return readKey(keyOf(accountKey), now)
}

/** @returns 저장한 표식. 저장소 예외면 null. */
export function writePendingDump(accountKey, { requestId, textHash }, now = Date.now()) {
  const key = keyOf(accountKey)
  const marker = { requestId, textHash, startedAt: now }
  try {
    localStorage.setItem(key, JSON.stringify(marker))
  } catch {
    return null
  }
  return marker
}

export function clearPendingDump(accountKey) {
  removeQuietly(keyOf(accountKey))
}

export function pruneExpiredPendingDumps(now = Date.now()) {
  const keys = []
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(PENDING_PREFIX)) keys.push(key)
    }
  } catch {
    return
  }
  for (const key of keys) readKey(key, now)
}

/** 같은 글인지 가리는 키(FNV-1a 32비트 + 길이). 비밀이 아니고 원문을 저장하지 않으려는 것이다. */
export function textHash(text) {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${text.length}:${(hash >>> 0).toString(16).padStart(8, '0')}`
}

/** 표식이 이 글(앞뒤 공백을 정리한 보낼 글)을 보낸 것인지. 같으면 그 requestId로 다시 보내 차감 없이 돌려받는다. */
export function matchesPending(marker, text) {
  return marker != null && marker.textHash === textHash(text)
}
