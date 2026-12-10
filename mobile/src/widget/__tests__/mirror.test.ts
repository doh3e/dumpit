import {
  buildPomodoroMirror, buildThemeMirror, buildTodayMirror, clearWidgetMirrors, mirrorPomodoro, mirrorToday,
  WIDGET_UPCOMING_LIMIT, type WidgetTask,
} from '../mirror';
import { widgetNative } from '../native';
import { loadSettings } from '../../pomodoro/persistence';
import { pause, resume, type Session } from '../../pomodoro/engine';
import type { PlanningResponse, UserSettings } from '../../api/types';
import { updateTaskInPlanning } from '../../tasks/planningCache';

jest.mock('../native', () => ({
  widgetNative: {
    mirrorConfig: jest.fn(async () => {}),
    mirrorTodayTasks: jest.fn(async () => {}),
    mirrorPomodoro: jest.fn(async () => {}),
    mirrorTheme: jest.fn(async () => {}),
  },
}));

jest.mock('../../pomodoro/persistence', () => ({ loadSettings: jest.fn() }));

test('buildThemeMirror가 장착 코드를 접미사로 변환한다', () => {
  const json = JSON.parse(buildThemeMirror('dark', {
    BACKGROUND: 'bg.galaxy', POMODORO: 'pomo.candy', PLANET: 'planet.earth',
  }, false));
  expect(json).toEqual({ mode: 'dark', bgSkin: 'galaxy', pomoSkin: 'candy', planet: 'earth', highContrast: false });
});

test('buildThemeMirror가 미장착을 null로 둔다', () => {
  const json = JSON.parse(buildThemeMirror('system', null, false));
  expect(json).toEqual({ mode: 'system', bgSkin: null, pomoSkin: null, planet: null, highContrast: false });
});

test('buildThemeMirror가 고대비를 넘긴다', () => {
  const json = JSON.parse(buildThemeMirror('dark', { BACKGROUND: 'bg.ocean' }, true));
  expect(json.highContrast).toBe(true);
});

const NOW = 1_753_776_000_000;

const session: Session = {
  settings: { focusMin: 25, breakMin: 5, setsTarget: 2, longBreakMin: 15, longBreakEvery: 4 },
  anchor: NOW,
  pausedAt: null,
  taskId: null,
  taskTitle: null,
  lastSettled: 0,
};

