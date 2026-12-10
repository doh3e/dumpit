import type { DumpItem, DumpSegment, DumpStage, DumpView } from '../api/types';

// 웹 frontend/src/utils/dumpFlow.js와 같은 규칙 — 칸 수·칸 간격·로그 문구·라벨과 테스트 값이 같다.

export type FlowPhase =
  | 'input' | 'restoring' | 'classifying' | 'extracting' | 'result' | 'confirming' | 'done'
  | 'error' | 'refunded' | 'expired';
/** 실패한 단계 */
export type FailedStage = 'classify' | 'extract';
export type LogLine = { text: string; tone: 'run' | 'err' | null };

/** 1–8칸은 나누기·분류(/v2), 9–20칸은 뽑기(extract)다(설계 §5). */
export const BAR = { total: 20, classifyEnd: 8 };

// 계획 2026-12-10 Task 1 실측(terra, 1,500자): round50(1단계 중앙값 6.5초 / 7), round50(2단계 벽시계 중앙값 18.7초 / 11).
export const BAR_TICK_MS = { classify: 950, extract: 1700 };

/** 서버 extract 유효 기간(UnifiedDumpServiceImpl.EXTRACT_WINDOW)과 같다. */
export const EXTRACT_WINDOW_MS = 24 * 60 * 60 * 1000;

const CLASSIFY_WAIT_CAP = BAR.classifyEnd - 1;
const EXTRACT_WAIT_CAP = BAR.total - BAR.classifyEnd - 1;

const LOG = {
  classifying: '문장을 나누는 중…',
  extracting: '할 일과 아이디어를 뽑는 중…',
  classifyFailed: '문장을 나누다가 멈췄어요',
  extractFailed: '항목을 뽑다가 멈췄어요',
};

/**
 * 켠 칸 수. 단계 안에서는 시간에 따라 채우되 그 단계 마지막 칸 하나 앞에서 멈추고,
 * 응답이 와야 단계를 다 채운다 — 막대가 실제 결과보다 먼저 끝나지 않는다.
 * @param elapsedMs 지금 단계가 시작된 뒤 흐른 시간
 * @param reduced 움직임 줄이기면 시간과 상관없이 단계 끝 앞까지 켠다
 */
export function barFilled(
  phase: FlowPhase,
  elapsedMs: number,
  reduced: boolean,
  failedStage: FailedStage | null = null,
): number {
  switch (phase) {
    case 'classifying':
      return reduced ? CLASSIFY_WAIT_CAP : Math.min(CLASSIFY_WAIT_CAP, Math.floor(elapsedMs / BAR_TICK_MS.classify));
    case 'extracting':
      return BAR.classifyEnd
        + (reduced ? EXTRACT_WAIT_CAP : Math.min(EXTRACT_WAIT_CAP, Math.floor(elapsedMs / BAR_TICK_MS.extract)));
    case 'result':
    case 'confirming':
    case 'done':
      return BAR.total;
    case 'error':
      return failedStage === 'extract' ? BAR.classifyEnd : 0;
    default:
      return 0;
  }
}

/** 경고색 칸 [from, to](1부터, 양끝 포함). 실패한 단계의 칸, 환불·만료면 막대 전체다. */
export function barWarn(phase: FlowPhase, failedStage: FailedStage | null): [number, number] | null {
  if (phase === 'error') return failedStage === 'extract' ? [BAR.classifyEnd + 1, BAR.total] : [1, BAR.classifyEnd];
  if (phase === 'refunded' || phase === 'expired') return [1, BAR.total];
  return null;
}

export function labelCounts(segments: DumpSegment[]): { n: number; task: number; idea: number; both: number } {
  const count = (label: string) => segments.filter((segment) => segment.label === label).length;
  return { n: segments.length, task: count('TASK'), idea: count('IDEA'), both: count('BOTH') };
}

const line = (text: string, tone: LogLine['tone'] = null): LogLine => ({ text, tone });

