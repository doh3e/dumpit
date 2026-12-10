import { widgetNative } from './native';
import { API_BASE_URL } from '../api/client';
import { deriveState, phasesFrom, phaseProgress, type PomodoroSettings, type Session } from '../pomodoro/engine';
import { loadSettings } from '../pomodoro/persistence';
import type { PlanningResponse, TaskResponse, UserSettings } from '../api/types';
import type { PixelCatKey } from '../assets/pixel/icons.generated';
import { CATEGORIES } from '../tasks/constants';
import { parseDate, toLocalDateTimeString } from '../tasks/dates';
import { sortByDeadline } from '../tasks/grouping';
import { todayGroup } from '../tasks/heroModel';
import { activeHours, DEFAULT_END_HOUR, DEFAULT_START_HOUR } from '../tasks/orbit';
import { isOpen } from '../tasks/taskTabs';
import { skinKey } from '../theme/skins';
import type { ThemeMode } from '../theme/context';
import type { Equipments } from '../theme/compose';

const PHASE_HORIZON = 12; // 알림 플랜 ROLLING_PHASES(6)보다 넉넉히 — 위젯은 조회만 하므로 저렴

export async function mirrorConfig(): Promise<void> {
  await widgetNative?.mirrorConfig(JSON.stringify({ apiBaseUrl: API_BASE_URL }));
}

/** 순수 — 렌더 밖(스토어 훅·구독 콜백)에서 now를 주입해 호출한다 */
export function buildPomodoroMirror(
  session: Session | null,
  now: number,
  idleSettings?: PomodoroSettings,
): string | null {
  if (!session) {
    // 대기 JSON엔 phases가 없다 — Kotlin PomodoroSnapshot.from은 이를 세션 없음(null)으로 읽는다
    return idleSettings
      ? JSON.stringify({ idle: true, focusMin: idleSettings.focusMin, setsTarget: idleSettings.setsTarget })
      : null;
  }
  const d = deriveState(session, now);
  // phaseDone/focusDone(+total)은 phasesFrom()이 못 담는 "이미 끝난 만큼"을 실어보낸다 — 위젯
  // 세션 링·세트 도트가 재미러(일시정지·재개·reconcile)마다 리셋되던 버그의 원인이 이 누락이었다.
  const progress = phaseProgress(session, now);
  return JSON.stringify({
    taskId: session.taskId,
    taskTitle: session.taskTitle,
    pausedAt: session.pausedAt,
    remainingSecAtPause: session.pausedAt != null ? d.remainingSec : null,
    done: d.phase === 'DONE',
    phases: phasesFrom(session, now, PHASE_HORIZON),
    phaseDone: progress.done,
    phaseTotal: progress.total,
    focusDone: progress.focusDone,
    focusTotal: progress.focusTotal,
    // 완료 미러는 phases가 비어 있다 — 위젯 완료 화면이 집중 길이를 보이려면 따로 실어야 한다
    focusMin: session.settings.focusMin,
  });
}

export async function mirrorPomodoro(session: Session | null): Promise<void> {
  if (!widgetNative) return;
  const idle = session ? undefined : await loadSettings();
  await widgetNative.mirrorPomodoro(buildPomodoroMirror(session, Date.now(), idle));
}

/** 세션이 없을 때 설정이 바뀌면 위젯 대기 화면(집중 시간·세트)을 갱신한다 */
export async function mirrorPomodoroIdle(settings: PomodoroSettings): Promise<void> {
  await widgetNative?.mirrorPomodoro(buildPomodoroMirror(null, Date.now(), settings));
}

/**
 * hero: 마감 지남·오늘 칸(추천이 비었을 때 히어로 후보). next: 다음 줄 후보(마감순 앞 WIDGET_UPCOMING_LIMIT개).
 * 히어로·궤도·행은 위젯이 그릴 때 이 목록으로 계산한다(집중 전환·자정을 그리는 시각 기준으로).
 */
export type WidgetTask = {
  taskId: string;
  title: string;
  deadline: string | null;
  done: boolean;
  category: PixelCatKey;
  hero: boolean;
  next: boolean;
};

export const WIDGET_UPCOMING_LIMIT = 5;

const HERO_SECTIONS = ['overdue', 'today'] as const;
const UPCOMING_SECTIONS = ['overdue', 'today', 'tomorrow', 'next7Days', 'later'] as const;

/** 서버가 Jackson 배열로 보내도 문자열로 맞춘다. 못 읽는 마감은 마감 없음으로 보낸다 */
function widgetDeadline(value: TaskResponse['deadline'] | number[]): string | null {
  const date = parseDate(value);
  return date ? toLocalDateTimeString(date) : null;
}

function widgetCategory(value: string | null | undefined): PixelCatKey {
  return CATEGORIES.find((c) => c.value === value)?.catKey ?? 'other';
}

