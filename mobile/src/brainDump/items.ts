import type {
  ClientItem,
  ConfirmIdea,
  ConfirmItem,
  ConfirmTask,
  DumpItem,
  DumpKind,
  DumpSegment,
} from '../api/types';
import { CAT_DUOTONE } from '../assets/pixel/icons.generated';
import { getCategory } from '../tasks/constants';
import { parseDate } from '../tasks/dates';

// 웹 frontend/src/utils/dumpItems.js와 같은 규칙 — 테스트 값도 같다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
// 실효 부모와 묶음 배치는 서버 DumpParentPlan과도 같아야 한다. 세 곳 모두
// backend/src/test/resources/dump-v2/dump-item-cases.json의 같은 경우로 시험한다.

export type { ClientItem, ConfirmItem };
export type TaskEdit = NonNullable<ClientItem['task']>;
export type IdeaEdit = NonNullable<ClientItem['idea']>;
export type DeadlineMode = TaskEdit['deadlineMode'];
export type TreeNode = { item: ClientItem; children: TreeNode[] };
export type MovedField = 'toDescription' | 'toContent' | 'filled' | null;

const MAX_DEPTH = 3;
// 서버 UnifiedDumpServiceImpl 확정 검증 한도와 같다(UTF-16 길이, 앞뒤 공백 정리 후).
export const MAX_TITLE_LENGTH = 200;
export const MAX_TASK_DESCRIPTION_LENGTH = 1000;
export const MAX_IDEA_CONTENT_LENGTH = 5000;
export const MAX_ESTIMATED_MINUTES = 1440;

export const hasTask = (kind: DumpKind) => kind !== 'IDEA';
export const hasIdea = (kind: DumpKind) => kind !== 'TASK';

/** 머리 칸 — 할 일이 있으면 할 일, 없으면 아이디어. 접힌 행 제목·아이콘과 근거 강조색이 이 칸을 쓴다. */
export const leadPart = (item: ClientItem): TaskEdit | IdeaEdit => (item.task ?? item.idea)!;

/**
 * 예상 시간 칸 글자 → estimatedMinutes. 숫자만 앞 4자리를 읽고, 서버 한도(1–1,440분) 밖은 보내지 않는다 —
 * 0은 비우고(null) 1,440을 넘으면 1,440이다.
 */
export function minutesFromInput(text: string): number | null {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 4);
  const minutes = digits === '' ? 0 : Number(digits);
  if (minutes < 1) return null;
  return Math.min(minutes, MAX_ESTIMATED_MINUTES);
}

const pad = (value: number) => String(value).padStart(2, '0');

function localDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function todayDeadline(now: Date): string {
  return `${localDateTime(now).slice(0, 10)}T23:59:00`;
}

// 서버 한도는 UTF-16 길이라 code unit으로 자르되, 서로게이트 쌍은 가르지 않는다.
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
}

function deadlineModeOf(deadline: string | null | undefined, now: Date): DeadlineMode {
  if (deadline == null) return 'NONE';
  const date = parseDate(deadline);
  return date && localDateTime(date) === todayDeadline(now) ? 'TODAY' : 'CUSTOM';
}

/** extract·GET 응답의 items를 결과 화면 항목으로. 카테고리 null은 null로 둔다(웹과 같다). */
export function toClientItems(serverItems: DumpItem[], now: Date): ClientItem[] {
  return serverItems.map(({ key, kind, sourceSegments, task, idea }) => ({
    key,
    kind,
    sourceSegments: [...(sourceSegments ?? [])],
    selected: true,
    task: hasTask(kind) && task ? {
      title: task.title,
      description: task.description ?? null,
      deadline: task.deadline ?? null,
      deadlineMode: deadlineModeOf(task.deadline, now),
      estimatedMinutes: task.estimatedMinutes ?? null,
      priorityScore: task.priorityScore ?? null,
      category: task.category ?? null,
    } : null,
    idea: hasIdea(kind) && idea ? {
      title: idea.title,
      content: idea.content ?? '',
      category: idea.category ?? null,
      parentKey: idea.parentKey ?? null,
    } : null,
  }));
}

