import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchAiUsage } from '../api/aiUsage';
import { fetchPlanning } from '../api/planning';
import { fetchAchievements } from '../api/profile';
import { patchTask } from '../api/tasks';
import type { PlanningResponse, TaskResponse, TaskStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { updateTaskInPlanning } from '../tasks/planningCache';
import { toLocalDateTimeString } from '../tasks/dates';
import { keys } from './keys';

export function usePlanning() {
  return useQuery({
    queryKey: keys.planning,
    queryFn: fetchPlanning,
    // 위젯에서 체크하고 돌아온 직후 stale 판정과 무관하게 항상 재조회
    refetchOnWindowFocus: 'always',
  });
}

const PLANNING_HASH = hashKey(keys.planning);

/**
 * 서버에서 할 일 목록을 받아 올 때마다 1씩 오른다. 낙관 갱신(setQueryData, manual)에는 오르지 않는다.
 * 달력 가져오기의 재확인 잠금(useCalendarImport syncKey)은 서버를 다시 봤을 때만 풀려야 한다 — dataUpdatedAt은 낙관 갱신에도 바뀐다.
 */
export function usePlanningSyncKey(): number {
  const qc = useQueryClient();
  const [syncKey, setSyncKey] = useState(0);
  useEffect(() => qc.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.query.queryHash !== PLANNING_HASH) return;
    if (event.action.type !== 'success' || event.action.manual) return;
    setSyncKey((n) => n + 1);
  }), [qc]);
  return syncKey;
}

export function useAiUsage() {
  return useQuery({ queryKey: keys.aiUsage, queryFn: fetchAiUsage });
}

export function useMyAchievements() {
  return useQuery({ queryKey: keys.achievements, queryFn: fetchAchievements });
}

/** AI 소비 mutation 성공 시 호출 — 잔여 점수 배지 갱신 */
export function invalidateAfterAi(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: keys.aiUsage });
}

export const TOGGLE_MUTATION_KEY = ['toggle-task'] as const;

/** 낙관적 토글의 캐시 조작부 — 순수하게 분리해 테스트 대상으로 */
export function buildToggleHandlers(qc: QueryClient) {
  return {
    onMutate: async ({ taskId, status }: { taskId: string; status: TaskStatus }) => {
      await qc.cancelQueries({ queryKey: keys.planning });
      const prev = qc.getQueryData<PlanningResponse>(keys.planning);
      const prevTask = prev?.tasks.find((t) => t.taskId === taskId) ?? null;
      if (prev) {
        qc.setQueryData(keys.planning, updateTaskInPlanning(prev, taskId, {
          status,
          completedAt: status === 'DONE' ? toLocalDateTimeString(new Date()) : null,
        }));
      }
      return { prevTask };
    },
    // 전체 스냅샷 복원 대신 해당 태스크만 역패치 — 다른 태스크의 낙관 상태를 지우지 않는다
    onError: (_e: unknown, vars: { taskId: string }, ctx?: { prevTask?: TaskResponse | null }) => {
      const prevTask = ctx?.prevTask;
      if (!prevTask) return;
      const current = qc.getQueryData<PlanningResponse>(keys.planning);
      if (current) {
        qc.setQueryData(keys.planning, updateTaskInPlanning(current, vars.taskId, {
          status: prevTask.status,
          completedAt: prevTask.completedAt,
        }));
      }
    },
    onSettled: () => {
      // 마지막 in-flight 토글일 때만 리페치 — 연속 토글 시 서버 중간상태 역전 방지
      if (qc.isMutating({ mutationKey: [...TOGGLE_MUTATION_KEY] }) <= 1) {
        qc.invalidateQueries({ queryKey: keys.planning });
      }
    },
  };
}

/** 완료/해제 토글 — 즉시 반영, 실패 롤백, 성공 시 코인(/auth/me) 갱신 */
export function useToggleTask() {
  const qc = useQueryClient();
  const { refresh } = useAuth();
  return useMutation({
    mutationKey: [...TOGGLE_MUTATION_KEY],
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      patchTask(taskId, { status }),
    ...buildToggleHandlers(qc),
    onSuccess: () => {
      refresh();
    },
  });
}
