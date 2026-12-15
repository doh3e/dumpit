import type { RoutineStatsPeriod } from '../api/types';

export const keys = {
  planning: ['planning'] as const,
  aiUsage: ['ai-usage'] as const,
  catalog: ['shop-catalog'] as const,
  // catalog 접두를 공유해 상점 구매·업적 획득 후 keys.catalog 무효화 시 함께 갱신된다
  ownedStickers: ['shop-catalog', 'owned-stickers'] as const,
  calendar: (year: number, month: number) => ['calendar', year, month] as const,
  routines: ['routines'] as const,
  settings: ['user-settings'] as const,
  ideas: ['ideas'] as const,
  taskSource: (taskId?: string) => ['ideas', 'task-source', taskId] as const,
  stats: ['me-stats'] as const,
  // Task 8의 루틴 저장 후 무효화가 접두 ['me-routine-stats']로 걸리므로 첫 원소를 바꾸지 말 것
  routineStats: (period: RoutineStatsPeriod) => ['me-routine-stats', period] as const,
  achievements: ['me-achievements'] as const,
  profile: ['me-profile'] as const,
  overdue: ['tasks-overdue'] as const,
  notices: (page: number) => ['notices', page] as const,
};
