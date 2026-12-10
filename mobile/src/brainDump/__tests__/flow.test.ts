import type { DumpItem, DumpSegment, DumpView } from '../../api/types';
import {
  BAR,
  BAR_TICK_MS,
  EXTRACT_WINDOW_MS,
  MOVED_NOTICE,
  barFilled,
  barWarn,
  doneMessage,
  isExpired,
  kstWallClockMs,
  labelCounts,
  logLines,
  processLabel,
  type FlowPhase,
  type LogLine,
} from '../flow';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('fs');
// tsconfig types가 jest뿐이라 Node 전역이 선언돼 있지 않다 — cwd에 기대지 않으려고 __dirname을 쓴다
declare const __dirname: string;

const CASES_PATH = `${__dirname}/../../../../backend/src/test/resources/dump-v2/dump-item-cases.json`;
const { mock } = JSON.parse(readFileSync(CASES_PATH, 'utf8')) as {
  mock: { now: string; text: string; segments: DumpSegment[]; items: DumpItem[] };
};

const view: DumpView = {
  dumpId: 'd1',
  stage: 'EXTRACTED',
  text: mock.text,
  segments: mock.segments,
  extractAttempts: 1,
  createdAt: mock.now,
  items: mock.items,
};
const texts = (lines: LogLine[]) => lines.map((line) => line.text);

describe('barFilled', () => {
  it('barFilled_1단계는_7칸에서_멈춘다', () => {
    expect(BAR_TICK_MS).toEqual({ classify: 950, extract: 1700 });
    expect(barFilled('classifying', 0, false)).toBe(0);
    expect(barFilled('classifying', BAR_TICK_MS.classify, false)).toBe(1);
    expect(barFilled('classifying', BAR_TICK_MS.classify * 7, false)).toBe(7);
    expect(barFilled('classifying', 10_000, false)).toBe(7);
    expect(barFilled('classifying', BAR_TICK_MS.classify * 100, false)).toBe(BAR.classifyEnd - 1);
  });

  it('2단계는_19칸에서_멈춘다', () => {
    expect(barFilled('extracting', 0, false)).toBe(BAR.classifyEnd);
    expect(barFilled('extracting', BAR_TICK_MS.extract * 3, false)).toBe(11);
    expect(barFilled('extracting', BAR_TICK_MS.extract * 100, false)).toBe(19);
  });

  it('줄이기면_바로_단계_끝_앞', () => {
    expect(barFilled('classifying', 0, true)).toBe(7);
    expect(barFilled('extracting', 0, true)).toBe(19);
  });

  it('응답이_온_단계는_다_채운다', () => {
    for (const phase of ['result', 'confirming', 'done'] as FlowPhase[]) expect(barFilled(phase, 0, false)).toBe(BAR.total);
  });

  it('실패는_끝난_단계까지만_켠다', () => {
    expect(barFilled('error', 99_999, false, 'classify')).toBe(0);
    expect(barFilled('error', 99_999, false, 'extract')).toBe(8);
    expect(barFilled('refunded', 0, false)).toBe(0);
    expect(barFilled('input', 0, false)).toBe(0);
  });
});

describe('barWarn', () => {
  it('분류_실패는_1~8', () => {
    expect(barWarn('error', 'classify')).toEqual([1, 8]);
  });

  it('뽑기_실패는_9~20', () => {
    expect(barWarn('error', 'extract')).toEqual([9, 20]);
  });

  it('환불과_만료는_막대_전체', () => {
    expect(barWarn('refunded', null)).toEqual([1, 20]);
    expect(barWarn('expired', null)).toEqual([1, 20]);
  });

  it('진행_중에는_경고가_없다', () => {
    expect(barWarn('extracting', null)).toBeNull();
  });
});

describe('labelCounts', () => {
  it('시안_문장_라벨을_센다', () => {
    expect(labelCounts(mock.segments)).toEqual({ n: 14, task: 5, idea: 5, both: 1 });
  });
});

