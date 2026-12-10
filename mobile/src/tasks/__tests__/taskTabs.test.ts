import type { PlanningSections, TaskResponse } from '../../api/types';
import {
  TASK_TABS, countOpen, doneToday, firstLine, heroFallbackTask, isOpen, minutesText, nextTaskText, rowDueText, tabRows,
} from '../taskTabs';
import { groupByParent, sortByDeadline } from '../grouping';

type Extra = Record<string, unknown>;
const t = (taskId: number, extra: Extra = {}) => ({
  taskId: String(taskId), title: `일${taskId}`, status: 'TODO', ...extra,
}) as unknown as TaskResponse;
const sec = (s: Record<string, TaskResponse[]>) => s as unknown as PlanningSections;

const sections = sec({
  overdue: [t(10, { deadline: '2026-09-12T09:00:00' })],
  today: [t(11, { deadline: '2026-09-13T18:00:00' })],
  tomorrow: [t(12, { deadline: '2026-09-14T12:00:00' })],
  next7Days: [t(13, { deadline: '2026-09-16T12:00:00' })],
  later: [t(14, { deadline: '2026-09-30T12:00:00' })],
  someday: [t(15)],
  recentDone: [],
});

const ids = (rows: { task: TaskResponse }[]) => rows.map((r) => Number(r.task.taskId));

describe('taskTabs', () => {
  it('탭은 오늘·내일·일주일·언젠가·전부이고 id를 유지한다', () => {
    expect(TASK_TABS).toEqual([
      { id: 'today', label: '오늘' },
      { id: 'tomorrow', label: '내일' },
      { id: 'week', label: '일주일' },
      { id: 'someday', label: '언젠가' },
      { id: 'all', label: '전부' },
    ]);
  });

  it('기한 초과는 모든 탭 맨 위에 overdue로 온다', () => {
    expect(ids(tabRows(sections, 'today'))).toEqual([10, 11]);
    expect(ids(tabRows(sections, 'tomorrow'))).toEqual([10, 12]);
    expect(ids(tabRows(sections, 'someday'))).toEqual([10, 15]);
    expect(ids(tabRows(sections, 'all'))).toEqual([10, 11, 12, 13, 14, 15]);
    for (const tab of TASK_TABS) {
      const rows = tabRows(sections, tab.id);
      expect(rows[0]).toEqual({ task: sections.overdue[0], overdue: true, child: false });
      expect(rows.slice(1).every((r) => r.overdue === false)).toBe(true);
    }
  });

  it('일주일은 오늘·내일·7일 안을 마감순으로 합친다', () => {
    const shuffled = sec({
      ...sections,
      today: [t(21, { deadline: '2026-09-13T20:00:00' })],
      tomorrow: [t(22, { deadline: '2026-09-14T08:00:00' })],
      next7Days: [t(23, { deadline: '2026-09-15T09:00:00' }), t(24, { deadline: '2026-09-13T19:00:00' })],
    });
    expect(ids(tabRows(shuffled, 'week'))).toEqual([10, 24, 21, 22, 23]);
  });

  it('서브태스크는 같은 목록의 부모 바로 뒤에 오고 child로 표시된다', () => {
    const list = [t(1), t(2), t(3, { parentTaskId: '1' }), t(4, { parentTaskId: '99' })];
    expect(groupByParent(list).map((x) => Number(x.taskId))).toEqual([1, 3, 2, 4]);
    const rows = tabRows(sec({ today: list }), 'today');
    expect(ids(rows)).toEqual([1, 3, 2, 4]);
    expect(rows.map((r) => r.child)).toEqual([false, true, false, false]);
  });

  it('sections가 없거나 구간이 비어도 빈 목록이다', () => {
    expect(tabRows(null, 'today')).toEqual([]);
    expect(tabRows(undefined, 'today')).toEqual([]);
    expect(tabRows(sec({}), 'all')).toEqual([]);
  });

  it('개수는 끝나지 않은 행 수다(마감 지남 포함)', () => {
    expect(countOpen(tabRows(sections, 'today'))).toBe(2);
    expect(countOpen(tabRows(sections, 'all'))).toBe(6);
    const withDone = sec({ today: [t(1), t(2, { status: 'DONE' })] });
    expect(countOpen(tabRows(withDone, 'today'))).toBe(1);
  });

  it('오늘 끝낸 일은 recentDone 중 오늘 끝낸 DONE만이다', () => {
    const now = new Date(2026, 8, 13, 15, 0);
    const recentDone = [
      t(31, { status: 'DONE', completedAt: '2026-09-13T09:00:00' }),
      t(32, { status: 'DONE', completedAt: '2026-09-12T23:00:00' }),
      t(33, { status: 'TODO', completedAt: '2026-09-13T10:00:00' }),
      t(34, { status: 'DONE', completedAt: [2026, 9, 13, 11, 0] }),
    ];
    expect(doneToday(sec({ recentDone }), now).map((x) => Number(x.taskId))).toEqual([31, 34]);
    expect(doneToday(null, now)).toEqual([]);
  });

  it('sortByDeadline은 마감순 복사본이고 마감 없는 일은 끝, 같은 마감은 원래 순서다', () => {
    const list = [
      t(41),
      t(42, { deadline: '2026-09-14T18:00:00' }),
      t(43, { deadline: '2026-09-13T09:00:00' }),
      t(44, { deadline: [2026, 9, 14, 18, 0] }),
    ];
    expect(sortByDeadline(list).map((x) => Number(x.taskId))).toEqual([43, 42, 44, 41]);
    expect(list.map((x) => Number(x.taskId))).toEqual([41, 42, 43, 44]);
  });

  it('nextTaskText는 마감 지남·오늘 남은 일(히어로 제외)을 내일 이후보다 먼저, 마감이 가장 이른 끝나지 않은 일이다', () => {
    const now = new Date(2026, 8, 14, 15, 12);
    const late = t(50, { title: '어제 보고서', deadline: '2026-09-13T09:00:00' });
    const report = t(51, { title: '보고서', deadline: '2026-09-14T18:00:00' });
    const gym = t(56, { title: '헬스장', deadline: '2026-09-14T19:30:00' });
    const next = {
      overdue: [late],
      today: [gym, report],
      tomorrow: [
        t(52, { title: '끝낸 회의', status: 'DONE', deadline: '2026-09-15T09:00:00' }),
        t(53, { title: '팀 회의', deadline: '2026-09-15T10:00:00' }),
      ],
      next7Days: [t(54, { title: '취소한 일', status: 'CANCELLED', deadline: '2026-09-15T08:00:00' })],
      later: [],
      someday: [t(55)],
    };
    expect(nextTaskText(sec(next), now)).toBe('다음은 9/13(일) 09:00 어제 보고서');
    expect(nextTaskText(sec({ ...next, overdue: [] }), now, report)).toBe('다음은 오늘 19:30 헬스장');
    expect(nextTaskText(sec({ ...next, overdue: [] }), now, gym)).toBe('다음은 오늘 18:00 보고서');
    expect(nextTaskText(sec({ ...next, overdue: [], today: [report] }), now, report)).toBe('다음은 내일 10:00 팀 회의');
    expect(nextTaskText(sec({ ...next, overdue: [], today: [], tomorrow: [], next7Days: [] }), now)).toBe('남은 할 일이 없어요');
    expect(nextTaskText(null, now)).toBe('남은 할 일이 없어요');
  });

  it('heroFallbackTask는 마감 지남·오늘 칸에서 끝나지 않은 일 중 마감이 가장 이른 것이다', () => {
    const late = t(60, { deadline: '2026-09-13T09:00:00' });
    const report = t(61, { deadline: '2026-09-14T18:00:00' });
    const gym = t(62, { deadline: '2026-09-14T19:30:00' });
    const done = t(63, { status: 'DONE', deadline: '2026-09-14T10:00:00' });
    const tomorrow = t(64, { deadline: '2026-09-15T08:00:00' });
    const base = {
      overdue: [], today: [gym, done, report], tomorrow: [tomorrow], next7Days: [], later: [], someday: [t(65)],
    };

    expect(heroFallbackTask(sec(base))).toBe(report);
    expect(heroFallbackTask(sec({ ...base, overdue: [late] }))).toBe(late);
    expect(heroFallbackTask(sec({ ...base, today: [], overdue: [late] }))).toBe(late);
    expect(heroFallbackTask(sec({ ...base, today: [done] }))).toBeNull();
    expect(heroFallbackTask(null)).toBeNull();
  });
});

