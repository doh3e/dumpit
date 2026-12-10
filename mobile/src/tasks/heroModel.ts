import type { PlanningResponse, TaskResponse } from '../api/types';
import { formatDueLabel, hhmm, isSameLocalDate, parseDate } from './dates';
import { firstLine, heroFallbackTask, nextTaskText } from './taskTabs';

export type HeroState = 'task' | 'done' | 'empty';
export type HeroModel = {
  state: HeroState;
  task: TaskResponse | null;
  dueText: string | null;
  overdue: boolean;
  description: string | null;
  nextText: string;
};

const isOpen = (task: TaskResponse | null | undefined): task is TaskResponse =>
  task != null && task.status !== 'DONE' && task.status !== 'CANCELLED';

/**
 * 오늘 묶음 = 취소가 아니고 마감이 now와 같은 날인 태스크. 하루 완주 판정의 기준이라 한 곳에서만 계산한다.
 * 오늘 묶음 규칙은 src/widget/mirror.ts todayTasks와 같아야 한다(mirror는 내부 인라인이라 재사용할 수 없다).
 */
export function todayGroup(tasks: TaskResponse[] | null | undefined, now: Date): TaskResponse[] {
  return (tasks ?? []).filter((t) => {
    if (t.status === 'CANCELLED') return false;
    const d = parseDate(t.deadline);
    return d != null && isSameLocalDate(d, now);
  });
}

/** 이 일을 끝내면 오늘 묶음이 모두 끝나는가 — 끝내기 직전 목록으로 판단한다(완주 알림) */
export function completesToday(tasks: TaskResponse[] | null | undefined, taskId: string, now: Date): boolean {
  const today = todayGroup(tasks, now);
  return today.some((t) => t.taskId === taskId)
    && today.every((t) => t.taskId === taskId || t.status === 'DONE');
}

export function heroModel(planning: PlanningResponse, focusTaskId: string | null, now: Date): HeroModel {
  const tasks = planning.tasks ?? [];
  const today = todayGroup(tasks, now);
  const allDoneToday = today.length > 0 && today.every((t) => t.status === 'DONE');

  const focus = focusTaskId == null ? null : tasks.find((t) => t.taskId === focusTaskId && isOpen(t)) ?? null;
  const original = planning.nowSuggestion?.task ?? null;
  // 낙관 갱신은 planning.tasks에만 반영되므로 추천 원본 대신 같은 id의 최신본을 쓴다
  const suggested = original ? tasks.find((t) => t.taskId === original.taskId) ?? original : null;
  const task = focus ?? (isOpen(suggested) ? suggested : null) ?? heroFallbackTask(planning.sections);

  const state: HeroState = allDoneToday && !focus ? 'done' : task ? 'task' : 'empty';
  const deadline = parseDate(task?.deadline);
  const dueText = deadline
    ? (isSameLocalDate(deadline, now) ? hhmm(deadline) : formatDueLabel(task?.deadline, now))
    : null;

  return {
    state,
    task,
    dueText,
    overdue: deadline != null && deadline < now,
    description: firstLine(task?.description),
    nextText: nextTaskText(planning.sections, now, state === 'task' ? task : null),
  };
}
