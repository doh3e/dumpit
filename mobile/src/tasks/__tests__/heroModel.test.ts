import type { PlanningResponse, PlanningSections, TaskResponse } from '../../api/types';
import { completesToday, heroModel, todayGroup } from '../heroModel';
import { rowDueText } from '../taskTabs';

const NOW = new Date(2026, 11, 9, 14, 0);
type Extra = Record<string, unknown>;
const t = (taskId: number, extra: Extra = {}) => ({
  taskId: String(taskId), title: `일${taskId}`, status: 'TODO', description: null, deadline: null, ...extra,
}) as unknown as TaskResponse;

function planning(o: {
  tasks?: TaskResponse[]; suggestion?: TaskResponse | null; sections?: Partial<Record<keyof PlanningSections, TaskResponse[]>>;
}): PlanningResponse {
  return {
    tasks: o.tasks ?? [],
    nowSuggestion: { task: o.suggestion ?? null },
    sections: { overdue: [], today: [], tomorrow: [], next7Days: [], later: [], someday: [], recentDone: [], ...o.sections },
  } as unknown as PlanningResponse;
}

describe('todayGroup', () => {
  it('취소를 빼고 마감이 now와 같은 날인 것만', () => {
    const list = [
      t(1, { deadline: '2026-12-09T09:00:00' }),
      t(2, { deadline: '2026-12-09T09:00:00', status: 'CANCELLED' }),
      t(3, { deadline: '2026-12-10T09:00:00' }),
      t(4),
    ];
    expect(todayGroup(list, NOW).map((x) => x.taskId)).toEqual(['1']);
  });
});

describe('completesToday', () => {
  const today = (id: number, extra: Extra = {}) => t(id, { deadline: '2026-12-09T18:00:00', ...extra });

  it('오늘 묶음에서 이 일만 남았으면 참 — 취소·다른 날·마감 없는 일은 세지 않는다', () => {
    const list = [
      today(1),
      today(2, { status: 'DONE' }),
      today(3, { status: 'CANCELLED' }),
      t(4, { deadline: '2026-12-10T09:00:00' }),
      t(5),
    ];
    expect(completesToday(list, '1', NOW)).toBe(true);
  });

  it('오늘 다른 일이 남았거나, 이 일이 오늘 묶음이 아니면 거짓', () => {
    expect(completesToday([today(1), today(2)], '1', NOW)).toBe(false);
    expect(completesToday([today(1, { status: 'DONE' }), t(4, { deadline: '2026-12-10T09:00:00' })], '4', NOW)).toBe(false);
    expect(completesToday([], '1', NOW)).toBe(false);
  });
});

