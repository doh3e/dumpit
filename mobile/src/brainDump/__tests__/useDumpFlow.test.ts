import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { announce } from '../../a11y/announce';
import { EXTRACT_POLL } from '../../api/brainDump';
import { api } from '../../api/client';
import type { ClientItem, DumpItem, DumpSegment } from '../../api/types';
import { invalidateAfterAi } from '../../query/hooks';
import { keys } from '../../query/keys';
import { readDraft, writeDraft } from '../draft';
import { BAR_TICK_MS, EXTRACT_WINDOW_MS } from '../flow';
import { toClientItems } from '../items';
import { PENDING_PREFIX, PENDING_TTL_MS, readPendingDump } from '../pending';
import { clearResultDraft, readResultDraft, RESULT_DRAFT_PREFIX, writeResultDraft } from '../resultDraft';
import { DRAFT_WRITE_DELAY_MS, isFreeResend, useDumpFlow, type DumpFlow, type DumpFlowOptions } from '../useDumpFlow';

jest.mock('../../api/client', () => ({
  api: { post: jest.fn(), get: jest.fn() },
  getApiErrorMessage: (error: { response?: { data?: { error?: string } } }) =>
    error?.response?.data?.error ?? '요청을 처리하지 못했어요.',
}));
jest.mock('../../query/hooks', () => ({ invalidateAfterAi: jest.fn() }));
jest.mock('../../a11y/announce', () => ({ announce: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('fs');
// tsconfig types가 jest뿐이라 Node 전역이 선언돼 있지 않다 — cwd에 기대지 않으려고 __dirname을 쓴다
declare const __dirname: string;
declare const global: { IS_REACT_ACT_ENVIRONMENT: boolean };
global.IS_REACT_ACT_ENVIRONMENT = true;

const CASES_PATH = `${__dirname}/../../../../backend/src/test/resources/dump-v2/dump-item-cases.json`;
const { mock } = JSON.parse(readFileSync(CASES_PATH, 'utf8')) as {
  mock: { now: string; text: string; segments: DumpSegment[]; items: DumpItem[] };
};

const ACCOUNT = 'me@example.com';
const TEXT = mock.text;
const NOW = new Date(mock.now);

const post = api.post as unknown as jest.Mock;
const get = api.get as unknown as jest.Mock;
const aiUsed = invalidateAfterAi as jest.Mock;
const announced = announce as jest.Mock;

const classified = (over: object = {}) => ({
  dumpId: 'd1',
  stage: 'CLASSIFIED',
  text: TEXT,
  segments: mock.segments,
  extractAttempts: 0,
  createdAt: mock.now,
  ...over,
});
const extracted = { dumpId: 'd1', stage: 'EXTRACTED', items: mock.items, truncated: false };

function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const ok = (data: unknown, status = 200) => ({ status, data });
const httpError = (status: number, data: object) => ({ isAxiosError: true, response: { status, data } });

// 경로별로 응답을 줄 세운다. 줄이 비면 끝나지 않는 요청이다.
type Result = unknown;
let routes: Record<'create' | 'extract' | 'confirm' | 'get', Result[]>;
function respond(name: keyof typeof routes, ...results: Result[]) {
  routes[name].push(...results);
}
function next(name: keyof typeof routes, arg: unknown): Promise<unknown> {
  const result = routes[name].shift();
  if (result === undefined) return new Promise(() => {});
  if (typeof result === 'function') return result(arg);
  return result instanceof Promise ? result : Promise.resolve(result);
}
// 거절은 요청 때 만든다 — 미리 만들어 두면 처리기가 붙기 전에 unhandled rejection이 된다.
const reject = (error: unknown) => () => Promise.reject(error);
const fail = (status: number, data: object) => reject(httpError(status, data));

const calls = (match: (url: string) => boolean) => post.mock.calls.filter(([url]) => match(url));
const createCalls = () => calls((url) => url === '/brain-dump/v2');
const extractCalls = () => calls((url) => url.endsWith('/extract'));
const confirmCalls = () => calls((url) => url.endsWith('/confirm-v2'));
const requestIds = () => createCalls().map(([, body]) => body.requestId as string);

// AsyncStorage와 요청 사슬이 모두 끝나도록 마이크로태스크를 넉넉히 돌린다.
const flush = () => act(async () => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
});

// 비동기 act는 부를 때마다 0ms 타이머를 스스로 건다. act 밖에서 흘려보낸 뒤 남은 것이 흐름이 건 타이머다.
function leftoverTimers() {
  jest.advanceTimersByTime(1);
  return jest.getTimerCount();
}

const queryClient = new QueryClient();
type Holder = { current: DumpFlow };
function Probe({ onFlow, ...options }: DumpFlowOptions & { onFlow: (flow: DumpFlow) => void }) {
  onFlow(useDumpFlow(options));
  return null;
}
const element = (holder: Holder, options: DumpFlowOptions) => React.createElement(
  QueryClientProvider,
  { client: queryClient },
  React.createElement(Probe, { onFlow: (flow: DumpFlow) => { holder.current = flow; }, ...options }),
);

// 테스트가 끝나도 그려 둔 흐름이 남으면 다음 테스트의 응답 줄을 가져간다. afterEach에서 모두 내린다.
let mounted: Set<ReactTestRenderer>;

/** 그린 직후(복원 읽기 전) 단계를 남기고, 복원이 끝날 때까지 기다린다. */
async function mount(options: Partial<DumpFlowOptions> = {}) {
  const holder = {} as Holder;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element(holder, { accountKey: ACCOUNT, ...options }));
  });
  mounted.add(tree);
  const firstPhase = holder.current.state.phase;
  await flush();
  return {
    result: holder,
    firstPhase,
    rerender: async (next: DumpFlowOptions) => {
      await act(async () => { tree.update(element(holder, next)); });
    },
    unmount: () => {
      mounted.delete(tree);
      act(() => { tree.unmount(); });
    },
  };
}

async function startFlow(result: Holder, text = TEXT) {
  await act(async () => { void result.current.start(text); });
  await flush();
}

const storedDraft = () => readResultDraft(ACCOUNT, Date.now());
const storedPending = () => readPendingDump(ACCOUNT, Date.now());
const appStateHandlers = () => (AppState.addEventListener as jest.Mock).mock.calls
  .filter(([type]) => type === 'change')
  .map(([, handler]) => handler as (state: string) => void);

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  await AsyncStorage.clear();
  mounted = new Set();
  routes = { create: [], extract: [], confirm: [], get: [] };
  post.mockReset().mockImplementation((url: string, body: unknown) => {
    if (url === '/brain-dump/v2') return next('create', body);
    if (url.endsWith('/extract')) return next('extract', url);
    if (url.endsWith('/confirm-v2')) return next('confirm', body);
    throw new Error(`unexpected POST ${url}`);
  });
  get.mockReset().mockImplementation((url: string) => next('get', url));
  aiUsed.mockReset();
  announced.mockReset();
  (AppState.addEventListener as jest.Mock).mockClear();
});

