import type { PlanningResponse } from '../../api/types';
import { CATEGORIES } from '../../tasks/constants';
import { parseDate } from '../../tasks/dates';
import { sortByDeadline } from '../../tasks/grouping';
import { heroModel, todayGroup } from '../../tasks/heroModel';
import { activeHours, layoutOrbitDots, orbitLabelGap, orbitPos, toOrbitItem } from '../../tasks/orbit';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync, writeFileSync } = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pomodoroModeLabel } = require('../../../../frontend/src/utils/pomodoroCycle.js');
// tsconfig types가 jest뿐이라 Node 전역이 선언돼 있지 않다 — cwd에 기대지 않으려고 __dirname을 쓴다
declare const __dirname: string;

/*
 * 위젯 Kotlin이 앱 규칙을 옮겨 쓰는 곳(TodayModel.kt·WidgetDates.kt·WidgetOrbit.kt·PomodoroWidget.kt 모드 글자)의 기대값.
 * 앱·웹 함수로 만들고 Kotlin 테스트(TodayModelTest·WidgetOrbitTest·PomodoroWidgetLayoutTest)가 같은 파일을 읽는다.
 * 규칙을 바꿨으면 UPDATE_WIDGET_FIXTURES=1 npx jest widgetRuleFixture로 다시 쓰고 Kotlin 테스트를 돌린다 — 손으로 고치지 않는다.
 */
const FIXTURES = `${__dirname}/../../../modules/dumpit-widget/android/src/test/resources/widget-fixtures`;
const EXPECTED = 'today_model.expected.json';
const readFixture = (name: string) => JSON.parse(readFileSync(`${FIXTURES}/${name}`, 'utf8'));

// Kotlin은 골든 스냅샷(14:20에 집중 t-focus로 만든 것)을 이 시각들에 그린다 — 자정을 넘긴 렌더를 함께 본다
const TIMES = ['2026-12-10T14:20', '2026-12-10T23:59', '2026-12-11T00:05'];
const FOCUS_IDS = [null, 't-focus'];

// 위젯 궤도선 폭 = 판 안쪽 226 − 줄 좌우 들임 2×2. 앱 OrbitLine은 잰 줄 폭을 그대로 쓴다
const ORBIT_WIDTH_DP = 222;

const at = (value: string): Date => parseDate(value)!;

function withoutSuggestion(planning: PlanningResponse): PlanningResponse {
  return { ...planning, nowSuggestion: { ...planning.nowSuggestion, task: null } };
}

function todayCases(planning: PlanningResponse) {
  return TIMES.flatMap((time) => [true, false].flatMap((suggested) => FOCUS_IDS.map((focusTaskId) => {
    const now = at(time);
    const data = suggested ? planning : withoutSuggestion(planning);
    const hero = heroModel(data, focusTaskId, now);
    return {
      now: time,
      suggested,
      focusTaskId,
      state: hero.state,
      heroId: hero.task?.taskId ?? null,
      dueText: hero.dueText,
      overdue: hero.overdue,
      nextText: hero.nextText,
      todayIds: sortByDeadline(todayGroup(data.tasks, now)).map((t) => t.taskId),
    };
  })));
}

/** 홈과 같은 길 — todayGroup → toOrbitItem → layoutOrbitDots. 시안 다섯 점(10:00·12:30 끝냄, 17:00·19:00·21:00)이다 */
function orbitCase(planning: PlanningResponse) {
  const time = TIMES[0];
  const now = at(time);
  const { start, end } = activeHours(9, 22);
  const gap = orbitLabelGap(ORBIT_WIDTH_DP);
  const dots = layoutOrbitDots(todayGroup(planning.tasks, now).map(toOrbitItem), start, end, gap);
  return {
    now: time,
    startHour: start,
    endHour: end,
    widthDp: ORBIT_WIDTH_DP,
    labelGap: gap,
    nowPos: orbitPos(now, start, end),
    dots: dots.map((d) => ({ id: d.item.id, time: d.time, pos: d.pos, done: d.item.done, labelHidden: d.labelHidden })),
  };
}

type ModeCase = { phase: 'IDLE' | 'FOCUS' | 'BREAK' | 'PAUSED'; index: number; setsTarget: number };

// 완료(DONE)는 웹 모드 글자에 없어 넣지 않는다
const MODE_CASES: ModeCase[] = [
  { phase: 'IDLE', index: 1, setsTarget: 4 },
  { phase: 'IDLE', index: 1, setsTarget: 1 },
  { phase: 'IDLE', index: 1, setsTarget: 0 },
  { phase: 'FOCUS', index: 2, setsTarget: 4 },
  { phase: 'FOCUS', index: 4, setsTarget: 4 },
  { phase: 'BREAK', index: 2, setsTarget: 4 },
  { phase: 'FOCUS', index: 3, setsTarget: 0 },
  { phase: 'BREAK', index: 2, setsTarget: 0 },
  { phase: 'FOCUS', index: 3, setsTarget: 2 },
  { phase: 'PAUSED', index: 2, setsTarget: 4 },
];

/** 웹 currentSet은 끝낸 집중 수다 — 집중 n회차는 n − 1, 그 뒤 휴식은 n */
function webModeLabel({ phase, index, setsTarget }: ModeCase): string {
  const total = 1500;
  return pomodoroModeLabel({
    running: phase === 'FOCUS' || phase === 'BREAK',
    mode: phase === 'BREAK' ? 'BREAK' : 'FOCUS',
    remaining: phase === 'IDLE' ? total : total - 60,
    total,
    currentSet: phase === 'BREAK' ? index : index - 1,
    setsTarget,
  });
}

function buildExpected() {
  const planning: PlanningResponse = readFixture('planning.json');
  return {
    today: todayCases(planning),
    orbit: orbitCase(planning),
    modeLabels: MODE_CASES.map((c) => ({ ...c, label: webModeLabel(c) })),
  };
}

describe('위젯 규칙 기대값 픽스처', () => {
  it('앱·웹 규칙으로 만든 값과 같다', () => {
    const expected = buildExpected();
    if (process.env.UPDATE_WIDGET_FIXTURES === '1') {
      writeFileSync(`${FIXTURES}/${EXPECTED}`, `${JSON.stringify(expected, null, 2)}\n`);
    }
    expect(readFixture(EXPECTED)).toEqual(expected);
  });

  it('골든 스냅샷은 분류 8종을 모두 싣는다 — 위젯 CATEGORY_KEYS 표류를 골든 비교가 잡는다', () => {
    const golden = readFixture('today_snapshot_v2.golden.json');
    const categories = new Set(golden.tasks.map((t: { category: string }) => t.category));
    expect(categories).toEqual(new Set(CATEGORIES.map((c) => c.catKey)));
  });
});
