import type { PlanningSections, TaskResponse } from '../api/types';
import { formatDueLabel, hhmm, isSameLocalDate, parseDate } from './dates';
import { groupByParent, sortByDeadline } from './grouping';

export type TaskTabId = 'today' | 'tomorrow' | 'week' | 'someday' | 'all';
export type TabRow = { task: TaskResponse; overdue: boolean; child: boolean };

export const TASK_TABS: readonly { id: TaskTabId; label: string }[] = [
  { id: 'today', label: '오늘' },
  { id: 'tomorrow', label: '내일' },
  { id: 'week', label: '일주일' },
  { id: 'someday', label: '언젠가' },
  { id: 'all', label: '전부' },
];

type SectionKey = 'overdue' | 'today' | 'tomorrow' | 'next7Days' | 'later' | 'someday';

const ALL_KEYS: SectionKey[] = ['today', 'tomorrow', 'next7Days', 'later', 'someday'];

function tabTasks(sections: PlanningSections, tab: TaskTabId): TaskResponse[] {
  const s = (key: SectionKey) => sections[key] || [];
  switch (tab) {
    case 'today': return groupByParent(s('today'));
    case 'tomorrow': return groupByParent(s('tomorrow'));
    case 'someday': return groupByParent(s('someday'));
    case 'week': return groupByParent(sortByDeadline([...s('today'), ...s('tomorrow'), ...s('next7Days')]));
    case 'all': return ALL_KEYS.flatMap((key) => groupByParent(s(key)));
    default: return [];
  }
}

function toRows(list: TaskResponse[], overdue: boolean): TabRow[] {
  const ids = new Set(list.map((t) => t.taskId));
  return list.map((task) => ({
    task,
    overdue,
    child: task.parentTaskId != null && ids.has(task.parentTaskId),
  }));
}

/** 탭에 보일 행. 기한 초과는 어느 탭이든 맨 위에 overdue: true로 온다. 웹 taskTabs.js와 같은 규칙 */
export function tabRows(sections: PlanningSections | null | undefined, tab: TaskTabId): TabRow[] {
  if (!sections) return [];
  return [
    ...toRows(groupByParent(sections.overdue || []), true),
    ...toRows(tabTasks(sections, tab), false),
  ];
}

/** 머리줄 개수 — 보이는 행 중 끝나지 않은 행(마감 지남 포함) */
export function countOpen(rows: TabRow[]): number {
  return rows.filter((r) => r.task.status !== 'DONE').length;
}

export function doneToday(sections: PlanningSections | null | undefined, now: Date = new Date()): TaskResponse[] {
  return (sections?.recentDone || []).filter((t) => {
    if (t.status !== 'DONE') return false;
    const at = parseDate(t.completedAt);
    return at != null && isSameLocalDate(at, now);
  });
}

// heroFallbackTask·nextTaskText·rowDueText는 위젯 modules/dumpit-widget TodayModel.kt·WidgetDates.kt가 옮겨 쓴다 — 바꾸면 함께 고치고 widget-fixtures 기대값을 다시 만든다
const HERO_KEYS: SectionKey[] = ['overdue', 'today'];
const NEXT_KEYS: SectionKey[] = [...HERO_KEYS, 'tomorrow', 'next7Days', 'later'];

/** 끝내지도 취소하지도 않은 일 */
export const isOpen = (task: TaskResponse | null | undefined): task is TaskResponse =>
  task != null && task.status !== 'DONE' && task.status !== 'CANCELLED';

/**
 * 추천(nowSuggestion.task)이 없을 때 히어로에 올릴 일 — 마감 지남·오늘 칸에서 끝나지 않은 일 중 마감이 가장 이른 것.
 * 서버는 활동시간 밖(SLEEP)이면 추천을 비워 보내므로 이것이 없으면 남은 일이 있어도 히어로가 비어 보인다.
 */
export function heroFallbackTask(sections: PlanningSections | null | undefined): TaskResponse | null {
  return sortByDeadline(HERO_KEYS.flatMap((key) => sections?.[key] ?? []).filter(isOpen))[0] ?? null;
}

/** 히어로 완주·빈 상태의 설명 줄 — 히어로에 보이는 일을 빼고, 마감이 가장 이른 끝나지 않은 일(마감 지남·오늘이 내일 이후보다 앞선다) */
export function nextTaskText(
  sections: PlanningSections | null | undefined,
  now: Date = new Date(),
  hero: TaskResponse | null = null,
): string {
  const upcoming = NEXT_KEYS
    .flatMap((key) => sections?.[key] ?? [])
    .filter((task) => isOpen(task) && parseDate(task.deadline) && task.taskId !== hero?.taskId)
    .sort((a, b) => (parseDate(a.deadline)?.getTime() ?? 0) - (parseDate(b.deadline)?.getTime() ?? 0));
  const next = upcoming[0];
  return next ? `다음은 ${formatDueLabel(next.deadline, now)} ${next.title}` : '남은 할 일이 없어요';
}

/** "n분 소요" — 예상 시간이 양수일 때만, 아니면 null(웹 TaskRow·OrbitLine과 같은 문구) */
export function minutesText(minutes: number | null | undefined): string | null {
  return typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0 ? `${minutes}분 소요` : null;
}

/** 행 오른쪽 글자 — 끝낸 일은 `HH:MM 완료`, 오늘 마감은 `HH:MM`, 그 밖은 formatDueLabel */
export function rowDueText(task: TaskResponse, now: Date = new Date()): string {
  if (task.status === 'DONE') {
    const at = parseDate(task.completedAt);
    return at ? `${hhmm(at)} 완료` : '완료';
  }
  const deadline = parseDate(task.deadline);
  if (deadline && isSameLocalDate(deadline, now)) return hhmm(deadline);
  return formatDueLabel(task.deadline, now);
}

/** 처음으로 비지 않은 줄(앞뒤 공백 제거), 없으면 null */
export function firstLine(text: string | null | undefined): string | null {
  if (typeof text !== 'string') return null;
  return text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? null;
}