afterEach(async () => {
  for (const tree of mounted) act(() => { tree.unmount(); });
  // 내리며 쓴 임시 저장이 다음 테스트의 저장소 비우기 뒤에 닿지 않게 끝까지 기다린다.
  await flush();
  jest.useRealTimers();
});

describe('진행', () => {
  it('처음에는_복원_중이고_초안이_없으면_input', async () => {
    const { result, firstPhase } = await mount();
    expect(firstPhase).toBe('restoring');
    expect(result.current.state.phase).toBe('input');
    expect(get).not.toHaveBeenCalled();
  });

  it('계정이_없으면_처음부터_input', async () => {
    const { result, firstPhase } = await mount({ accountKey: null });
    expect(firstPhase).toBe('input');
    await startFlow(result);
    expect(createCalls()).toHaveLength(0);
  });

  it('정상_흐름_input_classifying_extracting_result', async () => {
    const createReq = deferred();
    const extractReq = deferred();
    respond('create', createReq.promise);
    respond('extract', extractReq.promise);
    const { result } = await mount();
    expect(result.current.state.phase).toBe('input');

    await startFlow(result);
    expect(result.current.state).toMatchObject({ phase: 'classifying', filled: 0, label: '정리하는 중' });
    expect(result.current.state.log).toEqual([{ text: '문장을 나누는 중…', tone: 'run' }]);
    expect(announced).toHaveBeenLastCalledWith('정리하는 중');

    await act(async () => { jest.advanceTimersByTime(BAR_TICK_MS.classify * 3); });
    expect(result.current.state.filled).toBe(3);
    await act(async () => { jest.advanceTimersByTime(BAR_TICK_MS.classify * 30); });
    expect(result.current.state.filled).toBe(7);

    await act(async () => { createReq.resolve(ok(classified(), 201)); });
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'extracting', filled: 8 });
    expect(result.current.state.log.map((line) => line.text)).toEqual([
      '문장 14개로 나눴어요', '할 일 5 · 아이디어 5 · 둘 다 1', '할 일과 아이디어를 뽑는 중…',
    ]);
    expect(extractCalls().map(([url]) => url)).toEqual(['/brain-dump/d1/extract']);

    await act(async () => { jest.advanceTimersByTime(BAR_TICK_MS.extract * 2); });
    expect(result.current.state.filled).toBe(10);
    await act(async () => { jest.advanceTimersByTime(BAR_TICK_MS.extract * 60); });
    expect(result.current.state.filled).toBe(19);

    await act(async () => { extractReq.resolve(ok(extracted)); });
    await flush();
    const { state } = result.current;
    expect(state).toMatchObject({ phase: 'result', filled: 20, warn: null, label: '정리했어요', truncated: false });
    expect(state.items).toEqual(toClientItems(mock.items, NOW));
    expect(state.log).toHaveLength(4);
    expect(announced).toHaveBeenLastCalledWith('정리했어요');
    expect(announced).toHaveBeenCalledTimes(2);
  });

  it('v2_성공하면_결과초안_쓰고_v1_지운다', async () => {
    await writeDraft(ACCOUNT, TEXT, Date.now());
    respond('create', ok(classified(), 201));
    const { result } = await mount();

    await startFlow(result, `  ${TEXT}\n`);

    expect(createCalls()[0][1].rawText).toBe(TEXT);
    expect(await storedDraft()).toMatchObject({ dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 });
    expect(await storedPending()).toBeNull();
    expect(await readDraft(ACCOUNT, Date.now())).toBeNull();
    expect(aiUsed).toHaveBeenCalledTimes(1);
  });

  describe('결과 초안을 저장소에 못 쓰면', () => {
    // 저장소 목은 jest.fn이라 spyOn이 같은 함수를 돌려준다 — 구현만 바꿨다가 되돌린다.
    const set = AsyncStorage.setItem as unknown as jest.Mock;
    const original = set.getMockImplementation();
    const blockResultDraftWrites = () => set.mockImplementation((key: string, value: string) => (
      key.startsWith(RESULT_DRAFT_PREFIX)
        ? Promise.reject(new Error('저장 공간 없음'))
        : AsyncStorage.multiSet([[key, value]])));
    afterEach(() => {
      set.mockImplementation(original);
    });

    it('보내는_중_표식과_v1_초안을_남긴다', async () => {
      await writeDraft(ACCOUNT, TEXT, Date.now());
      respond('create', ok(classified(), 201));
      blockResultDraftWrites();
      const { result } = await mount();

      await startFlow(result);

      expect(result.current.state.phase).toBe('extracting');
      expect(await storedDraft()).toBeNull();
      expect(await storedPending()).toMatchObject({ requestId: requestIds()[0] });
      expect(await readDraft(ACCOUNT, Date.now())).toMatchObject({ rawText: TEXT });
    });

    it('이_덤프의_초안이_이미_있으면_표식과_v1_초안을_지운다', async () => {
      await writeDraft(ACCOUNT, TEXT, Date.now());
      respond('create', ok(classified(), 200));
      const { result } = await mount();
      await writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 4 }, Date.now());
      blockResultDraftWrites();

      await startFlow(result);

      expect(await storedDraft()).toMatchObject({ dumpId: 'd1', nextClientKey: 4 });
      expect(await storedPending()).toBeNull();
      expect(await readDraft(ACCOUNT, Date.now())).toBeNull();
    });

    it('확정에_성공하면_남은_보내는_중_표식을_지운다', async () => {
      // 표식이 남으면 같은 글을 10분 안에 다시 보낼 때 이미 확정한 덤프가 말없이 돌아온다
      respond('create', ok(classified(), 201));
      respond('extract', ok(extracted));
      respond('confirm', ok({ tasks: [{}], ideas: [] }, 201));
      blockResultDraftWrites();
      const { result } = await mount();
      await startFlow(result);
      expect(result.current.state.phase).toBe('result');
      expect(await storedPending()).toMatchObject({ requestId: requestIds()[0] });

      await act(async () => { void result.current.confirm(); });
      await flush();

      expect(result.current.state.phase).toBe('done');
      expect(await storedPending()).toBeNull();
    });
  });

  it('뽑기가_이미_확정된_덤프를_돌려주면_초안을_버리고_입력으로_할일·아이디어를_다시_읽게_한다', async () => {
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    try {
      respond('create', ok(classified(), 201));
      respond('extract', ok({ ...extracted, stage: 'CONFIRMED' }));
      const { result } = await mount();

      await startFlow(result);

      expect(result.current.state).toMatchObject({ phase: 'input', view: null, items: [] });
      expect(await storedDraft()).toBeNull();
      expect(invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown }).queryKey))
        .toEqual(expect.arrayContaining([keys.planning, keys.ideas]));
    } finally {
      invalidate.mockRestore();
    }
  });

  it('같은_requestId가_돌려준_200도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 200));
    const { result } = await mount();
    await startFlow(result);
    expect(aiUsed).toHaveBeenCalledTimes(1);
    expect(result.current.state.phase).toBe('extracting');
  });

  it('빈_글은_보내지_않는다', async () => {
    const { result } = await mount();
    await startFlow(result, '  \n ');
    expect(createCalls()).toHaveLength(0);
    expect(result.current.state.phase).toBe('input');
  });

  it('정리하는_중에_다시_눌러도_요청은_한번', async () => {
    const { result } = await mount();
    await act(async () => {
      void result.current.start(TEXT);
      void result.current.start(TEXT);
    });
    await flush();
    expect(createCalls()).toHaveLength(1);
  });

  it('저장소가_느려도_누르는_즉시_정리하는_중이고_두번째_누름은_무시', async () => {
    const getItem = AsyncStorage.getItem as jest.Mock;
    const original = getItem.getMockImplementation();
    const { result } = await mount();
    const readsBefore = getItem.mock.calls.length;
    // 끝나지 않는 읽기는 계정 키 줄을 영영 붙잡아 다음 테스트를 멈춘다. 끝에서 풀어 준다.
    const slowRead = deferred<null>();
    getItem.mockImplementation(() => slowRead.promise);
    try {
      await act(async () => { void result.current.start(TEXT); });
      await flush();
      expect(result.current.state.phase).toBe('classifying');
      await act(async () => { void result.current.start(TEXT); });
      await flush();
      expect(getItem.mock.calls.length - readsBefore).toBe(1);
      expect(createCalls()).toHaveLength(0);
    } finally {
      getItem.mockImplementation(original);
      await act(async () => { slowRead.resolve(null); });
      await flush();
    }
    expect(createCalls()).toHaveLength(1);
  });

  it('움직임_줄이기면_막대가_바로_단계_끝_앞이고_칸_타이머가_없다', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValueOnce(true);
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state).toMatchObject({ phase: 'classifying', filled: 7 });
    expect(leftoverTimers()).toBe(0);
  });
});

