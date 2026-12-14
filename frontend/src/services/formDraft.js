const PREFIX = 'dumpit:form-draft:v1:'

function isValidPart(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function accountPrefix(accountKey) {
  return `${PREFIX}${encodeURIComponent(accountKey)}:`
}

function draftKey(accountKey, formKey) {
  return `${accountPrefix(accountKey)}${encodeURIComponent(formKey)}`
}

export function readFormDraft(accountKey, formKey) {
  if (!isValidPart(accountKey) || !isValidPart(formKey)) return null
  const key = draftKey(accountKey, formKey)
  try {
    const raw = sessionStorage.getItem(key)
    if (raw === null) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !parsed.data || typeof parsed.data !== 'object') {
      sessionStorage.removeItem(key)
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

export function writeFormDraft(accountKey, formKey, data) {
  if (!isValidPart(accountKey) || !isValidPart(formKey)) return false
  const key = draftKey(accountKey, formKey)
  try {
    if (data == null) {
      sessionStorage.removeItem(key)
      return true
    }
    sessionStorage.setItem(key, JSON.stringify({
      version: 1,
      data,
      updatedAt: Date.now(),
    }))
    return true
  } catch {
    return false
  }
}

export function clearFormDraft(accountKey, formKey) {
  if (!isValidPart(accountKey) || !isValidPart(formKey)) return
  try {
    sessionStorage.removeItem(draftKey(accountKey, formKey))
  } catch {
    // 저장소 접근 불가 시 조용히 무시한다
  }
}

export function clearAllFormDrafts(accountKey) {
  if (!isValidPart(accountKey)) return
  const prefix = accountPrefix(accountKey)
  try {
    const keys = []
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(prefix)) keys.push(key)
    }
    for (const key of keys) {
      sessionStorage.removeItem(key)
    }
  } catch {
    // 저장소 접근 불가 시 조용히 무시한다
  }
}
