/**
 * 앱 프로세스 수명 세션 임시저장소(설계 §5 · draft_guard_v1 기준).
 * 계정별·창별(`${accountKey}::${formKey}`)로 메모리에만 보관하며, 저장 성공·지우기·로그아웃 시 삭제한다.
 */
const store = new Map<string, unknown>();

function makeKey(accountKey: string, formKey: string): string {
  return `${accountKey}::${formKey}`;
}

export function readFormDraft<T>(accountKey: string | null | undefined, formKey: string): T | null {
  if (!accountKey || !formKey) return null;
  const key = makeKey(accountKey, formKey);
  if (!store.has(key)) return null;
  return store.get(key) as T;
}

export function writeFormDraft<T>(accountKey: string | null | undefined, formKey: string, value: T): void {
  if (!accountKey || !formKey) return;
  store.set(makeKey(accountKey, formKey), value);
}

export function clearFormDraft(accountKey: string | null | undefined, formKey: string): void {
  if (!accountKey || !formKey) return;
  store.delete(makeKey(accountKey, formKey));
}

export function clearAllFormDrafts(accountKey: string | null | undefined): void {
  if (!accountKey) return;
  const prefix = `${accountKey}::`;
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

/** 테스트 격리 전용 */
export function resetAllFormDraftsForTest(): void {
  store.clear();
}