describe('실패와 다시 시도', () => {
  it('뽑기_실패_뒤_retry는_extract만', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false, error: '항목을 뽑다가 멈췄어요.' }));
    const { result } = await mount();
    await startFlow(result);

    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'extract', filled: 8, warn: [9, 20], label: '정리하다 멈췄어요',
      error: { kind: 'extractFailed', attemptsLeft: 1 },
    });
    expect(result.current.state.log.at(-1)).toEqual({ text: '항목을 뽑다가 멈췄어요', tone: 'err' });

    respond('extract', ok(extracted));
    await act(async () => { void result.current.retry(); });
    await flush();

    expect(createCalls()).toHaveLength(1);
    expect(extractCalls()).toHaveLength(2);
    expect(result.current.state.phase).toBe('result');
  });

  it('분류_실패_뒤_retry는_같은_requestId', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }));
    const { result } = await mount();
    await startFlow(result);

    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'classify', filled: 0, warn: [1, 8], error: { kind: 'timeout' },
    });
    expect(result.current.state.log).toEqual([{ text: '문장을 나누다가 멈췄어요', tone: 'err' }]);

    respond('create', ok(classified(), 200));
    await act(async () => { void result.current.retry(); });
    await flush();

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).toBe(requestIds()[0]);
    expect(result.current.state.phase).toBe('extracting');
  });

  it('분류_실패가_환불을_알리면_사용량을_새로_읽는다', async () => {
    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.error).toMatchObject({ kind: 'classifyFailed', refunded: true });
    expect(aiUsed).toHaveBeenCalledTimes(1);
  });

  it('분류_한도_초과는_입력으로_돌아가고_사용량을_새로_읽는다', async () => {
    respond('create', fail(429, { code: 'AI_USAGE_LIMIT_EXCEEDED', error: '오늘 쓸 수 있는 AI 사용량을 모두 썼어요.' }));
    const { result } = await mount();
    await startFlow(result);

    expect(result.current.state).toMatchObject({ phase: 'input', error: { kind: 'limit' } });
    expect(aiUsed).toHaveBeenCalledTimes(1);
    expect(await storedPending()).toBeNull();

    respond('create', ok(classified(), 201));
    await startFlow(result);
    expect(createCalls()).toHaveLength(2);
    expect(result.current.state).toMatchObject({ phase: 'extracting', error: null });
  });

  it('분류_길이_초과는_입력으로_돌아간다', async () => {
    respond('create', fail(400, { code: 'DUMP_TOO_LONG', error: '1,500자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.' }));
    const { result } = await mount();
    await startFlow(result);

    expect(result.current.state).toMatchObject({ phase: 'input', error: { kind: 'tooLong' } });
    expect(aiUsed).not.toHaveBeenCalled();
  });

  it('글을_고치면_새_requestId', async () => {
    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }), fail(502, { code: 'AI_CLASSIFY_FAILED' }));
    const { result } = await mount();
    await startFlow(result);
    await startFlow(result, `${TEXT} 하나 더`);

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect(createCalls()[1][1].rawText).toBe(`${TEXT} 하나 더`);
  });

  it('분류_실패_뒤_같은_글로_다시_누르면_같은_requestId', async () => {
    respond('create', reject({ code: 'ERR_NETWORK' }), ok(classified(), 200));
    const { result } = await mount();
    await startFlow(result);
    await startFlow(result, `${TEXT}  `);

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).toBe(requestIds()[0]);
  });

  it('requestId가_10분을_넘겨_쓰였으면_다시_시도는_새_id', async () => {
    respond('create', fail(409, { code: 'REQUEST_ID_REUSED' }), ok(classified(), 201));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.error?.kind).toBe('requestIdReused');

    await act(async () => { void result.current.retry(); });
    await flush();

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect(result.current.state.phase).toBe('extracting');
  });

  it('두번째_실패는_refunded와_invalidateAfterAi', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false }));
    const { result } = await mount();
    await startFlow(result);
    expect(aiUsed).toHaveBeenCalledTimes(1);

    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 0, refunded: true }));
    await act(async () => { void result.current.retry(); });
    await flush();

    expect(result.current.state).toMatchObject({ phase: 'refunded', warn: [1, 20], filled: 0, log: [] });
    expect(result.current.state.view?.text).toBe(TEXT);
    expect(aiUsed).toHaveBeenCalledTimes(2);
  });

  it('시도를_다_쓴_410도_refunded', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.phase).toBe('refunded');
    expect(aiUsed).toHaveBeenCalledTimes(2);
  });

  it('뽑기_중_24시간_410은_expired', async () => {
    respond('create', ok(classified(), 200));
    respond('extract', fail(410, { code: 'DUMP_EXPIRED' }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state).toMatchObject({ phase: 'expired', warn: [1, 20] });
  });

  it('restartFresh는_새_requestId', async () => {
    respond('create', ok(classified(), 201), ok(classified({ dumpId: 'd2' }), 201));
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.phase).toBe('refunded');

    await act(async () => { void result.current.restartFresh(TEXT); });
    await flush();

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect(createCalls()[1][1].rawText).toBe(TEXT);
    expect(result.current.state.phase).toBe('extracting');
    expect((await storedDraft())?.dumpId).toBe('d2');
  });

  it('처음부터_다시_중_앱을_다시_열어도_같은_글은_같은_requestId', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', refunded: true }));
    const first = await mount();
    await startFlow(first.result);
    expect(first.result.current.state.phase).toBe('refunded');
    await act(async () => { void first.result.current.restartFresh(TEXT); });
    await flush();
    first.unmount();

    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })));
    const second = await mount();
    expect(second.result.current.state.phase).toBe('refunded');
    await act(async () => { void second.result.current.restartFresh(TEXT); });
    await flush();

    expect(requestIds()).toHaveLength(3);
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect(requestIds()[2]).toBe(requestIds()[1]);
  });

  it('다시_시도를_연달아_눌러도_요청은_한번', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false }));
    const { result } = await mount();
    await startFlow(result);
    await act(async () => {
      void result.current.retry();
      void result.current.retry();
    });
    await flush();
    expect(extractCalls()).toHaveLength(2);
  });

  it('분류_실패_뒤_다시_시도를_연달아_눌러도_v2는_한번', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }));
    const { result } = await mount();
    await startFlow(result);
    await act(async () => {
      void result.current.retry();
      void result.current.retry();
    });
    await flush();
    expect(createCalls()).toHaveLength(2);
  });
});