describe('buildPomodoroMirror', () => {
  it('세션 없음 → null', () => {
    expect(buildPomodoroMirror(null, NOW)).toBeNull();
  });

  it('세션 taskId를 싣는다', () => {
    const json = JSON.parse(buildPomodoroMirror({ ...session, taskId: 't1', taskTitle: '그림' }, NOW)!);
    expect(json.taskId).toBe('t1');
  });

  it('세션 집중 시간을 싣는다 — 완료 화면이 페이즈 없이도 집중 길이를 보인다', () => {
    const running = JSON.parse(buildPomodoroMirror({ ...session, settings: { ...session.settings, focusMin: 50 } }, NOW)!);
    expect(running.focusMin).toBe(50);
    const finished = JSON.parse(buildPomodoroMirror(session, NOW + 60 * 60_000)!);
    expect(finished).toMatchObject({ done: true, phases: [], focusMin: 25 });
  });

  it('세션이 없고 설정을 주면 대기 JSON', () => {
    const idle = { ...session.settings, focusMin: 50, setsTarget: 4 };
    expect(JSON.parse(buildPomodoroMirror(null, NOW, idle)!)).toEqual({ idle: true, focusMin: 50, setsTarget: 4 });
  });

  it('세션도 설정도 없으면 null', () => {
    expect(buildPomodoroMirror(null, NOW, undefined)).toBeNull();
  });

  it('mirrorPomodoro(null)은 저장된 설정으로 대기 JSON을 보낸다', async () => {
    (loadSettings as jest.Mock).mockResolvedValue({ ...session.settings, focusMin: 50, setsTarget: 4 });
    await mirrorPomodoro(null);
    expect(JSON.parse((widgetNative!.mirrorPomodoro as jest.Mock).mock.calls.at(-1)![0])).toEqual({ idle: true, focusMin: 50, setsTarget: 4 });
  });

  it('실행 중 세션은 페이즈 타임라인을 담는다', () => {
    const json = JSON.parse(buildPomodoroMirror(session, NOW)!);
    expect(json.pausedAt).toBeNull();
    expect(json.phases.length).toBeGreaterThan(0);
    expect(json.phases[0]).toMatchObject({ kind: 'FOCUS', startsAt: NOW });
    expect(json.phases[0].endsAt).toBe(NOW + 25 * 60_000);
  });

  it('일시정지면 남은 초를 고정해 담는다', () => {
    const paused: Session = { ...session, pausedAt: NOW + 60_000 };
    const json = JSON.parse(buildPomodoroMirror(paused, NOW + 120_000)!);
    expect(json.pausedAt).toBe(NOW + 60_000);
    expect(json.remainingSecAtPause).toBe(24 * 60); // 25분 중 1분 경과 시점에 정지
  });

  // --- phaseDone/phaseTotal(+focus 변형) 데이터 계약 — phasesFrom()은 "남은" 타임라인만 담고
  // 재미러(일시정지·재개·reconcile)마다 그 시점 기준으로 재생성되므로, "이미 끝난 페이즈 수"를
  // 이 필드들이 별도로 실어보내야 위젯 세션 링·세트 도트가 재미러마다 리셋되지 않는다.
  const at = (min: number) => NOW + min * 60_000;

  it('세션 시작 시점엔 phaseDone 0, phaseTotal은 세션 전체 수로 고정된다(2세트=3페이즈)', () => {
    const json = JSON.parse(buildPomodoroMirror(session, NOW)!);
    expect(json).toMatchObject({ phaseDone: 0, phaseTotal: 3, focusDone: 0, focusTotal: 2 });
  });

  it('R1: 일시정지 중엔 pausedAt 시점으로 진행률이 고정된다(now가 흘러도 불변)', () => {
    const paused: Session = { ...session, pausedAt: at(26) }; // 집중1 완료 + 휴식1 진행 중 시점에 정지
    const soon = JSON.parse(buildPomodoroMirror(paused, at(27))!);
    const muchLater = JSON.parse(buildPomodoroMirror(paused, at(999))!);
    expect(soon).toMatchObject({ phaseDone: 1, focusDone: 1 });
    expect(muchLater).toMatchObject({ phaseDone: 1, focusDone: 1 }); // now가 흘러도 그대로
  });

  it('R2: 실행 중엔 세션 객체가 그대로여도 now만 흐르면 진행률이 전진한다(틱 재구성 전제)', () => {
    const t0 = JSON.parse(buildPomodoroMirror(session, at(10))!); // 집중1 진행 중
    const t1 = JSON.parse(buildPomodoroMirror(session, at(26))!); // 집중1 완료, 휴식1 진행 중
    const t2 = JSON.parse(buildPomodoroMirror(session, at(56))!); // 세션 종료
    expect(t0).toMatchObject({ phaseDone: 0, done: false });
    expect(t1).toMatchObject({ phaseDone: 1, focusDone: 1, done: false });
    expect(t2).toMatchObject({ phaseDone: 3, focusDone: 2, done: true });
  });

  it('R3: 일시정지→재개(재미러)해도 이미 완료한 만큼이 리셋되지 않는다', () => {
    const before = JSON.parse(buildPomodoroMirror(session, at(26))!);
    const pausedSession = pause(session, at(26));
    const resumedSession = resume(pausedSession, at(34)); // 8분 정지 후 재개(앵커 이동)
    const after = JSON.parse(buildPomodoroMirror(resumedSession, at(34))!);
    expect(after.phaseDone).toBe(before.phaseDone);
    expect(after.focusDone).toBe(before.focusDone);
    expect(after.phaseDone).toBeGreaterThan(0); // 둘 다 0인 자명한 비교가 아님을 보장
  });

  it('R4: 무한 세션(setsTarget=0)은 크래시 없이 phaseTotal/focusTotal이 null이다', () => {
    const infinite: Session = { ...session, settings: { ...session.settings, setsTarget: 0 } };
    expect(() => buildPomodoroMirror(infinite, at(130))).not.toThrow();
    const json = JSON.parse(buildPomodoroMirror(infinite, at(130))!);
    expect(json.phaseTotal).toBeNull();
    expect(json.focusTotal).toBeNull();
    expect(json.phaseDone).toBeGreaterThan(0);
    expect(json.phases.length).toBeGreaterThan(0);
  });
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('fs');
// tsconfig types가 jest뿐이라 Node 전역이 선언돼 있지 않다 — cwd에 기대지 않으려고 __dirname을 쓴다
declare const __dirname: string;

// 위젯 Kotlin 테스트(TodaySnapshotBuilderTest)도 같은 두 파일을 읽는다 — 골든은 손으로 고치지 않는다
const FIXTURES = `${__dirname}/../../../modules/dumpit-widget/android/src/test/resources/widget-fixtures`;
const readFixture = (name: string) => JSON.parse(readFileSync(`${FIXTURES}/${name}`, 'utf8'));
const fixturePlanning = (): PlanningResponse => readFixture('planning.json');

// 마감은 기기 로컬 벽시계로 읽으므로 now도 로컬 필드로 만든다(시간대가 달라도 같은 결과)
const FIXTURE_NOW = new Date(2026, 11, 10, 14, 20);

type Snapshot = {
  v: number; updatedAt: number; loggedIn: boolean; startHour: number; endHour: number;
  suggestedId: string | null; tasks: WidgetTask[];
};

function snapshot(
  data: PlanningResponse = fixturePlanning(),
  opts: Partial<Parameters<typeof buildTodayMirror>[1]> = {},
): Snapshot {
  return JSON.parse(buildTodayMirror(data, { now: FIXTURE_NOW, startHour: 9, endHour: 22, focusTaskId: 't-focus', ...opts }));
}
const ids = (s: Snapshot) => s.tasks.map((t) => t.taskId);
const taskOf = (s: Snapshot, id: string) => s.tasks.find((t) => t.taskId === id);
const sectionTask = (data: PlanningResponse, id: string) =>
  Object.values(data.sections).flat().find((t) => t.taskId === id)!;
const lastSent = () => JSON.parse((widgetNative!.mirrorTodayTasks as jest.Mock).mock.calls.at(-1)![0]);

describe('buildTodayMirror', () => {
  it('골든 픽스처와 같다', () => {
    const s = snapshot();
    expect(s.updatedAt).toBe(FIXTURE_NOW.getTime());
    expect({ ...s, updatedAt: 0 }).toEqual(readFixture('today_snapshot_v2.golden.json'));
  });

  it('취소는 어디에도 없다', () => {
    const data = fixturePlanning();
    const cancelled = sectionTask(data, 't-cancel');
    data.nowSuggestion.task = cancelled;
    data.sections.tomorrow.push(cancelled);
    expect(ids(snapshot(data, { focusTaskId: 't-cancel' }))).not.toContain('t-cancel');
  });

  it('마감 지남·오늘 칸만 hero, 내일 칸은 next만', () => {
    const s = snapshot();
    expect(s.tasks.filter((t) => t.hero).map((t) => t.taskId)).toEqual(['t-late', 't-slide', 't-gym', 't-book', 't-bad']);
    expect(taskOf(s, 't-tmr')).toMatchObject({ hero: false, next: true });
  });

  it('오늘 끝낸 일은 data.tasks에서 done으로 들어온다', () => {
    const data = fixturePlanning();
    data.sections.recentDone = [];
    const s = snapshot(data);
    expect(taskOf(s, 't-meet')).toMatchObject({ done: true, hero: false, next: false });
    expect(taskOf(s, 't-lunch')).toMatchObject({ done: true, hero: false, next: false });
  });

  it('추천은 data.tasks 최신본을 따른다', () => {
    const data = updateTaskInPlanning(fixturePlanning(), 't-slide', { status: 'DONE' });
    expect(data.nowSuggestion.task?.status).toBe('IN_PROGRESS');
    const s = snapshot(data);
    expect(s.suggestedId).toBe('t-slide');
    expect(taskOf(s, 't-slide')).toMatchObject({ done: true });

    const someday = fixturePlanning();
    someday.nowSuggestion.task = sectionTask(someday, 't-focus');
    const renamed = updateTaskInPlanning(someday, 't-focus', { title: '회의록 정리 끝', status: 'DONE' });
    const t = taskOf(snapshot(renamed, { focusTaskId: null }), 't-focus');
    expect(t).toMatchObject({ title: '회의록 정리 끝', done: true });
  });

  it('추천이 data.tasks에 없으면 추천 원본을 쓴다', () => {
    const data = fixturePlanning();
    data.nowSuggestion.task = { ...sectionTask(data, 't-focus'), taskId: 't-only-suggested', title: '추천에만 있는 일' };
    const s = snapshot(data);
    expect(s.suggestedId).toBe('t-only-suggested');
    expect(taskOf(s, 't-only-suggested')).toMatchObject({ title: '추천에만 있는 일', hero: false, next: false });
  });

  it('칸에 없는 집중 할 일도 들어온다', () => {
    expect(taskOf(snapshot(), 't-focus')).toEqual({
      taskId: 't-focus', title: '주간 회의록 정리', deadline: null, done: false, category: 'chore', hero: false, next: false,
    });
    expect(ids(snapshot(undefined, { focusTaskId: null }))).not.toContain('t-focus');
    expect(ids(snapshot(undefined, { focusTaskId: 't-missing' }))).not.toContain('t-missing');
  });

  it('다음 일은 마감순 5개까지', () => {
    const data = fixturePlanning();
    const extra = (taskId: string, deadline: string) => ({ ...sectionTask(data, 't-gym'), taskId, title: taskId, deadline });
    // 칸 순서가 마감순과 다르다 — 칸 순서로 자르면 t-night가, 마감순이면 t-early가 들어간다
    data.sections.today.unshift(extra('t-night', '2026-12-10T23:00:00'));
    data.sections.today.push(extra('t-early', '2026-12-10T15:30:00'));
    const s = snapshot(data);
    expect(WIDGET_UPCOMING_LIMIT).toBe(5);
    expect(s.tasks.filter((t) => t.next).map((t) => t.taskId)).toEqual(['t-late', 't-slide', 't-gym', 't-book', 't-early']);
    expect(taskOf(s, 't-night')).toMatchObject({ hero: true, next: false });
    expect(ids(s)).not.toContain('t-tmr');
  });

  it('마감 정규화 — 문자열·Jackson 배열은 "YYYY-MM-DDTHH:mm", 못 읽으면 null', () => {
    const s = snapshot();
    expect(taskOf(s, 't-late')!.deadline).toBe('2026-12-09T18:00');
    expect(taskOf(s, 't-lunch')!.deadline).toBe('2026-12-10T12:30');
    expect(taskOf(s, 't-bad')!.deadline).toBeNull();
  });

  it('활동시간 22~2는 9~22', () => {
    expect(snapshot(undefined, { startHour: 22, endHour: 2 })).toMatchObject({ startHour: 9, endHour: 22 });
    expect(snapshot(undefined, { startHour: 7, endHour: 23 })).toMatchObject({ startHour: 7, endHour: 23 });
  });

  it('분류는 catKey, 모르면 other', () => {
    const data = fixturePlanning();
    (sectionTask(data, 't-gym') as { category: unknown }).category = 'SPACE';
    (sectionTask(data, 't-book') as { category: unknown }).category = null;
    const s = snapshot(data);
    expect(taskOf(s, 't-lunch')!.category).toBe('appointment');
    expect(taskOf(s, 't-bad')!.category).toBe('hobby');
    expect(taskOf(s, 't-gym')!.category).toBe('other');
    expect(taskOf(s, 't-book')!.category).toBe('other');
  });
});

describe('mirrorToday', () => {
  it('settings 없음 9~22', async () => {
    await mirrorToday(fixturePlanning(), undefined, null);
    expect(lastSent()).toMatchObject({ v: 2, loggedIn: true, startHour: 9, endHour: 22 });
    expect(ids(lastSent())).not.toContain('t-focus');
  });

  it('설정 활동시간과 집중 할 일 id를 넘긴다', async () => {
    const settings = { routineStartHour: 7, routineEndHour: 23 } as UserSettings;
    await mirrorToday(fixturePlanning(), settings, 't-focus');
    expect(lastSent()).toMatchObject({ startHour: 7, endHour: 23 });
    expect(ids(lastSent())).toContain('t-focus');
  });
});

describe('clearWidgetMirrors', () => {
  it('로그아웃 스냅샷 — v2 빈 목록, 활동시간 9~22', async () => {
    await clearWidgetMirrors();
    expect(widgetNative!.mirrorTodayTasks).toHaveBeenCalledWith(
      JSON.stringify({ v: 2, updatedAt: 0, loggedIn: false, startHour: 9, endHour: 22, suggestedId: null, tasks: [] }),
    );
    expect(widgetNative!.mirrorPomodoro).toHaveBeenCalledWith(null);
  });

  it('장착 스킨 유출 방지를 위해 테마도 비운다 (mode는 system 고정 — 기기 설정이라 초기화 무관, 고대비는 끔)', async () => {
    await clearWidgetMirrors();
    expect(widgetNative!.mirrorTheme).toHaveBeenCalledWith(
      JSON.stringify({ mode: 'system', bgSkin: null, pomoSkin: null, planet: null, highContrast: false }),
    );
  });
});
