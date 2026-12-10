import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ClientItem } from '../api/types';
import { runSerialized } from './draft';

// 웹 frontend/src/services/brainDumpResultDraft.js와 같은 규칙·키·모양이다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
export const RESULT_DRAFT_PREFIX = 'dumpit:brain-dump-result:v2:';
export const RESULT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 원문·문장·항목은 GET으로 다시 받는다. 여기에는 덤프 id와 사용자의 편집만 둔다.
const DRAFT_FIELDS = ['version', 'dumpId', 'updatedAt', 'edits', 'added', 'nextClientKey'];

export type ResultDraftInput = {
  dumpId: string;
  edits: Record<string, ClientItem>;
  added: ClientItem[];
  nextClientKey: number;
};
export type ResultDraft = ResultDraftInput & { version: 2; updatedAt: number };

function assertAccountKey(accountKey: string): string {
  if (typeof accountKey !== 'string' || accountKey.trim().length === 0) {
    throw new TypeError('유효한 계정 키가 필요합니다.');
  }
  return accountKey;
}

function assertNow(now: number): number {
  if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) {
    throw new TypeError('유효한 검사 시각이 필요합니다.');
  }
  return now;
}

function draftKey(accountKey: string): string {
  return `${RESULT_DRAFT_PREFIX}${encodeURIComponent(assertAccountKey(accountKey))}`;
}

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStringOrNull = (value: unknown) => value === null || isString(value);
const isNumberOrNull = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));
const KINDS = new Set(['TASK', 'IDEA', 'BOTH']);
const DEADLINE_MODES = new Set(['TODAY', 'NONE', 'CUSTOM']);

function isTaskEdit(task: unknown): boolean {
  return isObject(task) && isString(task.title) && isStringOrNull(task.description)
    && isStringOrNull(task.deadline) && DEADLINE_MODES.has(task.deadlineMode as string)
    && isNumberOrNull(task.estimatedMinutes) && isNumberOrNull(task.priorityScore) && isString(task.category);
}

function isIdeaEdit(idea: unknown): boolean {
  return isObject(idea) && isString(idea.title) && isString(idea.content)
    && isString(idea.category) && isStringOrNull(idea.parentKey);
}

/** 임시 저장에서 되읽은 값이 ClientItem 모양인지. 웹 isClientItem(utils/dumpItems.js)과 같다. */
export function isClientItem(value: unknown): value is ClientItem {
  if (!isObject(value) || !isString(value.key) || value.key === '' || !KINDS.has(value.kind as string)) return false;
  if (!Array.isArray(value.sourceSegments) || !value.sourceSegments.every(Number.isInteger)) return false;
  if (typeof value.selected !== 'boolean') return false;
  const hasTask = value.kind !== 'IDEA';
  const hasIdea = value.kind !== 'TASK';
  const taskOk = hasTask ? isTaskEdit(value.task) : value.task === null;
  const ideaOk = hasIdea ? isIdeaEdit(value.idea) : value.idea === null;
  return taskOk && ideaOk;
}

function parseDraft(raw: string, now: number): ResultDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  const fields = Object.keys(value);
  if (fields.length !== DRAFT_FIELDS.length || !DRAFT_FIELDS.every((field) => Object.hasOwn(value as Obj, field))) {
    return null;
  }
  if (value.version !== 2) return null;
  if (typeof value.dumpId !== 'string' || value.dumpId.length === 0) return null;
  const updatedAt = value.updatedAt;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt < 0) return null;
  if (updatedAt > now || now - updatedAt >= RESULT_DRAFT_TTL_MS) return null;
  if (!isObject(value.edits) || !Object.values(value.edits).every(isObject)) return null;
  if (!Array.isArray(value.added) || !value.added.every((item) => isObject(item) && typeof item.key === 'string')) {
    return null;
  }
  if (!Number.isInteger(value.nextClientKey) || (value.nextClientKey as number) < 0) return null;
  return value as unknown as ResultDraft;
}

// 저장소 예외는 삼킨다 — 임시 저장이 안 돼도 결과 화면은 그대로 쓴다.
async function removeQuietly(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch { /* 저장소를 못 쓰는 환경에서는 지우기도 건너뛴다. */ }
}

async function readKey(key: string, now: number): Promise<ResultDraft | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const draft = parseDraft(raw, now);
  if (draft === null) await removeQuietly(key);
  return draft;
}

export async function readResultDraft(accountKey: string, now: number = Date.now()): Promise<ResultDraft | null> {
  const key = draftKey(accountKey);
  const checkedAt = assertNow(now);
  return runSerialized(key, () => readKey(key, checkedAt));
}

/** @returns 저장한 초안. 저장소 예외면 null. */
export async function writeResultDraft(
  accountKey: string,
  draft: ResultDraftInput,
  now: number = Date.now(),
): Promise<ResultDraft | null> {
  const key = draftKey(accountKey);
  assertNow(now);
  const stored: ResultDraft = {
    version: 2,
    dumpId: draft.dumpId,
    updatedAt: now,
    edits: draft.edits,
    added: draft.added,
    nextClientKey: draft.nextClientKey,
  };
  return runSerialized(key, async () => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(stored));
    } catch {
      return null;
    }
    return stored;
  });
}

export async function clearResultDraft(accountKey: string): Promise<void> {
  const key = draftKey(accountKey);
  await runSerialized(key, () => removeQuietly(key));
}

export async function pruneExpiredResultDrafts(now?: number): Promise<void> {
  const fixedNow = now === undefined ? null : assertNow(now);
  let keys: string[];
  try {
    keys = [...new Set(await AsyncStorage.getAllKeys())].filter((key) => key.startsWith(RESULT_DRAFT_PREFIX));
  } catch {
    return;
  }
  await Promise.all(keys.map((key) => runSerialized(key, async () => {
    await readKey(key, fixedNow ?? Date.now());
  })));
}

/**
 * 서버에서 받은 항목 위에 편집을 덮고 구제 항목을 붙인다.
 * 서버에 없는 키의 편집은 버리고, 서버 키와 겹치는 추가 항목도 버린다.
 * 항목 모양이 깨졌거나 키가 다른 편집·추가도 버린다(편집은 서버 항목으로 돌아간다).
 */
export function applyResultDraft(
  clientItems: ClientItem[],
  draft: Pick<ResultDraftInput, 'edits' | 'added'>,
): ClientItem[] {
  const serverKeys = new Set(clientItems.map((item) => item.key));
  const merged = clientItems.map((item) => {
    const edit = Object.hasOwn(draft.edits, item.key) ? draft.edits[item.key] : null;
    return edit !== null && edit.key === item.key && isClientItem(edit) ? edit : item;
  });
  const added = draft.added.filter((item) => isClientItem(item) && !serverKeys.has(item.key));
  return [...merged, ...added]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const x = Math.min(...(a.item.sourceSegments ?? []));
      const y = Math.min(...(b.item.sourceSegments ?? []));
      return x === y ? a.index - b.index : x < y ? -1 : 1;
    })
    .map(({ item }) => item);
}