describe('heroModel', () => {
  it('제안 태스크는 task 상태, HH:MM, 설명 첫 줄', () => {
    const s = t(1, { deadline: '2026-12-09T18:30:00', description: '\n  첫 줄\n둘째' });
    const m = heroModel(planning({ tasks: [s], suggestion: s, sections: { today: [s] } }), null, NOW);
    expect(m).toMatchObject({ state: 'task', dueText: '18:30', overdue: false, description: '첫 줄' });
    expect(m.task?.taskId).toBe('1');
  });

  it('마감이 없으면 dueText는 null', () => {
    const s = t(1);
    expect(heroModel(planning({ tasks: [s], suggestion: s }), null, NOW).dueText).toBeNull();
  });

  it('마감이 지났으면 overdue, 내일이면 내일 HH:MM', () => {
    const past = t(1, { deadline: '2026-12-09T09:00:00' });
    expect(heroModel(planning({ tasks: [past], suggestion: past }), null, NOW)).toMatchObject({ overdue: true, dueText: '09:00' });
    const tomorrow = t(2, { deadline: '2026-12-10T09:00:00' });
    expect(heroModel(planning({ tasks: [tomorrow], suggestion: tomorrow }), null, NOW)).toMatchObject({ overdue: false, dueText: '내일 09:00' });
  });

  it('마감 글자는 목록 행과 같은 rowDueText — 오늘은 HH:MM', () => {
    const deadlines = ['2026-12-09T18:30:00', '2026-12-09T09:00:00', '2026-12-08T09:00:00', '2026-12-10T09:00:00',
      '2026-12-15T12:00:00'];
    for (const deadline of deadlines) {
      const s = t(1, { deadline });
      const { dueText } = heroModel(planning({ tasks: [s], suggestion: s }), null, NOW);
      expect([deadline, dueText]).toEqual([deadline, rowDueText(s, NOW)]);
    }
    expect(rowDueText(t(1, { deadline: '2026-12-09T18:30:00' }), NOW)).toBe('18:30');
  });

  it('마감을 해석하지 못하면 dueText는 null이고 마감 없음과 같다', () => {
    const bad = t(1, { deadline: 'not-a-date' });
    const m = heroModel(planning({ tasks: [bad], suggestion: bad }), null, NOW);
    expect(m.dueText).toBeNull();
    expect(m.overdue).toBe(false);
    const none = t(2);
    expect(heroModel(planning({ tasks: [none], suggestion: none }), null, NOW).dueText).toBeNull();
  });

  it('낙관 갱신으로 제안이 DONE이 되면 planning.tasks의 최신본을 따른다(완주)', () => {
    const stale = t(1, { deadline: '2026-12-09T18:00:00' });
    const fresh = { ...stale, status: 'DONE' } as TaskResponse;
    const m = heroModel(planning({ tasks: [fresh], suggestion: stale }), null, NOW);
    expect(m.state).toBe('done');
    expect(m.task).toBeNull();
  });

  it('제안이 DONE이 되고 오늘 묶음이 없으면 empty', () => {
    const stale = t(1, { deadline: '2026-12-12T18:00:00' });
    const fresh = { ...stale, status: 'DONE' } as TaskResponse;
    expect(heroModel(planning({ tasks: [fresh], suggestion: stale }), null, NOW).state).toBe('empty');
  });

  it('오늘 모두 DONE이면 done이고 다음 줄은 내일 일', () => {
    const done = t(1, { deadline: '2026-12-09T10:00:00', status: 'DONE' });
    const next = t(2, { deadline: '2026-12-10T09:00:00', title: '내일 일' });
    const m = heroModel(planning({ tasks: [done, next], sections: { tomorrow: [next] } }), null, NOW);
    expect(m.state).toBe('done');
    expect(m.nextText).toBe('다음은 내일 09:00 내일 일');
  });

  it('집중 태스크가 있으면 완주여도 task이고 그 태스크', () => {
    const done = t(1, { deadline: '2026-12-09T10:00:00', status: 'DONE' });
    const focus = t(2, { deadline: '2026-12-09T11:00:00', status: 'IN_PROGRESS' });
    const m = heroModel(planning({ tasks: [done, focus] }), '2', NOW);
    expect(m.state).toBe('task');
    expect(m.task?.taskId).toBe('2');
  });

  it('끝난 집중 태스크는 무시한다', () => {
    const done = t(1, { deadline: '2026-12-09T10:00:00', status: 'DONE' });
    expect(heroModel(planning({ tasks: [done] }), '1', NOW).state).toBe('done');
  });

  it('집중이 제안보다 앞선다', () => {
    const s = t(1, { deadline: '2026-12-09T18:00:00' });
    const f = t(2, { deadline: '2026-12-09T20:00:00' });
    expect(heroModel(planning({ tasks: [s, f], suggestion: s }), '2', NOW).task?.taskId).toBe('2');
  });

  it('제안이 없으면 마감 지남·오늘 중 가장 이른 열린 일로 대신한다', () => {
    const a = t(1, { deadline: '2026-12-09T20:00:00' });
    const b = t(2, { deadline: '2026-12-08T09:00:00' });
    const m = heroModel(planning({ tasks: [a, b], sections: { overdue: [b], today: [a] } }), null, NOW);
    expect(m).toMatchObject({ state: 'task', overdue: true });
    expect(m.task?.taskId).toBe('2');
  });

  it('남은 일이 오늘·지남에 없으면 empty, 다음 줄은 내일 이후 일', () => {
    const next = t(5, { deadline: '2026-12-11T10:00:00', title: '모레 일' });
    const m = heroModel(planning({ tasks: [next], sections: { next7Days: [next] } }), null, NOW);
    expect(m.state).toBe('empty');
    expect(m.nextText).toBe('다음은 12/11(금) 10:00 모레 일');
  });

  it('task 상태의 다음 줄은 히어로 일을 뺀다', () => {
    const a = t(1, { deadline: '2026-12-09T15:00:00' });
    const b = t(2, { deadline: '2026-12-09T16:00:00', title: '두번째' });
    const m = heroModel(planning({ tasks: [a, b], suggestion: a, sections: { today: [a, b] } }), null, NOW);
    expect(m.nextText).toBe('다음은 오늘 16:00 두번째');
  });

  it('아무것도 없으면 empty와 남은 일 없음', () => {
    expect(heroModel(planning({}), null, NOW)).toMatchObject({ state: 'empty', task: null, dueText: null, nextText: '남은 할 일이 없어요' });
  });
});