describe('다시 연 뒤 같은 requestId(보내는 중 표식)', () => {
  async function sendAndLeave(text = TEXT) {
    const first = await mount();
    await startFlow(first.result, text);
    first.unmount();
  }

  it('10분_안에_같은_글로_다시_보내면_같은_requestId', async () => {
    await sendAndLeave();
    expect(await storedPending()).toMatchObject({ requestId: requestIds()[0], startedAt: NOW.getTime() });

    jest.setSystemTime(NOW.getTime() + PENDING_TTL_MS - 1000);
    respond('create', ok(classified(), 200));
    const { result } = await mount();
    await startFlow(result, `${TEXT}\n`);

    expect(requestIds()).toHaveLength(2);
    expect(requestIds()[1]).toBe(requestIds()[0]);
    expect(result.current.state.phase).toBe('extracting');
    expect(await storedPending()).toBeNull();
  });

  it('글이_다르면_새_requestId', async () => {
    await sendAndLeave();
    const { result } = await mount();
    await startFlow(result, `${TEXT} 하나 더`);

    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect((await storedPending())?.requestId).toBe(requestIds()[1]);
  });

  it('10분이_지난_표식은_쓰지_않는다', async () => {
    await sendAndLeave();
    jest.setSystemTime(NOW.getTime() + PENDING_TTL_MS + 1000);
    const { result } = await mount();
    await startFlow(result);

    expect(requestIds()[1]).not.toBe(requestIds()[0]);
  });

  it('표식이_있어도_REQUEST_ID_REUSED면_새_id로_다시_보낸다', async () => {
    await sendAndLeave();
    respond('create', fail(409, { code: 'REQUEST_ID_REUSED' }), ok(classified(), 201));
    const { result } = await mount();
    await startFlow(result);
    expect(requestIds()[1]).toBe(requestIds()[0]);
    expect(result.current.state.error?.kind).toBe('requestIdReused');

    await act(async () => { void result.current.retry(); });
    await flush();

    expect(requestIds()).toHaveLength(3);
    expect(requestIds()[2]).not.toBe(requestIds()[0]);
    expect(result.current.state.phase).toBe('extracting');
  });

  it('시간_초과는_표식을_남기고_서버가_답한_실패는_지운다', async () => {
    respond('create', reject({ code: 'ECONNABORTED' }), fail(504, {}));
    const { result } = await mount();
    await startFlow(result);
    expect((await storedPending())?.requestId).toBe(requestIds()[0]);
    await act(async () => { void result.current.retry(); });
    await flush();
    expect((await storedPending())?.requestId).toBe(requestIds()[0]);

    respond('create', fail(502, { code: 'AI_CLASSIFY_FAILED', refunded: true }));
    await act(async () => { void result.current.retry(); });
    await flush();
    expect(await storedPending()).toBeNull();
  });

  it('다시_보내도_표식의_시작_시각은_처음_보낸_때다', async () => {
    respond('create', reject({ code: 'ERR_NETWORK' }));
    const { result } = await mount();
    await startFlow(result);
    jest.setSystemTime(NOW.getTime() + 60_000);
    await act(async () => { void result.current.retry(); });
    await flush();
    expect((await storedPending())?.startedAt).toBe(NOW.getTime());
  });

  it('isFreeResend는_표식과_같은_글일_때만_참', async () => {
    await sendAndLeave();
    expect(await isFreeResend(ACCOUNT, `  ${TEXT}\n`)).toBe(true);
    expect(await isFreeResend(ACCOUNT, `${TEXT} 하나 더`)).toBe(false);
    expect(await isFreeResend(ACCOUNT, '   ')).toBe(false);
    expect(await isFreeResend(null, TEXT)).toBe(false);
    jest.setSystemTime(NOW.getTime() + PENDING_TTL_MS + 1000);
    expect(await isFreeResend(ACCOUNT, TEXT)).toBe(false);
  });
});