/**
 * 오늘 할 일 위젯 스냅샷 v2.
 * 모으는 규칙은 위젯 TodaySnapshot.kt buildTodaySnapshot과 같아야 한다 — 골든 픽스처
 * (modules/dumpit-widget/android/src/test/resources/widget-fixtures)가 둘을 묶는다.
 */
export function buildTodayMirror(
  data: PlanningResponse,
  opts: { now: Date; startHour?: number | null; endHour?: number | null; focusTaskId?: string | null },
): string {
  const { now, focusTaskId } = opts;
  const tasks = data.tasks ?? [];
  const sections = data.sections;
  const collected = new Map<string, WidgetTask>();
  const add = (task: TaskResponse | null | undefined, hero: boolean, next = false) => {
    if (!task || task.status === 'CANCELLED') return;
    const seen = collected.get(task.taskId);
    if (seen) {
      seen.next = seen.next || next;
      return;
    }
    collected.set(task.taskId, {
      taskId: task.taskId,
      title: task.title,
      deadline: widgetDeadline(task.deadline),
      done: task.status === 'DONE',
      category: widgetCategory(task.category),
      hero,
      next,
    });
  };

  HERO_SECTIONS.forEach((key) => sections?.[key]?.forEach((t) => add(t, true)));
  todayGroup(tasks, now).forEach((t) => add(t, false));
  const suggested = data.nowSuggestion?.task ?? null;
  // 낙관 갱신은 planning.tasks에만 반영되므로 추천 원본 대신 같은 id의 최신본을 쓴다(heroModel과 같은 규칙)
  add(suggested ? tasks.find((t) => t.taskId === suggested.taskId) ?? suggested : null, false);
  if (focusTaskId != null) add(tasks.find((t) => t.taskId === focusTaskId), false);
  const upcoming = UPCOMING_SECTIONS.flatMap((key) => sections?.[key] ?? [])
    .filter((t) => isOpen(t) && parseDate(t.deadline) != null);
  sortByDeadline(upcoming).slice(0, WIDGET_UPCOMING_LIMIT).forEach((t) => add(t, false, true));

  const hours = activeHours(opts.startHour, opts.endHour);
  return JSON.stringify({
    v: 2,
    updatedAt: now.getTime(),
    loggedIn: true,
    startHour: hours.start,
    endHour: hours.end,
    suggestedId: suggested?.taskId ?? null,
    tasks: [...collected.values()],
  });
}

export async function mirrorToday(
  data: PlanningResponse,
  settings: UserSettings | undefined,
  focusTaskId: string | null,
): Promise<void> {
  await widgetNative?.mirrorTodayTasks(buildTodayMirror(data, {
    now: new Date(),
    startHour: settings?.routineStartHour,
    endHour: settings?.routineEndHour,
    focusTaskId,
  }));
}

/** PLANET 코드는 스킨 7종 목록에 없으므로 skinKey를 못 쓴다 — 접미사만 딴다 */
function codeSuffix(code: string | null | undefined): string | null {
  return code ? code.split('.').pop() ?? null : null;
}

export function buildThemeMirror(mode: ThemeMode, equipments: Equipments, highContrast: boolean): string {
  return JSON.stringify({
    mode,
    bgSkin: skinKey(equipments?.BACKGROUND),
    pomoSkin: skinKey(equipments?.POMODORO),
    planet: codeSuffix(equipments?.PLANET),
    highContrast,
  });
}

export async function mirrorTheme(mode: ThemeMode, equipments: Equipments, highContrast: boolean): Promise<void> {
  await widgetNative?.mirrorTheme(buildThemeMirror(mode, equipments, highContrast));
}

/**
 * 로그아웃 시 위젯 미러를 비운다 — 지우지 않으면 다음 401 응답까지(최대 30분)
 * 이전 유저의 할 일 목록이 위젯에 그대로 남는다.
 * updatedAt은 0 고정 — 로그아웃 스냅샷은 시각 정보가 필요 없어 Date.now() 규약을 적용하지 않는다.
 */
export async function clearWidgetMirrors(): Promise<void> {
  await widgetNative?.mirrorTodayTasks(JSON.stringify({
    v: 2, updatedAt: 0, loggedIn: false, startHour: DEFAULT_START_HOUR, endHour: DEFAULT_END_HOUR,
    suggestedId: null, tasks: [],
  }));
  await widgetNative?.mirrorPomodoro(null);
  // 장착 스킨 유출 방지(다음 계정에 이전 테마가 보이면 안 됨) — mode는 기기 설정값이라 초기화와 무관하므로 system 고정
  await widgetNative?.mirrorTheme(JSON.stringify({ mode: 'system', bgSkin: null, pomoSkin: null, planet: null, highContrast: false }));
}