describe('logLines', () => {
  it('분류_중은_한_줄', () => {
    expect(logLines({ phase: 'classifying', view: null })).toEqual([{ text: '문장을 나누는 중…', tone: 'run' }]);
  });

  it('뽑는_중은_분류_결과_두_줄과_진행_줄', () => {
    const lines = logLines({ phase: 'extracting', view: { ...view, stage: 'CLASSIFIED', items: undefined } });
    expect(texts(lines)).toEqual(['문장 14개로 나눴어요', '할 일 5 · 아이디어 5 · 둘 다 1', '할 일과 아이디어를 뽑는 중…']);
    expect(lines.map((line) => line.tone)).toEqual([null, null, 'run']);
  });

  it('logLines_뽑기_끝은_4줄', () => {
    const lines = logLines({ phase: 'result', view });
    expect(texts(lines)).toEqual([
      '문장 14개로 나눴어요',
      '할 일 5 · 아이디어 5 · 둘 다 1',
      '할 일 5개를 뽑았어요',
      '아이디어 6개를 정리했어요',
    ]);
    expect(lines.every((line) => line.tone === null)).toBe(true);
    expect(logLines({ phase: 'done', view })).toEqual(lines);
  });

  it('할일_0이면_할일_없음', () => {
    const ideasOnly = mock.items.filter((item) => item.kind === 'IDEA');
    expect(texts(logLines({ phase: 'result', view: { ...view, items: ideasOnly } })).slice(2))
      .toEqual(['할 일 없음', '아이디어 5개를 정리했어요']);
    expect(texts(logLines({ phase: 'result', view: { ...view, items: [] } })).slice(2))
      .toEqual(['할 일 없음', '아이디어 없음']);
  });

  it('실패는_끝난_줄과_err_줄', () => {
    expect(logLines({ phase: 'error', failedStage: 'classify', view: null }))
      .toEqual([{ text: '문장을 나누다가 멈췄어요', tone: 'err' }]);
    const lines = logLines({ phase: 'error', failedStage: 'extract', view });
    expect(texts(lines)).toEqual(['문장 14개로 나눴어요', '할 일 5 · 아이디어 5 · 둘 다 1', '항목을 뽑다가 멈췄어요']);
    expect(lines[2].tone).toBe('err');
  });

  it('환불과_만료는_로그가_없다', () => {
    expect(logLines({ phase: 'refunded', view })).toEqual([]);
    expect(logLines({ phase: 'expired', view })).toEqual([]);
  });
});

describe('processLabel', () => {
  it('단계별_라벨', () => {
    expect(processLabel('classifying')).toBe('정리하는 중');
    expect(processLabel('extracting')).toBe('정리하는 중');
    expect(processLabel('result')).toBe('정리했어요');
    expect(processLabel('done')).toBe('정리했어요');
    expect(processLabel('error')).toBe('정리하다 멈췄어요');
    expect(processLabel('refunded')).toBe('정리하다 멈췄어요');
    expect(processLabel('input')).toBe('');
    expect(processLabel('restoring')).toBe('');
  });
});

describe('문구', () => {
  it('종류_바꾼_알림과_완료_글은_웹과_같다', () => {
    expect(MOVED_NOTICE).toEqual({
      toDescription: '내용을 설명으로 옮겼어요. 마감은 비어 있어요.',
      toContent: '설명을 내용으로 옮겼어요.',
      filled: '없는 쪽 칸을 채웠어요.',
    });
    expect(doneMessage({ tasks: 2, ideas: 1 })).toBe('할 일 2 · 아이디어 1 만들었어요');
  });
});

describe('isExpired', () => {
  // 서버 createdAt은 KST 벽시계다 — '2026-12-10T09:00:00'은 2026-12-10T00:00:00Z다. 기대값을 고정 오프셋의
  // 절대 시각으로 적어 기기 시간대와 상관없이 같아야 한다(TZ=Pacific/Kiritimati로 돌려도 지난다).
  const created = Date.UTC(2026, 11, 10, 0, 0, 0);
  const at = (ms: number) => new Date(created + ms);
  const classified = { stage: 'CLASSIFIED' as const, createdAt: '2026-12-10T09:00:00' };
  const HOUR = 60 * 60 * 1000;

  it('createdAt은_기기_시간대와_상관없이_+09:00으로_읽는다', () => {
    expect(kstWallClockMs('2026-12-10T09:00:00')).toBe(created);
    expect(kstWallClockMs('2026-12-10T09:00:00.123456')).toBe(created + 123);
    expect(kstWallClockMs('2026-12-10T09:00')).toBe(created);
    expect(kstWallClockMs('2026-12-10T09:00:00Z')).toBeNull();
    expect(kstWallClockMs(null)).toBeNull();
  });

  it('23시간_된_덤프는_만료가_아니다', () => {
    expect(isExpired(classified, at(23 * HOUR))).toBe(false);
  });

  it('만든_뒤_24시간이_지나면_만료', () => {
    expect(isExpired(classified, at(EXTRACT_WINDOW_MS))).toBe(false);
    expect(isExpired(classified, at(EXTRACT_WINDOW_MS + 1000))).toBe(true);
    expect(isExpired({ ...classified, createdAt: '2026-12-10T09:00:00.123456' }, at(EXTRACT_WINDOW_MS + 1000))).toBe(true);
  });

  it('뽑기가_끝난_덤프는_만료되지_않는다', () => {
    expect(isExpired({ ...classified, stage: 'EXTRACTED' }, at(EXTRACT_WINDOW_MS * 3))).toBe(false);
  });
});
