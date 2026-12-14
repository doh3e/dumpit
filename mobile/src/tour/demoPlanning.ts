import type { PlanningResponse, TaskResponse } from '../api/types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function todayAt(now: Date, hour: number, minute: number): string {
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  return `${y}-${m}-${d}T${pad2(hour)}:${pad2(minute)}:00`;
}

function makeDemoTask(
  id: string,
  title: string,
  category: TaskResponse['category'],
  deadline: string,
  estimatedMinutes: number,
  effectivePriority: number,
): TaskResponse {
  return {
    taskId: id,
    parentTaskId: null,
    title,
    description: null,
    status: 'TODO',
    category,
    aiPriorityScore: effectivePriority,
    userPriorityScore: null,
    effectivePriority,
    deadline,
    estimatedMinutes,
    startTime: null,
    endTime: null,
    isLocked: false,
    routineId: null,
    routineScheduledDate: null,
    syncSource: 'LOCAL',
    createdAt: deadline,
    completedAt: null,
    stickerCode: null,
    coinsGranted: 0,
  };
}

/**
 * 결정 16: 첫 로그인 빈 화면에서 둘러보기 실행 동안만 화면에 표시하는 메모리 전용 예시 할 일 3개.
 * 서버 저장·쿼리 캐시 변이 없음. 둘러보기가 끝나면 즉시 사라진다.
 */
export function buildTourDemoPlanning(base: PlanningResponse, now: Date): PlanningResponse {
  const tasks: TaskResponse[] = [
    makeDemoTask('tour-demo-1', '발표 자료 만들기', 'WORK', todayAt(now, 18, 0), 90, 0.9),
    makeDemoTask('tour-demo-2', '헬스장 가기', 'HEALTH', todayAt(now, 19, 30), 60, 0.7),
    makeDemoTask('tour-demo-3', '도서관 책 반납', 'STUDY', todayAt(now, 21, 0), 15, 0.5),
  ];

  return {
    ...base,
    tasks,
    nowSuggestion: {
      type: 'OPEN_SLOT',
      title: '',
      message: '',
      task: tasks[0],
      focusMinutes: 90,
    },
    focusRecommendations: [],
    sections: {
      overdue: [],
      today: tasks,
      tomorrow: [],
      next7Days: [],
      later: [],
      someday: [],
      recentDone: [],
    },
  };
}