export function firstSource(item: { sourceSegments?: number[] }): number {
  return Math.min(...(item.sourceSegments ?? []));
}

export function sortByFirstSource<T extends { sourceSegments?: number[] }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const x = firstSource(a);
    const y = firstSource(b);
    return x === y ? 0 : x < y ? -1 : 1;
  });
}

/** 구제 항목을 그 문장 순서 자리에 넣는다. 첫 근거가 같으면 뒤에 온다(정렬은 안정적이다). */
export function insertRescued(items: ClientItem[], item: ClientItem): ClientItem[] {
  return sortByFirstSource([...items, item]);
}

/**
 * 마감 모드를 바꾼 할 일. 오늘까지는 고른 날의 23:59를 마감에 넣는다 — 다음 날 복원하면 지난 마감으로 비워진다.
 * 직접 입력은 지금 마감을 그대로 둔다.
 */
export function withDeadlineMode(task: TaskEdit, mode: DeadlineMode, now: Date): TaskEdit {
  if (mode === 'TODAY') return { ...task, deadlineMode: mode, deadline: todayDeadline(now) };
  if (mode === 'NONE') return { ...task, deadlineMode: mode, deadline: null };
  return { ...task, deadlineMode: mode };
}

function taskFromIdea(idea: IdeaEdit): TaskEdit {
  return {
    title: idea.title,
    description: clip(idea.content ?? '', MAX_TASK_DESCRIPTION_LENGTH) || null,
    deadline: null,
    deadlineMode: 'NONE',
    estimatedMinutes: null,
    priorityScore: null,
    category: idea.category,
  };
}

function ideaFromTask(task: TaskEdit): IdeaEdit {
  return { title: task.title, content: task.description ?? '', category: task.category, parentKey: null };
}

export function switchKind(item: ClientItem, nextKind: DumpKind): { item: ClientItem; moved: MovedField } {
  if (nextKind === item.kind) return { item, moved: null };
  const task = hasTask(nextKind) ? item.task ?? taskFromIdea(item.idea!) : null;
  const idea = hasIdea(nextKind) ? item.idea ?? ideaFromTask(item.task!) : null;
  let moved: MovedField = null;
  if (nextKind === 'BOTH') moved = 'filled';
  else if (item.kind !== 'BOTH') moved = nextKind === 'TASK' ? 'toDescription' : 'toContent';
  return { item: { ...item, kind: nextKind, task, idea }, moved };
}

type ByKey = Map<string, ClientItem>;

function indexByKey(items: ClientItem[]): ByKey {
  const byKey: ByKey = new Map();
  for (const item of items) {
    if (!byKey.has(item.key)) byKey.set(item.key, item);
  }
  return byKey;
}

function requestedParent(item: ClientItem, byKey: ByKey): string | null {
  if (!hasIdea(item.kind) || !item.idea) return null;
  const key = item.idea.parentKey;
  if (key == null || key === item.key) return null;
  const parent = byKey.get(key);
  return parent && parent.selected && hasIdea(parent.kind) && parent.idea ? key : null;
}

function onCycle(item: ClientItem, byKey: ByKey): boolean {
  const seen = new Set<string>();
  for (let key = requestedParent(item, byKey); key != null && !seen.has(key); key = requestedParent(byKey.get(key)!, byKey)) {
    if (key === item.key) return true;
    seen.add(key);
  }
  return false;
}

// 순환에 든 항목은 모두 뿌리라, 이 관계로 조상을 따라가면 반드시 끝난다.
function linkedParent(item: ClientItem, byKey: ByKey): string | null {
  return onCycle(item, byKey) ? null : requestedParent(item, byKey);
}

/**
 * 화면 묶음과 확정 본문이 함께 쓰는 최종 부모(설계 §6·§7).
 * 부모는 고른 상태이고 둘 다 종류에 아이디어가 있을 때만 잇는다. 자기 자신·순환은 뿌리다.
 * 깊이 3(뿌리 = 1)을 넘으면 깊이 2 조상을 돌려준다.
 */