describe('rowDueText', () => {
  const now = new Date(2026, 8, 13, 10, 0);

  it('DONE은 HH:MM 완료, completedAt이 없으면 완료', () => {
    expect(rowDueText(t(1, { status: 'DONE', completedAt: '2026-09-13T09:05:00' }), now)).toBe('09:05 완료');
    expect(rowDueText(t(1, { status: 'DONE', completedAt: null }), now)).toBe('완료');
  });

  it('마감이 오늘이면 HH:MM', () => {
    expect(rowDueText(t(1, { deadline: '2026-09-13T18:00:00' }), now)).toBe('18:00');
  });

  it('그 밖은 formatDueLabel', () => {
    expect(rowDueText(t(1, { deadline: '2026-09-14T09:30:00' }), now)).toBe('내일 09:30');
    expect(rowDueText(t(1, { deadline: '2026-09-16T12:00:00' }), now)).toBe('9/16(수) 12:00');
    expect(rowDueText(t(1, { deadline: null }), now)).toBe('언젠가');
  });
});

describe('isOpen', () => {
  it('끝내거나 취소하지 않은 일만 참, 없으면 거짓', () => {
    expect(isOpen(t(1))).toBe(true);
    expect(isOpen(t(1, { status: 'IN_PROGRESS' }))).toBe(true);
    expect(isOpen(t(1, { status: 'DONE' }))).toBe(false);
    expect(isOpen(t(1, { status: 'CANCELLED' }))).toBe(false);
    expect(isOpen(null)).toBe(false);
    expect(isOpen(undefined)).toBe(false);
  });
});

describe('minutesText', () => {
  it('양수면 "n분 소요", 아니면 null', () => {
    expect(minutesText(25)).toBe('25분 소요');
    expect(minutesText(0)).toBeNull();
    expect(minutesText(-5)).toBeNull();
    expect(minutesText(null)).toBeNull();
    expect(minutesText(undefined)).toBeNull();
    expect(minutesText(Number.NaN)).toBeNull();
  });
});

describe('firstLine', () => {
  it('처음으로 비지 않은 줄을 앞뒤 공백 없이 돌려준다', () => {
    expect(firstLine('\n  둘째 줄\n셋')).toBe('둘째 줄');
    expect(firstLine('a\r\nb')).toBe('a');
  });

  it('없으면 null', () => {
    expect(firstLine(null)).toBeNull();
    expect(firstLine(undefined)).toBeNull();
    expect(firstLine('  \n ')).toBeNull();
  });
});
