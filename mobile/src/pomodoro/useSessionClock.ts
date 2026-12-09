import { useEffect, useState } from 'react';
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

/**
 * 스토어 알림과, 도는 동안(일시정지·DONE 아님)의 1초 틱마다 select를 다시 계산한다.
 * DONE은 시간으로만 오고 스토어는 그때 알리지 않는다 — 틱이 없으면 끝난 세션이 남아 보인다.
 * select가 같은 원시값을 내면 다시 그리지 않는다. select는 모듈 수준 함수로 넘긴다(구독 의존성).
 */
function useSessionSelect<T>(select: (clock: PomodoroClock) => T): T {
  const [value, setValue] = useState(() => select(readClock()));
  const [running, setRunning] = useState(() => isRunning(readClock()));

  useEffect(() => {
    const update = () => {
      const clock = readClock();
      setValue(() => select(clock));
      setRunning(isRunning(clock));
    };
    const unsubscribe = subscribe(update);
    if (!running) return unsubscribe;
    const timer = setInterval(update, 1000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [running, select]);

  return value;
}

const selectClock = (clock: PomodoroClock) => clock;
const selectActive = ({ session, now }: PomodoroClock) => isSessionActive(session, now);

/** 세션과 그 시각 — 렌더에서 Date.now()·getSession()을 읽지 않게 상태로 받는다(React Compiler 캐시) */
export function usePomodoroClock(): PomodoroClock {
  return useSessionSelect(selectClock);
}

/** 하단 줄이 보이는지. 바뀔 때만 다시 그린다 — 전역 ToastProvider가 쓴다 */
export function usePomodoroStripVisible(): boolean {
  return useSessionSelect(selectActive);
}
