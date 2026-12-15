// 백엔드 DTO 대응 타입 (TaskResponse.java·TaskPlanningResponse.java 등 기준)
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type Category =
  | 'WORK' | 'STUDY' | 'APPOINTMENT' | 'CHORE'
  | 'ROUTINE' | 'HEALTH' | 'HOBBY' | 'OTHER';
export type RecommendationBucket =
  | 'OVERDUE' | 'TODAY' | 'TOMORROW' | 'NEXT_7_DAYS' | 'LATER' | 'SOMEDAY';

/** 날짜 문자열은 오프셋 없는 KST 벽시계 ISO — "2026-07-24T18:00:00" */
export type TaskResponse = {
  taskId: string;
  parentTaskId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  category: Category;
  aiPriorityScore: number | null;   // 0~1
  userPriorityScore: number | null; // 0~1, 사용자 오버라이드
  effectivePriority: number;        // 서버가 항상 계산해서 내려줌
  deadline: string | null;          // 응답에 noDeadline 필드는 없음 — null이 곧 기한 없음
  estimatedMinutes: number | null;
  startTime: string | null;
  endTime: string | null;
  isLocked: boolean;
  routineId: string | null;
  routineScheduledDate: string | null; // "2026-07-23"
  syncSource: 'LOCAL' | 'GOOGLE';
  createdAt: string;
  completedAt: string | null;
  stickerCode: string | null;
  coinsGranted: number;             // 완료 시 실지급액, 기본 0
};

export type PlanningSections = {
  overdue: TaskResponse[];
  today: TaskResponse[];
  tomorrow: TaskResponse[];
  next7Days: TaskResponse[];
  later: TaskResponse[];
  someday: TaskResponse[];
  recentDone: TaskResponse[];       // 최근 3일 완료
};

export type NowSuggestion = {
  type: 'CURRENT_EVENT' | 'SLEEP' | 'MEAL' | 'DAY_START' | 'DAY_END' | 'OPEN_SLOT' | 'STUDY_NUDGE';
  title: string;
  message: string;
  task: TaskResponse | null;
  focusMinutes: number | null;
};

export type TaskRecommendation = {
  task: TaskResponse;
  score: number;
  bucket: RecommendationBucket;
  reasons: string[];
};

export type PlanningResponse = {
  now: string;
  availableFocusMinutes: number;
  tasks: TaskResponse[];
  nowSuggestion: NowSuggestion;
  focusRecommendations: TaskRecommendation[];
  sections: PlanningSections;
};

export type AiUsage = { used: number; limit: number; remaining: number; resetAt: string };

export type DumpKind = 'TASK' | 'IDEA' | 'BOTH';
export type DumpStage = 'CLASSIFIED' | 'EXTRACTING' | 'EXTRACTED' | 'EXTRACT_FAILED' | 'CONFIRMED';

/** start·end는 저장 원문 위 UTF-16 [start, end) */
export type DumpSegment = { n: number; start: number; end: number; label: string; heading: boolean };

/** 서버가 뽑은 항목. 서버 키는 i1…, 사용자가 구제해 넣은 항목은 클라이언트 키 c1… */
export type DumpItem = {
  key: string;
  kind: DumpKind;
  sourceSegments: number[];
  task: {
    title: string;
    description: string | null;
    deadline: string | null;
    estimatedMinutes: number | null;
    priorityScore: number | null;
    category: string | null;
  } | null;
  idea: { title: string; content: string | null; category: string | null; parentKey: string | null } | null;
};

export type DumpView = {
  dumpId: string;
  stage: DumpStage;
  text: string;
  segments: DumpSegment[];
  extractAttempts: number;
  createdAt: string;
  items?: DumpItem[];
  truncated?: boolean;
  refunded?: boolean;
};

export type DumpItemsResult = { items: DumpItem[]; truncated: boolean; stage: DumpStage };

/**
 * 결과 화면이 편집하는 항목. 확정 전 마감 모드와 선택 여부를 더 가진다.
 * 카테고리 null은 서버가 정하지 못한 값이다. 그대로 확정하면 서버가 기타로 저장한다.
 */
export type ClientItem = {
  key: string;
  kind: DumpKind;
  sourceSegments: number[];
  selected: boolean;
  task: {
    title: string;
    description: string | null;
    deadline: string | null;
    deadlineMode: 'TODAY' | 'NONE' | 'CUSTOM';
    estimatedMinutes: number | null;
    priorityScore: number | null;
    category: string | null;
  } | null;
  idea: { title: string; content: string; category: string | null; parentKey: string | null } | null;
};

/** confirm-v2 본문 항목(DumpConfirmV2Request.Item·TaskInput·IdeaInput) */
export type ConfirmTask = {
  title: string;
  description: string | null;
  deadline: string | null;
  estimatedMinutes: number | null;
  priorityScore: number | null;
  category: string | null;
};
export type ConfirmIdea = { title: string; content: string | null; category: string | null; parentKey: string | null };
export type ConfirmItem = { key: string; kind: DumpKind; task: ConfirmTask | null; idea: ConfirmIdea | null };