describe('다른 요청이 뽑는 중(409)', () => {
  it('409면_GET으로_기다린다', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }));
    respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })), ok({ ...classified(), ...extracted }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.phase).toBe('extracting');
    expect(get).not.toHaveBeenCalled();

    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs); });
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.current.state.phase).toBe('extracting');

    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs); });
    await flush();
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0][0]).toBe('/brain-dump/d1');
    expect(result.current.state.phase).toBe('result');
    expect(result.current.state.items).toHaveLength(mock.items.length);
  });

  it('기다리다_두번째_실패를_보면_refunded와_invalidateAfterAi', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }));
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })));
    const { result } = await mount();
    await startFlow(result);
    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs); });
    await flush();

    expect(result.current.state.phase).toBe('refunded');
    expect(aiUsed).toHaveBeenCalledTimes(2);
  });

  it('기다리다_첫_실패를_보면_다시_시도_1번_남음', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }));
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })));
    const { result } = await mount();
    await startFlow(result);
    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs); });
    await flush();

    expect(result.current.state).toMatchObject({ phase: 'error', failedStage: 'extract', error: { attemptsLeft: 1 } });
  });
});

describe('복원', () => {
  const draftOf = (over: object = {}) => ({ dumpId: 'd1', edits: {}, added: [] as ClientItem[], nextClientKey: 1, ...over });
  const saveDraft = (over: object = {}, account = ACCOUNT) => writeResultDraft(account, draftOf(over), Date.now());

  it('복원_EXTRACTED는_편집을_덮고_지난마감_수를_알린다', async () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0);
    jest.setSystemTime(restoredAt);
    const base = toClientItems(mock.items, restoredAt);
    const edited = { ...base.find((item) => item.key === 'i10')!, selected: false };
    const rescued: ClientItem = {
      key: 'c1', kind: 'IDEA', sourceSegments: [2], selected: true, task: null,
      idea: { title: '아 졸려', content: '', category: 'OTHER', parentKey: null },
    };
    await saveDraft({ edits: { i10: edited }, added: [rescued], nextClientKey: 2 });
    respond('get', ok({ ...classified(), ...extracted }));

    const { result, firstPhase } = await mount();
    expect(firstPhase).toBe('restoring');

    const { state } = result.current;
    expect(state.phase).toBe('result');
    expect(state.restoredCleared).toBe(2);
    expect(state.nextClientKey).toBe(2);
    expect(state.items.map((item) => item.key)).toEqual(['i1', 'c1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i10']);
    expect(state.items.find((item) => item.key === 'i10')!.selected).toBe(false);
    expect(state.items.find((item) => item.key === 'i8')!.task).toMatchObject({ deadlineMode: 'NONE', deadline: null });
    expect(state.items.find((item) => item.key === 'i1')!.task!.deadline).toBe('2026-12-11T10:00:00');
    expect(extractCalls()).toHaveLength(0);
    expect(get.mock.calls[0][0]).toBe('/brain-dump/d1');
  });

  it('nextClientKey는_복원된_c_키를_다시_쓰지_않는다', async () => {
    const rescued: ClientItem = {
      key: 'c3', kind: 'IDEA', sourceSegments: [12], selected: true, task: null,
      idea: { title: '요즘 왜 이렇게 피곤하지', content: '', category: 'OTHER', parentKey: null },
    };
    await saveDraft({ added: [rescued], nextClientKey: 1 });
    respond('get', ok({ ...classified(), ...extracted }));
    const { result } = await mount();
    expect(result.current.state).toMatchObject({ phase: 'result', nextClientKey: 4 });
  });

  it('새로_뽑은_결과의_nextClientKey는_1', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', ok(extracted));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state).toMatchObject({ phase: 'result', nextClientKey: 1, restoredCleared: 0 });
  });

  describe('복원해_이어_뽑은_오래된_덤프도_지난_마감을_비운다', () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0);
    const expectCleared = (state: DumpFlow['state']) => {
      expect(state).toMatchObject({ phase: 'result', restoredCleared: 2 });
      expect(state.items.find((item) => item.key === 'i8')!.task).toMatchObject({ deadlineMode: 'NONE', deadline: null });
      expect(state.items.find((item) => item.key === 'i1')!.task!.deadline).toBe('2026-12-11T10:00:00');
    };

    it('EXTRACTING을_이어_뽑을_때', async () => {
      jest.setSystemTime(restoredAt);
      await saveDraft();
      respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })));
      respond('extract', ok(extracted));
      const { result } = await mount();
      expectCleared(result.current.state);
    });

    it('EXTRACT_FAILED를_다시_시도할_때', async () => {
      jest.setSystemTime(restoredAt);
      await saveDraft();
      respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })));
      const { result } = await mount();
      respond('extract', ok(extracted));
      await act(async () => { void result.current.retry(); });
      await flush();
      expectCleared(result.current.state);
    });
  });

  it('복원_CONFIRMED는_초안을_지우고_input', async () => {
    await saveDraft();
    respond('get', ok({ ...classified(), ...extracted, stage: 'CONFIRMED' }));
    const { result } = await mount();
    expect(result.current.state.phase).toBe('input');
    expect(await storedDraft()).toBeNull();
  });

  it.each([[404, 'NOT_FOUND'], [403, 'FORBIDDEN']])('복원_%s는_초안을_지우고_input', async (status, code) => {
    await saveDraft();
    respond('get', fail(status, { code }));
    const { result } = await mount();
    expect(result.current.state.phase).toBe('input');
    expect(result.current.state.restoreNotice).toBe('정리 결과를 찾을 수 없어요. 새로 적어 주세요.');
    expect(await storedDraft()).toBeNull();
  });

  it('복원_중_연결이_끊기면_input이고_초안은_남긴다', async () => {
    await saveDraft();
    respond('get', reject({ code: 'ERR_NETWORK' }));
    const { result } = await mount();
    expect(result.current.state.phase).toBe('input');
    expect(result.current.state.restoreNotice).toBe('정리 결과를 불러오지 못했어요. 잠시 후 다시 열어 주세요.');
    expect(await storedDraft()).not.toBeNull();
  });

  it('복원_24시간_지남은_expired', async () => {
    await saveDraft();
    jest.setSystemTime(NOW.getTime() + EXTRACT_WINDOW_MS + 60_000);
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })));
    const { result } = await mount();
    expect(result.current.state).toMatchObject({ phase: 'expired', warn: [1, 20] });
    expect(result.current.state.view?.text).toBe(TEXT);
    expect(extractCalls()).toHaveLength(0);
  });

  it('복원_CLASSIFIED와_EXTRACTING은_뽑기를_이어간다', async () => {
    await saveDraft();
    respond('get', ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 })));
    respond('extract', ok(extracted));
    const { result } = await mount();
    expect(extractCalls()).toHaveLength(1);
    expect(createCalls()).toHaveLength(0);
    expect(result.current.state.phase).toBe('result');
  });

  it('복원_EXTRACT_FAILED_1회는_다시_시도_화면이고_스스로_뽑지_않는다', async () => {
    await saveDraft();
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })));
    const { result } = await mount();
    expect(result.current.state).toMatchObject({
      phase: 'error', failedStage: 'extract', warn: [9, 20], filled: 8, error: { kind: 'extractFailed', attemptsLeft: 1 },
    });
    expect(extractCalls()).toHaveLength(0);

    respond('extract', ok(extracted));
    await act(async () => { void result.current.retry(); });
    await flush();
    expect(extractCalls()).toHaveLength(1);
    expect(result.current.state.phase).toBe('result');
  });

  it('복원_시도_2는_refunded와_invalidateAfterAi', async () => {
    await saveDraft();
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true })));
    const { result } = await mount();
    expect(result.current.state.phase).toBe('refunded');
    expect(aiUsed).toHaveBeenCalledTimes(1);
    expect(await storedDraft()).not.toBeNull();
  });

  it('계정이_바뀌면_그_계정의_초안으로_다시_복원한다', async () => {
    await saveDraft({ dumpId: 'd9' }, 'other@example.com');
    const { result, rerender } = await mount();
    expect(result.current.state.phase).toBe('input');

    respond('get', ok({ ...classified({ dumpId: 'd9' }), ...extracted, dumpId: 'd9' }));
    await rerender({ accountKey: 'other@example.com' });
    await flush();
    expect(get.mock.calls[0][0]).toBe('/brain-dump/d9');
    expect(result.current.state.phase).toBe('result');
  });
});

