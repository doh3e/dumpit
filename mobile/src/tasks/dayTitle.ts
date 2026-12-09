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

const WORDS: Record<Group, { noun: string; modifier: string }> = {
  work: { noun: '일', modifier: '일하는' },
  study: { noun: '공부', modifier: '공부하는' },
  meet: { noun: '약속', modifier: '사람을 만나는' },
  chore: { noun: '집안일', modifier: '집안일 하는' },
  self: { noun: '내 시간', modifier: '나를 챙기는' },
  misc: { noun: '이것저것', modifier: '이것저것 챙기는' },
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
  if (!day.length && !evening.length) return '아직 비어 있는 하루';

  const dayGroup = day.length ? representative(day) : null;
  const eveningGroup = evening.length ? representative(evening) : null;
  if (dayGroup && eveningGroup) {
    return dayGroup === eveningGroup
      ? `종일 ${WORDS[dayGroup].modifier} 하루`
      : `낮엔 ${WORDS[dayGroup].noun}, 저녁엔 ${WORDS[eveningGroup].modifier} 하루`;
  }
  return dayGroup
    ? `낮에 ${WORDS[dayGroup].modifier} 하루`
    : `저녁에 ${WORDS[eveningGroup as Group].modifier} 하루`;
}