export function effectiveParentKey(item: ClientItem, byKey: ByKey): string | null {
  const ancestors: string[] = [];
  for (let key = linkedParent(item, byKey); key != null; key = linkedParent(byKey.get(key)!, byKey)) {
    ancestors.push(key);
  }
  if (ancestors.length === 0) return null;
  return ancestors.length + 1 > MAX_DEPTH ? ancestors[ancestors.length - (MAX_DEPTH - 1)] : ancestors[0];
}

// 사용자가 고른 머리글 사슬을 따라 올라가 ancestorKey에 닿으면 자손이다. 순환 사슬도 한 번씩만 본다.
function isRequestedDescendant(item: ClientItem, ancestorKey: string, byKey: ByKey): boolean {
  const seen = new Set<string>();
  for (let key = item.idea?.parentKey; key != null && !seen.has(key); key = byKey.get(key)?.idea?.parentKey) {
    if (key === ancestorKey) return true;
    seen.add(key);
  }
  return false;
}

/**
 * 머리글 칸 선택지. 자기와 자손(고르면 순환)을 빼고 종류에 아이디어가 있는 항목을 항목 순서대로 낸다.
 * 고르지 않은 항목도 낸다 — 실제로 잇는지는 effectiveParentKey가 정한다.
 */
export function parentOptions(item: ClientItem, items: ClientItem[]): { key: string; title: string }[] {
  if (!hasIdea(item.kind) || !item.idea) return [];
  const byKey = indexByKey(items);
  return items
    .filter((other) => other.key !== item.key && hasIdea(other.kind) && other.idea
      && !isRequestedDescendant(other, item.key, byKey))
    .map((other) => ({ key: other.key, title: other.idea!.title }));
}

/** 뿌리와 자식 모두 items 순서다. */
export function buildTree(items: ClientItem[]): TreeNode[] {
  const byKey = indexByKey(items);
  const nodes = new Map<ClientItem, TreeNode>(items.map((item) => [item, { item, children: [] }]));
  const roots: TreeNode[] = [];
  for (const item of items) {
    const parentKey = effectiveParentKey(item, byKey);
    if (parentKey == null) roots.push(nodes.get(item)!);
    else nodes.get(byKey.get(parentKey)!)!.children.push(nodes.get(item)!);
  }
  return roots;
}

/** 잡담 문장 "항목으로". 머리글 줄과 잡담이 아닌 문장은 null이다. */
export function rescueItem(segment: DumpSegment, text: string, nextIndex: number): ClientItem | null {
  if (segment.label !== 'NOISE' || segment.heading) return null;
  return {
    key: `c${nextIndex}`,
    kind: 'IDEA',
    sourceSegments: [segment.n],
    selected: true,
    task: null,
    idea: {
      title: clip(text.slice(segment.start, segment.end).trim(), MAX_TITLE_LENGTH),
      content: '',
      category: 'OTHER',
      parentKey: null,
    },
  };
}

/** 고르지 않은 항목의 근거도 센다 — 해제만으로 문장이 다시 흐려지고 같은 잡담을 두 번 구제하는 일을 막는다. */
export function citedSegments(items: ClientItem[]): Set<number> {
  return new Set(items.flatMap((item) => item.sourceSegments ?? []));
}

export function isDimmed(segment: DumpSegment, cited: Set<number>): boolean {
  return segment.label === 'NOISE' && !segment.heading && !cited.has(segment.n);
}

export function counts(items: ClientItem[]): { tasks: number; ideas: number; selected: number } {
  const selected = items.filter((item) => item.selected);
  return {
    tasks: selected.filter((item) => hasTask(item.kind)).length,
    ideas: selected.filter((item) => hasIdea(item.kind)).length,
    selected: selected.length,
  };
}