describe('확정', () => {
  async function toResult() {
    respond('create', ok(classified(), 201));
    respond('extract', ok(extracted));
    const view = await mount();
    await startFlow(view.result);
    expect(view.result.current.state.phase).toBe('result');
    return view;
  }

  it('확정_두번_눌러도_요청_한번', async () => {
    const { result } = await toResult();
    const confirmReq = deferred();
    respond('confirm', confirmReq.promise);

    await act(async () => {
      void result.current.confirm();
      void result.current.confirm();
    });
    expect(result.current.state.phase).toBe('confirming');
    expect(confirmCalls()).toHaveLength(1);

    await act(async () => { confirmReq.resolve(ok({ tasks: [{}, {}], ideas: [{}] }, 201)); });
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'done', done: { tasks: 2, ideas: 1 } });
    expect(await storedDraft()).toBeNull();
    expect(confirmCalls()).toHaveLength(1);
  });

  it('확정_본문은_고른_항목만', async () => {
    const { result } = await toResult();
    respond('confirm', ok({ tasks: [], ideas: [] }, 201));
    await act(async () => {
      result.current.setItems((items) => items.map((item) => (item.key === 'i2' ? { ...item, selected: false } : item)));
    });
    await act(async () => { void result.current.confirm(); });
    await flush();

    const [url, body] = confirmCalls()[0];
    expect(url).toBe('/brain-dump/d1/confirm-v2');
    expect(body.items.map((item: { key: string }) => item.key)).not.toContain('i2');
    expect(body.items).toHaveLength(mock.items.length - 1);
  });

  it('alreadyConfirmed는_done', async () => {
    const { result } = await toResult();
    respond('confirm', fail(409, { code: 'DUMP_ALREADY_CONFIRMED' }));
    await act(async () => {
      result.current.setItems((items) => items.map((item) => (item.key === 'i10' ? { ...item, selected: false } : item)));
    });
    await act(async () => { void result.current.confirm(); });
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'done', done: { tasks: 5, ideas: 5 } });
    expect(await storedDraft()).toBeNull();
  });

  it('항목_검증_실패는_result와_itemKey', async () => {
    const { result } = await toResult();
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i8', field: 'task.deadline', error: '마감일시는 현재 시간 이후로 설정해야 합니다.' }));
    await act(async () => { void result.current.confirm(); });
    await flush();
    expect(result.current.state).toMatchObject({
      phase: 'result', error: { kind: 'itemInvalid', itemKey: 'i8', field: 'task.deadline' },
    });
    expect(await storedDraft()).not.toBeNull();
  });

  describe('확정 뒤 할 일·아이디어 다시 읽기(화면을 떠났어도)', () => {
    let invalidate: jest.SpyInstance;
    beforeEach(() => {
      invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    });
    afterEach(() => {
      invalidate.mockRestore();
    });
    const invalidatedKeys = () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown }).queryKey);

    /** 확정을 보낸 뒤 화면을 내리고(뒤로 가기), 그다음에 응답을 settle로 끝낸다. */
    async function confirmThenLeave(settle: (request: ReturnType<typeof deferred>) => void) {
      const view = await toResult();
      const confirmReq = deferred();
      respond('confirm', () => confirmReq.promise);
      await act(async () => { void view.result.current.confirm(); });
      view.unmount();
      await act(async () => { settle(confirmReq); });
      await flush();
    }

    it('201', async () => {
      await confirmThenLeave((request) => request.resolve(ok({ tasks: [{}], ideas: [{}] }, 201)));
      expect(invalidatedKeys()).toEqual(expect.arrayContaining([keys.planning, keys.ideas]));
    });

    it('409_이미_확정', async () => {
      await confirmThenLeave((request) => request.reject(httpError(409, { code: 'DUMP_ALREADY_CONFIRMED' })));
      expect(invalidatedKeys()).toEqual(expect.arrayContaining([keys.planning, keys.ideas]));
    });

    it('검증_실패는_다시_읽지_않는다', async () => {
      await confirmThenLeave((request) => request.reject(
        httpError(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i8', field: 'task.deadline' }),
      ));
      expect(invalidatedKeys()).not.toContainEqual(keys.planning);
      expect(invalidatedKeys()).not.toContainEqual(keys.ideas);
    });
  });
});