function classifiedLines(segments: DumpSegment[]): LogLine[] {
  const { n, task, idea, both } = labelCounts(segments);
  return [line(`문장 ${n}개로 나눴어요`), line(`할 일 ${task} · 아이디어 ${idea} · 둘 다 ${both}`)];
}

// 서버가 뽑은 항목 기준이다. 결과 화면에서 종류를 바꿔도 로그는 그대로다.
function extractedLines(items: DumpItem[]): LogLine[] {
  const tasks = items.filter((item) => item.kind !== 'IDEA').length;
  const ideas = items.filter((item) => item.kind !== 'TASK').length;
  return [
    line(tasks === 0 ? '할 일 없음' : `할 일 ${tasks}개를 뽑았어요`),
    line(ideas === 0 ? '아이디어 없음' : `아이디어 ${ideas}개를 정리했어요`),
  ];
}

/** 단계 로그(최대 4줄). 환불·만료 화면은 로그 대신 안내 문구를 쓴다. */
export function logLines(
  { phase, failedStage = null, view }: { phase: FlowPhase; failedStage?: FailedStage | null; view: DumpView | null },
): LogLine[] {
  const segments = view?.segments ?? [];
  switch (phase) {
    case 'classifying':
      return [line(LOG.classifying, 'run')];
    case 'extracting':
      return [...classifiedLines(segments), line(LOG.extracting, 'run')];
    case 'result':
    case 'confirming':
    case 'done':
      return [...classifiedLines(segments), ...extractedLines(view?.items ?? [])];
    case 'error':
      return failedStage === 'extract'
        ? [...classifiedLines(segments), line(LOG.extractFailed, 'err')]
        : [line(LOG.classifyFailed, 'err')];
    default:
      return [];
  }
}

/** 종류를 바꾼 뒤 토글 아래 한 줄(switchKind의 moved 값별). */
export const MOVED_NOTICE = {
  toDescription: '내용을 설명으로 옮겼어요. 마감은 비어 있어요.',
  toContent: '설명을 내용으로 옮겼어요.',
  filled: '없는 쪽 칸을 채웠어요.',
};

/** 완료 화면 큰 글(시안 A5). 낭독도 같은 글이다. */
export function doneMessage({ tasks, ideas }: { tasks: number; ideas: number }): string {
  return `할 일 ${tasks} · 아이디어 ${ideas} 만들었어요`;
}

/** 처리 라벨. 입력·복원 중에는 처리 블록이 없어 빈 문자열이다. */
export function processLabel(phase: FlowPhase): string {
  switch (phase) {
    case 'classifying':
    case 'extracting':
      return '정리하는 중';
    case 'result':
    case 'confirming':
    case 'done':
      return '정리했어요';
    case 'error':
    case 'refunded':
    case 'expired':
      return '정리하다 멈췄어요';
    default:
      return '';
  }
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

/**
 * 서버 LocalDateTime(오프셋 없는 KST 벽시계, 마이크로초까지)을 절대 시각(ms)으로. 모양이 다르면 null.
 * 기기 시간대로 읽으면 KST보다 앞선 곳에서 22–24시간 된 덤프가 만료로 보여 5점을 다시 내게 된다.
 */
export function kstWallClockMs(value: string | null | undefined): number | null {
  const match = typeof value === 'string' ? WALL_CLOCK.exec(value) : null;
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '0', fraction = ''] = match;
  const ms = Number(fraction.slice(0, 3).padEnd(3, '0'));
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), ms)
    - KST_OFFSET_MS;
}

/**
 * 뽑기 유효 기간이 지났는지. 뽑기가 끝난 덤프는 확정할 수 있어 만료가 없다.
 * createdAt은 서버 KST 벽시계라 기기 시간대와 상관없이 +09:00으로 읽는다. 기기 시계가 틀려 놓친 만료는 extract의 410이 잡는다.
 */
export function isExpired(view: { stage: DumpStage; createdAt: string }, now: Date): boolean {
  if (view.stage === 'EXTRACTED' || view.stage === 'CONFIRMED') return false;
  const created = kstWallClockMs(view.createdAt);
  return created !== null && now.getTime() - created > EXTRACT_WINDOW_MS;
}
