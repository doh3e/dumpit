import type { QueryClient } from '@tanstack/react-query';
import type { PlanningResponse, UserSettings } from '../api/types';
import { getSession, subscribe } from '../pomodoro/store';
import { keys } from '../query/keys';
import { mirrorToday } from './mirror';

const PLANNING_KEY = JSON.stringify(keys.planning);
const SETTINGS_KEY = JSON.stringify(keys.settings);

const currentFocusId = () => getSession()?.taskId ?? null;

/**
 * planning·settings 캐시 갱신과 집중 할 일 변경 → 오늘 할 일 미러. 무효화 지점 여럿을 좇지 않는 단일 구독.
 * 뽀모도로 스토어는 일시정지·정산마다 알리므로 집중 할 일 id가 바뀔 때만 다시 보낸다.
 */
export function installTodayMirror(qc: QueryClient): () => void {
  let sentFocusId: string | null | undefined;

  const sendCached = () => {
    const data = qc.getQueryData<PlanningResponse>(keys.planning);
    if (!data?.tasks) return;
    sentFocusId = currentFocusId();
    void mirrorToday(data, qc.getQueryData<UserSettings>(keys.settings), sentFocusId);
  };

  const unsubscribeCache = qc.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated') return;
    const key = JSON.stringify(event.query.queryKey);
    if (key === PLANNING_KEY || key === SETTINGS_KEY) sendCached();
  });
  const unsubscribeStore = subscribe(() => {
    if (currentFocusId() !== sentFocusId) sendCached();
  });

  return () => {
    unsubscribeCache();
    unsubscribeStore();
  };
}