describe('결과 편집 임시 저장', () => {
  const rescued = (n: number, segment: number): ClientItem => ({
    key: `c${n}`, kind: 'IDEA', sourceSegments: [segment], selected: true, task: null,
    idea: { title: '아 졸려', content: '', category: 'OTHER', parentKey: null },
  });
  const retitle = (key: string, title: string) => (items: ClientItem[]) => items.map((item) => (
    item.key === key ? { ...item, task: { ...item.task!, title } } : item
  ));

  async function toResult() {
    respond('create', ok(classified(), 201));
    respond('extract', ok(extracted));
    const view = await mount();
    await startFlow(view.result);
    expect(view.result.current.state.phase).toBe('result');
    return view;
  }

  it('편집은_400ms_모아_한_번에_쓴다', async () => {
    const { result } = await toResult();
    await act(async () => { result.current.setItems(retitle('i1', '안건 1')); });
    await act(async () => { jest.advanceTimersByTime(200); });
    await act(async () => { result.current.setItems(retitle('i1', '안건 2')); });
    await act(async () => { jest.advanceTimersByTime(399); });
    await flush();
    expect((await storedDraft())?.edits).toEqual({});

    await act(async () => { jest.advanceTimersByTime(1); });
    await flush();
    const draft = await storedDraft();
    expect(draft?.dumpId).toBe('d1');
    expect(draft?.edits.i1.task?.title).toBe('안건 2');
    expect(Object.keys(draft!.edits)).toEqual(mock.items.map((item) => item.key));
    expect(draft?.added).toEqual([]);
  });

  it('구제_항목은_added에_가고_nextClientKey가_넘어간다', async () => {
    const { result } = await toResult();
    expect(result.current.state.nextClientKey).toBe(1);
    await act(async () => { result.current.setItems((items) => [...items, rescued(1, 2)]); });
    expect(result.current.state.nextClientKey).toBe(2);
    await act(async () => { result.current.setItems((items) => [...items, rescued(2, 12)]); });
    expect(result.current.state.nextClientKey).toBe(3);

    await act(async () => { jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS); });
    await flush();
    const draft = await storedDraft();
    expect(draft?.added.map((item) => item.key)).toEqual(['c1', 'c2']);
    expect(draft?.nextClientKey).toBe(3);
    expect(draft?.edits.c1).toBeUndefined();
  });

  it('복원으로_비운_지난_마감은_편집_없이도_곧바로_남아_알림이_되풀이되지_않는다', async () => {
    const restoredAt = new Date(2026, 11, 11, 9, 0, 0);
    jest.setSystemTime(restoredAt);
    await writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 }, Date.now());
    respond('get', ok({ ...classified(), ...extracted }), ok({ ...classified(), ...extracted }));
    const first = await mount();
    expect(first.result.current.state.restoredCleared).toBe(2);
    expect((await storedDraft())?.edits.i8.task).toMatchObject({ deadlineMode: 'NONE', deadline: null });
    first.unmount();

    const second = await mount();
    expect(second.result.current.state).toMatchObject({ phase: 'result', restoredCleared: 0 });
  });

  it('버린_뒤에는_모아_둔_편집을_쓰지_않는다', async () => {
    const { result } = await toResult();
    await act(async () => { result.current.setItems(retitle('i1', '버릴 편집')); });
    await act(async () => { result.current.reset(); });
    await act(async () => { jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS * 2); });
    await flush();
    expect(await storedDraft()).toBeNull();
  });

  it('화면을_떠나면_모아_둔_편집을_바로_쓴다', async () => {
    const { result, unmount } = await toResult();
    await act(async () => { result.current.setItems(retitle('i1', '떠나기 직전 편집')); });
    unmount();
    await flush();
    expect((await storedDraft())?.edits.i1.task?.title).toBe('떠나기 직전 편집');
  });

  it('앱이_백그라운드나_비활성으로_가면_모아_둔_편집을_바로_쓴다', async () => {
    const { result } = await toResult();
    const [onChange] = appStateHandlers().slice(-1);
    expect(onChange).toBeDefined();

    await act(async () => { result.current.setItems(retitle('i1', '백그라운드 직전')); });
    act(() => { onChange('background'); });
    await flush();
    expect((await storedDraft())?.edits.i1.task?.title).toBe('백그라운드 직전');

    await act(async () => { result.current.setItems(retitle('i1', '비활성 직전')); });
    act(() => { onChange('active'); });
    await flush();
    expect((await storedDraft())?.edits.i1.task?.title).toBe('백그라운드 직전');
    act(() => { onChange('inactive'); });
    await flush();
    expect((await storedDraft())?.edits.i1.task?.title).toBe('비활성 직전');
  });

  it('로그아웃이_지운_초안은_모아_둔_편집이_되살리지_않는다', async () => {
    const { result, unmount } = await toResult();
    await act(async () => { result.current.setItems(retitle('i1', '로그아웃 직전')); });
    await clearResultDraft(ACCOUNT);
    await act(async () => { jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS); });
    await flush();
    expect(await storedDraft()).toBeNull();

    await act(async () => { result.current.setItems(retitle('i1', '한 번 더')); });
    unmount();
    await flush();
    expect(await storedDraft()).toBeNull();
  });

  it('쓰기를_시작한_뒤_곧바로_지워도_되살아나지_않는다', async () => {
    const { result } = await toResult();
    const [onChange] = appStateHandlers().slice(-1);
    await act(async () => { result.current.setItems(retitle('i1', '지우기 직전')); });
    // 읽기와 쓰기 사이에 지우기가 끼면 지운 초안 위에 다시 쓴다. 한 차례로 읽고 써야 지우기가 마지막이 된다.
    act(() => {
      onChange('background');
      void clearResultDraft(ACCOUNT);
    });
    await flush();
    expect(await storedDraft()).toBeNull();
  });

  it('다른_덤프의_초안은_덮어쓰지_않는다', async () => {
    const { result } = await toResult();
    await act(async () => { result.current.setItems(retitle('i1', '이 덤프 편집')); });
    await writeResultDraft(ACCOUNT, { dumpId: 'other', edits: {}, added: [], nextClientKey: 1 }, Date.now());
    await act(async () => { jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS); });
    await flush();
    expect((await storedDraft())?.dumpId).toBe('other');
  });

  it('확정이_실패해도_방금_편집은_초안에_남는다', async () => {
    const { result } = await toResult();
    respond('confirm', reject({ code: 'ERR_NETWORK' }));
    await act(async () => { result.current.setItems(retitle('i1', '확정 직전 편집')); });
    await act(async () => { void result.current.confirm(); });
    await flush();
    expect(result.current.state).toMatchObject({ phase: 'result', error: { kind: 'network' } });
    expect((await storedDraft())?.edits.i1.task?.title).toBe('확정 직전 편집');
  });
});

