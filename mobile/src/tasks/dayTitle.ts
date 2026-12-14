import type { TaskResponse } from '../api/types';
import { isSameLocalDate, parseDate } from './dates';

type Group = 'work' | 'study' | 'meet' | 'chore' | 'self' | 'misc';
type Entry = { group: Group; minutes: number };

const GROUP_BY_CATEGORY: Record<string, Group> = {
  WORK: 'work',
  STUDY: 'study',
  APPOINTMENT: 'meet',
  CHORE: 'chore',
  HEALTH: 'self',
  HOBBY: 'self',
  ROUTINE: 'self',
};

const WORDS: Record<Group, { noun: string; single: string; day: string; evening: string }> = {
  work: { noun: '업무', single: '업무가 중심인 하루', day: '낮에 업무가 있는 하루', evening: '저녁에 업무가 있는 하루' },
  study: { noun: '학업', single: '공부할 일이 많은 하루', day: '낮에 공부할 일이 있는 하루', evening: '저녁에 공부할 일이 있는 하루' },
  meet: { noun: '약속', single: '약속이 있는 하루', day: '낮에 약속이 있는 하루', evening: '저녁에 약속이 있는 하루' },
  chore: { noun: '집안일', single: '집안일이 있는 하루', day: '낮에 집안일이 있는 하루', evening: '저녁에 집안일이 있는 하루' },
  self: { noun: '개인 일정', single: '개인 일정이 중심인 하루', day: '낮에 개인 일정이 있는 하루', evening: '저녁에 개인 일정이 있는 하루' },
  misc: { noun: '할 일', single: '여러 할 일이 있는 하루', day: '낮에 할 일이 있는 하루', evening: '저녁에 할 일이 있는 하루' },
};

const EVENING_AFTER_MINUTES = 18 * 60;

function representative(entries: Entry[]): Group {
  const stats = new Map<Group, { group: Group; count: number; earliest: number }>();
  for (const { group, minutes } of entries) {
    const stat = stats.get(group) ?? { group, count: 0, earliest: Infinity };
    stat.count += 1;
    stat.earliest = Math.min(stat.earliest, minutes);
    stats.set(group, stat);
  }
  return [...stats.values()].sort((a, b) => b.count - a.count || a.earliest - b.earliest)[0].group;
}

// 설계 §6 결정(2026-12-08 사용자): 클라이언트 규칙. AI 제목을 얹어도 AI 실패·대기 때 쓰는 대체 제목으로 남는다 — 웹 frontend/src/utils/dayTitle.js와 같은 출력이어야 한다
export function dayTitle(tasks: TaskResponse[] | null | undefined, now: Date = new Date()): string {
  const day: Entry[] = [];
  const evening: Entry[] = [];
  for (const task of tasks ?? []) {
    if (task.status === 'CANCELLED') continue;
    const deadline = parseDate(task.deadline);
    if (!deadline || !isSameLocalDate(deadline, now)) continue;
    const minutes = deadline.getHours() * 60 + deadline.getMinutes();
    const entry: Entry = { group: GROUP_BY_CATEGORY[task.category] ?? 'misc', minutes };
    (minutes <= EVENING_AFTER_MINUTES ? day : evening).push(entry);
  }
  if (!day.length && !evening.length) return '오늘 할 일이 아직 없어요';

  const dayGroup = day.length ? representative(day) : null;
  const eveningGroup = evening.length ? representative(evening) : null;
  if (dayGroup && eveningGroup) {
    return dayGroup === eveningGroup
      ? WORDS[dayGroup].single
      : `낮엔 ${WORDS[dayGroup].noun}, 저녁엔 ${WORDS[eveningGroup].noun}`;
  }
  return dayGroup
    ? WORDS[dayGroup].day
    : WORDS[eveningGroup as Group].evening;
}