function confirmTask(task: TaskEdit, now: Date): ConfirmTask {
  let deadline = task.deadline ?? null;
  if (task.deadlineMode === 'TODAY') deadline = todayDeadline(now);
  else if (task.deadlineMode === 'NONE') deadline = null;
  return {
    title: task.title.trim(),
    description: (task.description ?? '').trim() || null,
    deadline,
    estimatedMinutes: task.estimatedMinutes,
    priorityScore: task.priorityScore,
    category: task.category,
  };
}

function confirmIdea(item: ClientItem, byKey: ByKey): ConfirmIdea {
  const idea = item.idea!;
  return {
    title: idea.title.trim(),
    content: (idea.content ?? '').trim() || null,
    category: idea.category,
    parentKey: effectiveParentKey(item, byKey),
  };
}

/** confirm-v2 본문 items(설계 §4.2). 고른 항목만 싣는다. */
export function toConfirmItems(items: ClientItem[], now: Date): ConfirmItem[] {
  const byKey = indexByKey(items);
  return items
    .filter((item) => item.selected)
    .map((item) => ({
      key: item.key,
      kind: item.kind,
      task: hasTask(item.kind) ? confirmTask(item.task!, now) : null,
      idea: hasIdea(item.kind) ? confirmIdea(item, byKey) : null,
    }));
}

/** 복원 때 지난 마감을 비운다. 서버처럼 마감 <= now면 지난 것이다. */
export function clearPastDeadlines(items: ClientItem[], now: Date): { items: ClientItem[]; cleared: number } {
  let cleared = 0;
  const next = items.map((item) => {
    const { task } = item;
    if (!task || task.deadlineMode === 'NONE' || task.deadline == null) return item;
    const deadline = parseDate(task.deadline);
    if (!deadline || deadline > now) return item;
    cleared += 1;
    return { ...item, task: { ...task, deadlineMode: 'NONE' as const, deadline: null } };
  });
  return { items: next, cleared };
}

type Obj = Record<string, unknown>;
const KINDS = new Set(['TASK', 'IDEA', 'BOTH']);
const DEADLINE_MODES = new Set(['TODAY', 'NONE', 'CUSTOM']);
const isObject = (value: unknown): value is Obj =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStringOrNull = (value: unknown) => value === null || isString(value);
const isNumberOrNull = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));

function isTaskEdit(task: unknown): boolean {
  return isObject(task) && isString(task.title) && isStringOrNull(task.description)
    && isStringOrNull(task.deadline) && DEADLINE_MODES.has(task.deadlineMode as string)
    && isNumberOrNull(task.estimatedMinutes) && isNumberOrNull(task.priorityScore) && isStringOrNull(task.category);
}

function isIdeaEdit(idea: unknown): boolean {
  return isObject(idea) && isString(idea.title) && isString(idea.content)
    && isStringOrNull(idea.category) && isStringOrNull(idea.parentKey);
}

/** 임시 저장에서 되읽은 값이 ClientItem 모양인지. 깨진 항목은 묶음·확정 본문에서 예외를 내므로 쓰기 전에 거른다. */
export function isClientItem(value: unknown): value is ClientItem {
  if (!isObject(value) || !isString(value.key) || value.key === '' || !KINDS.has(value.kind as string)) return false;
  if (!Array.isArray(value.sourceSegments) || !value.sourceSegments.every(Number.isInteger)) return false;
  if (typeof value.selected !== 'boolean') return false;
  const kind = value.kind as DumpKind;
  const taskOk = hasTask(kind) ? isTaskEdit(value.task) : value.task === null;
  const ideaOk = hasIdea(kind) ? isIdeaEdit(value.idea) : value.idea === null;
  return taskOk && ideaOk;
}

/** 근거 강조 색. 다크 카드 위에서는 진한 선 색이 읽히지 않아 옅은 채움 색을 쓴다(설계 §6). */
export function highlightColor(category: string | null | undefined, dark: boolean): string {
  const tone = CAT_DUOTONE[getCategory(category).catKey];
  return dark ? tone.fill : tone.line;
}