describe('정리와 버리기', () => {
  it('reset은_결과_초안을_지우고_input', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', ok(extracted));
    const { result } = await mount();
    await startFlow(result);
    await act(async () => { result.current.reset(); });
    await flush();
    expect(result.current.state.phase).toBe('input');
    expect(await storedDraft()).toBeNull();
  });

  it('언마운트_뒤_늦은_응답은_무시', async () => {
    const createReq = deferred();
    respond('create', createReq.promise);
    const { result, unmount } = await mount();
    await startFlow(result);
    unmount();

    await act(async () => { createReq.resolve(ok(classified(), 201)); });
    await flush();

    expect(extractCalls()).toHaveLength(0);
    expect(await storedDraft()).toBeNull();
    expect(leftoverTimers()).toBe(0);
  });

  it('언마운트_뒤_늦은_성공은_보내는_중_표식을_남긴다', async () => {
    const createReq = deferred();
    respond('create', createReq.promise);
    const { result, unmount } = await mount();
    await startFlow(result);
    unmount();

    await act(async () => { createReq.resolve(ok(classified(), 201)); });
    await flush();

    expect(await storedPending()).toMatchObject({ requestId: requestIds()[0] });
    expect(aiUsed).toHaveBeenCalledTimes(1);
  });

  it('언마운트_뒤_온_뽑기_환불도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 201));
    const extractReq = deferred();
    respond('extract', extractReq.promise);
    const { result, unmount } = await mount();
    await startFlow(result);
    expect(aiUsed).toHaveBeenCalledTimes(1);
    unmount();

    await act(async () => { extractReq.reject(httpError(410, { code: 'EXTRACT_EXHAUSTED', refunded: true })); });
    await flush();
    expect(aiUsed).toHaveBeenCalledTimes(2);
  });

  it('언마운트_뒤_온_분류_환불도_사용량을_새로_읽는다', async () => {
    const createReq = deferred();
    respond('create', createReq.promise);
    const { result, unmount } = await mount();
    await startFlow(result);
    unmount();

    await act(async () => { createReq.reject(httpError(502, { code: 'AI_CLASSIFY_FAILED', refunded: true })); });
    await flush();
    expect(aiUsed).toHaveBeenCalledTimes(1);
  });

  it('화면을_떠난_뒤_기다리다_본_환불도_사용량을_새로_읽는다', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }));
    const getReq = deferred();
    respond('get', getReq.promise);
    const { result, rerender } = await mount();
    await startFlow(result);
    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs); });
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
    expect(aiUsed).toHaveBeenCalledTimes(1);

    await rerender({ accountKey: 'other@example.com' });
    await act(async () => { getReq.resolve(ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true }))); });
    await flush();
    expect(aiUsed).toHaveBeenCalledTimes(2);
    expect(result.current.state.phase).toBe('input');
  });

  describe('v2 성공 뒤 보내는 중 표식을 지우는 사이', () => {
    // 표식 지우기(AsyncStorage.removeItem)를 붙잡아 그 사이에 로그아웃·떠나기를 끼운다.
    // 저장소 목은 jest.fn이라 spyOn이 같은 함수를 돌려준다 — 구현만 바꿨다가 되돌린다.
    const remove = AsyncStorage.removeItem as unknown as jest.Mock;
    const original = remove.getMockImplementation();
    let gate: ReturnType<typeof deferred<void>>;
    beforeEach(() => {
      gate = deferred<void>();
      remove.mockImplementation((key: string) => (key.startsWith(PENDING_PREFIX)
        ? gate.promise.then(() => AsyncStorage.multiRemove([key]))
        : AsyncStorage.multiRemove([key])));
    });
    afterEach(() => {
      remove.mockImplementation(original);
    });

    it('로그아웃이_지운_결과_초안을_되살리지_않는다', async () => {
      respond('create', ok(classified(), 201));
      const { result, unmount } = await mount();
      await startFlow(result);
      // AuthContext.signOut과 같은 순서: 계정이 바뀌어 화면이 내려간 뒤 결과 초안을 지운다
      unmount();
      await clearResultDraft(ACCOUNT);
      await act(async () => { gate.resolve(); });
      await flush();
      expect(await storedDraft()).toBeNull();
      expect(extractCalls()).toHaveLength(0);
    });

    it('화면만_떠났으면_결과_초안이_남아_다시_열면_이_덤프로_이어진다', async () => {
      respond('create', ok(classified(), 201));
      const { result, unmount } = await mount();
      await startFlow(result);
      unmount();
      await act(async () => { gate.resolve(); });
      await flush();
      expect(await storedDraft()).toMatchObject({ dumpId: 'd1' });
      expect(await storedPending()).toBeNull();
    });
  });

  it('결과_초안을_다_쓴_뒤에야_보내는_중_표식을_지운다', async () => {
    // 표식을 먼저 지우고 초안 쓰기 전에 앱이 죽으면 둘 다 없어 같은 글이 새 id로 다시 차감된다
    const set = AsyncStorage.setItem as unknown as jest.Mock;
    const original = set.getMockImplementation();
    const gate = deferred<void>();
    set.mockImplementation((key: string, value: string) => (key.startsWith(RESULT_DRAFT_PREFIX)
      ? gate.promise.then(() => AsyncStorage.multiSet([[key, value]]))
      : AsyncStorage.multiSet([[key, value]])));
    try {
      respond('create', ok(classified(), 201));
      const { result } = await mount();
      await startFlow(result);
      // 초안 읽기는 붙잡힌 쓰기 뒤에 줄을 서므로 저장소 키로 직접 본다
      const draftKeys = async () => (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(RESULT_DRAFT_PREFIX));
      expect(await storedPending()).toMatchObject({ requestId: expect.any(String) });
      expect(await draftKeys()).toEqual([]);

      await act(async () => { gate.resolve(); });
      await flush();
      expect(await storedDraft()).toMatchObject({ dumpId: 'd1' });
      expect(await storedPending()).toBeNull();
    } finally {
      // 붙잡은 쓰기를 풀어 두어야 같은 계정 키 줄에 선 다음 테스트의 저장이 막히지 않는다
      gate.resolve();
      await flush();
      set.mockImplementation(original);
    }
  });

  it('announceDetail은_단계_라벨과_한_번에_알린다', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false }));
    const { result } = await mount({
      announceDetail: (state) => (state.phase === 'error' ? `덧붙임 ${state.failedStage}` : null),
    });
    await startFlow(result);
    expect(result.current.state.phase).toBe('error');
    expect(announced).toHaveBeenLastCalledWith('정리하다 멈췄어요. 덧붙임 extract');
    expect(announced).not.toHaveBeenCalledWith('정리하다 멈췄어요');
    expect(announced).toHaveBeenCalledWith('정리하는 중');
  });

  it('기다리는_중_reset은_대기를_멈추고_타이머를_남기지_않는다', async () => {
    respond('create', ok(classified(), 201));
    respond('extract', fail(409, { code: 'EXTRACT_IN_PROGRESS' }));
    const { result } = await mount();
    await startFlow(result);
    expect(result.current.state.phase).toBe('extracting');

    await act(async () => { result.current.reset(); });
    await flush();
    await act(async () => { jest.advanceTimersByTime(EXTRACT_POLL.intervalMs * 3); });
    await flush();

    expect(get).not.toHaveBeenCalled();
    expect(result.current.state.phase).toBe('input');
    expect(result.current.state.error).toBeNull();
    expect(leftoverTimers()).toBe(0);
  });
});
