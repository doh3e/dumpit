import { useSyncExternalStore } from 'react';
import { deriveState, type Session } from './engine';
import { getSession, subscribe } from './store';

// UI 모듈(ToastProvider·PomodoroStrip)을 import하지 않는다 — ToastProvider가 이 파일을 쓰므로 순환이 생긴다

export type PomodoroClock = { session: Session | null; now: number };

const readClock = (): PomodoroClock => ({ session: getSession(), now: Date.now() });

/** 집중·일시정지·휴식 중 — 세션이 있고 DONE 전 */
export function isSessionActive(session: Session | null, now: number): boolean {
  return !!session && deriveState(session, now).phase !== 'DONE';
}

const isRunning = ({ session, now }: PomodoroClock) => isSessionActive(session, now) && session?.pausedAt == null;

/*
 * 모든 소비자(줄·탭 레이아웃·토스트·뽀모도로 화면)가 시각 하나와 1초 타이머 하나를 나눠 쓴다.
 * 소비자마다 타이머를 두면 세션이 끝나는 순간 서로 다른 시각을 보고 잠깐 어긋난다.
 * DONE은 시간으로만 오고 스토어는 그때 알리지 않는다 — 도는 동안의 틱이 없으면 끝난 세션이 남아 보인다.
 */
let snapshot: PomodoroClock | null = null;
const listeners = new Set<() => void>();
let unsubscribeStore: (() => void) | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

function stopTicker(): void {
  if (ticker) clearInterval(ticker);
  ticker = null;
}

function refresh(): void {
  snapshot = readClock();
  if (!isRunning(snapshot)) stopTicker();
  else if (!ticker) ticker = setInterval(refresh, 1000);
  listeners.forEach((fn) => fn());
}

function listen(fn: () => void): () => void {
  listeners.add(fn);
  if (!unsubscribeStore) {
    unsubscribeStore = subscribe(refresh);
    // 첫 렌더와 구독 사이에 스토어가 바뀌었을 수 있다
    refresh();
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size > 0) return;
    unsubscribeStore?.();
    unsubscribeStore = null;
    stopTicker();
    snapshot = null;
  };
}

function getClock(): PomodoroClock {
  if (!snapshot) snapshot = readClock();
  return snapshot;
}

const getActive = () => {
  const { session, now } = getClock();
  return isSessionActive(session, now);
};

/** 세션과 그 시각 — 렌더에서 Date.now()·getSession()을 읽지 않게 공유 스냅숏으로 받는다(React Compiler 캐시) */
export function usePomodoroClock(): PomodoroClock {
  return useSyncExternalStore(listen, getClock);
}

/** 하단 줄이 보이는지. 바뀔 때만 다시 그린다 — 전역 ToastProvider가 쓴다 */
export function usePomodoroStripVisible(): boolean {
  return useSyncExternalStore(listen, getActive);
}
