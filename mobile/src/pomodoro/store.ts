import { settlePomodoro, startPomodoroPlan } from '../api/pomodoro';
import { patchTask } from '../api/tasks';
import type { TaskStatus } from '../api/types';
import {
  clampSettings, deriveState, pause, resume,
  type PomodoroSettings, type Session,
} from './engine';
import { buildNotificationPlan } from './notificationPlan';
import * as notifications from './notifications';
import * as persistence from './persistence';
import { mirrorPomodoro } from '../widget/mirror';

/**
 * 뽀모도로 세션 컨트롤러 — 모듈 싱글턴 pub/sub (웹 pomodoroFocus 패턴).
 * 시간·전이는 engine이, 알림 내용은 notificationPlan이 결정하고 여기는 순서만 오케스트레이션한다.
 */
export type SettleResult = { coins: number; settledSessions: number };

let session: Session | null = null;
let loaded = false;
const listeners = new Set<() => void>();

// 콜드스타트·백그라운드 복귀 정산 결과는 호출자가 UI 밖일 수 있어 보류해 두고
// 첫 소비자(홈 구독)가 가져간다 — 토스트·코인 뱃지 갱신 누락 방지
let pendingSettle: SettleResult | null = null;

export function takePendingSettleResult(): SettleResult | null {
  const r = pendingSettle;
  pendingSettle = null;
  return r;
}

function emit() {
  listeners.forEach((fn) => fn());
}

export function getSession(): Session | null {
  return session;
}

/** 저장된 세션을 한 번이라도 읽었는가 — 읽기 전의 null은 "세션 없음"이 아니다 */
export function isPomodoroLoaded(): boolean {
  return loaded;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function setSession(next: Session | null): Promise<void> {
  session = next;
  if (next) await persistence.saveSession(next);
  else await persistence.clearSession();
  emit();
  void mirrorPomodoro(next); // 위젯 미러 — 실패는 무시(fire-and-forget)
}

/** 앱 시작 1회 — 저장된 세션 복원 후 밀린 정산까지 */
export async function initPomodoro(): Promise<SettleResult | null> {
  session = await persistence.loadSession();
  loaded = true;
  emit();
  void mirrorPomodoro(session);
  return reconcile();
}

export async function startSession(
  settings: PomodoroSettings,
  task: { taskId: string; title: string; status: TaskStatus } | null,
): Promise<void> {
  const s = clampSettings(settings);
  await notifications.ensureChannels();
  await startPomodoroPlan({
    focusMinutes: s.focusMin,
    breakMinutes: s.breakMin,
    longBreakMinutes: s.longBreakMin,
    longBreakEvery: s.longBreakEvery,
    setsTarget: s.setsTarget,
  });
  if (task && task.status === 'TODO') {
    // 집중 시작 = "손댄 일" 기록 (수동 시작 없음 정책) — 실패해도 타이머는 진행
    try { await patchTask(task.taskId, { status: 'IN_PROGRESS' }); } catch { /* 무시 */ }
  }
  const next: Session = {
    settings: s,
    anchor: Date.now(),
    pausedAt: null,
    taskId: task?.taskId ?? null,
    taskTitle: task?.title ?? null,
    lastSettled: 0,
  };
  await setSession(next);
  await notifications.applyPlan(buildNotificationPlan(next, Date.now()));
}

export async function pauseSession(): Promise<void> {
  if (!session) return;
  const next = pause(session, Date.now());
  await setSession(next);
  await notifications.applyPlan(buildNotificationPlan(next, Date.now()));
}

export async function resumeSession(): Promise<void> {
  if (!session) return;
  const next = resume(session, Date.now());
  await setSession(next);
  await notifications.applyPlan(buildNotificationPlan(next, Date.now()));
}

/**
 * 리셋 — 지금까지 완료분을 정산(finished)하고 세션·알림을 걷는다.
 * 미정산 세트가 있는데 정산이 실패(오프라인)하면 세션을 보존하고 false 반환 — 코인 소실 방지.
 */
export async function resetSession(): Promise<boolean> {
  if (!session) return true;
  const derived = deriveState(session, Date.now());
  const hasUnsettled = derived.completedFocusCount > session.lastSettled;
  try {
    await settlePomodoro(derived.completedFocusCount, true);
  } catch {
    if (hasUnsettled) return false;
    // 정산할 게 없으면 서버 잔재는 다음 start가 덮으므로 로컬만 정리해도 안전
  }
  await notifications.cancelAll();
  await setSession(null);
  return true;
}

/**
 * 복귀 정산 — 백그라운드에서 지나간 세트를 서버에 델타 청구하고 알림 창을 재계획한다.
 * settle 실패는 조용히 보류(델타 방식이라 다음 호출이 안전하게 재시도).
 * 동시 호출은 같은 promise를 공유하고(중복 HTTP 방지), await 사이 세션 교체(리셋·재시작)는
 * 상태 갱신을 중단한다.
 */
let reconcileInFlight: Promise<SettleResult | null> | null = null;

export function reconcile(): Promise<SettleResult | null> {
  if (reconcileInFlight) return reconcileInFlight;
  reconcileInFlight = doReconcile().finally(() => { reconcileInFlight = null; });
  return reconcileInFlight;
}

async function doReconcile(): Promise<SettleResult | null> {
  const current = session;
  if (!current) return null;
  const now = Date.now();
  const derived = deriveState(current, now);

  let updated = current;
  let result: SettleResult | null = null;
  if (derived.completedFocusCount > current.lastSettled) {
    try {
      const res = await settlePomodoro(derived.completedFocusCount, derived.phase === 'DONE');
      result = { coins: res.coins, settledSessions: res.settledSessions };
      if (session !== current) return result;   // 정산 중 리셋·재시작 — 상태는 건드리지 않는다
      // 서버가 인정한 만큼만 전진 — 클라 시계가 빨라 cap에 깎여도 다음 정산이 잔여분을 재청구
      updated = { ...current, lastSettled: current.lastSettled + res.settledSessions };
      await setSession(updated); // 저장·emit·미러 훅 단일화 (같은 값 재렌더라 무해)
      if (result.coins > 0) pendingSettle = result;
    } catch {
      if (session !== current) return null;
    }
  }

  if (session !== updated) return result;       // 그 사이 교체 — 알림·정리는 다음 reconcile 몫
  if (derived.phase === 'DONE') {
    await notifications.cancelAll();
    if (updated.lastSettled >= derived.completedFocusCount) {
      await setSession(null);
    } else {
      emit(); // 정산 실패 — 세션을 남겨 다음 복귀 때 재청구
    }
  } else {
    await notifications.applyPlan(buildNotificationPlan(updated, now));
    emit();
  }
  return result;
}

export function resetStoreForTest(): void {
  session = null;
  loaded = false;
  pendingSettle = null;
  reconcileInFlight = null;
  listeners.clear();
}