/** 시큐리티 계층은 timestamp 없음, RestControllerAdvice 계층은 있음 */
export type ApiErrorBody = { status: number; code: string; error: string; timestamp?: string };

export type RepeatType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'MONTHLY_WEEKDAY';

/** RoutineResponse.java 대응 — 시각은 "HH:mm(:ss)", 날짜는 "YYYY-MM-DD" */
export type RoutineResponse = {
  routineId: string;
  name: string;
  description: string | null;
  enabled: boolean;
  repeatType: RepeatType;
  daysOfWeek: number[];            // 월=1..일=7
  daysOfMonth: number[];
  monthlyWeekOrdinal: number | null;
  monthlyWeekDay: number | null;
  runOnLastDayIfMissing: boolean;
  category: Category | null;       // null = 미분류(레거시 루틴)
  createTime: string | null;
  routineStartTime: string | null; // 서버가 null이면 createTime 폴백해 내려줌
  routineEndTime: string | null;
  startDate: string;
  endDate: string | null;
  lastGeneratedDate: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserSettings = {
  routineStartHour: number;   // 0~23
  routineEndHour: number;     // 0~23, start > end = 자정넘김
  notificationsEnabled: boolean;
  notificationThresholds: number[];
  briefingEnabled: boolean;
  aiMemory: string | null;    // AI 분석 프롬프트 주입용 유저 메모리(500자), 빈 문자열 저장 = 삭제
};

export type PomodoroSettleResponse = { coins: number; totalCoins: number; settledSessions: number };

/** IdeaResponse.java 대응 */
export type IdeaResponse = {
  ideaId: string;
  parentIdeaId: string | null;
  convertedTaskId: string | null;
  title: string;
  content: string | null;
  category: string | null;
  pinned: boolean;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stickerCode: string | null;
};

export type ProfileResponse = {
  email: string;
  nickname: string;
  picture: string | null;
  bio: string | null;
  coinBalance: number;
};

export type StatsResponse = {
  totalDone: number;
  totalTodo: number;
  totalInProgress: number;
  categoryBreakdown: Record<string, number>;
  streak: number;
  heatmap: Record<string, number>;   // "yyyy-MM-dd" → 완료 건수 (28주)
  brainDumpCount: number;
  ideaCount: number;
  pomodoroTotalMinutes: number;
  pomodoroTotalSessions: number;
  coinBalance: number;
};

export type RoutineStatsPeriod = '30d' | 'all';

export type RoutineStatsRow = {
  routineId: string;
  name: string;
  category: Category | null;
  enabled: boolean;
  succeeded: number;
  counted: number;
  successRate: number | null;   // 0~1, 기간 내 회차 0이면 null
};

export type RoutineStatsResponse = {
  totalCompleted: number;
  periodSuccessRate: number | null;
  routines: RoutineStatsRow[];
};

export type OverdueTask = {
  taskId: string;
  title: string;
  category: Category;
  deadline: string;
  estimatedMinutes: number | null;
};

export type NoticeResponse = {
  noticeId: string;
  title: string;
  content: string;
  pinned: boolean;
  popup: boolean;
  publishAt: string | null;
  createdAt: string;
  updatedAt?: string | null;
};

export type NoticePage = {
  pinned: NoticeResponse[];
  notices: NoticeResponse[];
  page: number;
  totalPages: number;
  totalElements: number;
};

export type CatalogItem = {
  code: string;
  type: 'THEME' | 'STICKER';
  slot: string | null;   // BACKGROUND | CHROME | POMODORO | PLANET | CELEBRATION (STICKER는 null)
  name: string;
  description: string;
  price: number;
  tier: 'COLOR' | 'CONCEPT';
  owned: boolean;
  equipped: boolean;
};

export type EarnedReward = {
  code: string;
  name: string;
  slot: 'PLANET' | 'STICKER';
  achievementTitle: string;
  equipped: boolean;
};

export type CatalogResponse = {
  coinBalance: number;
  items: CatalogItem[];
  ownedStickers?: string[];
  earnedRewards?: EarnedReward[];
};

export type AchievementItem = {
  code: string;
  title: string;
  icon: string;
  current: number;
  target: number;
  unit: string;
  achieved: boolean;
  achievedAt: string | number[] | null;
  rewardItemCode?: string | null;
  rewardCode?: string | null;
  rewardItemName?: string | null;
  rewardName?: string | null;
  rewardSlot?: 'STICKER' | 'PLANET' | string | null;
};

export type AchievementsResponse = {
  achievedCount: number;
  totalCount: number;
  items: AchievementItem[];
  newlyAchieved: (AchievementItem | string)[];
};
