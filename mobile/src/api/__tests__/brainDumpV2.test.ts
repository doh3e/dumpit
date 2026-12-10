import { api } from '../client';
import {
  DUMP_TIMEOUTS,
  EXTRACT_POLL,
  classifyDumpError,
  confirmDump,
  createDump,
  extractDump,
  getDump,
  newRequestId,
  waitForExtract,
} from '../brainDump';

jest.mock('../client', () => ({
  api: { post: jest.fn(), get: jest.fn() },
  getApiErrorMessage: (error: { response?: { data?: { error?: string } } }) => error?.response?.data?.error ?? '기본 안내',
}));

const mockedApi = api as jest.Mocked<typeof api>;
const httpError = (status: number, data: object = {}) => ({ isAxiosError: true, response: { status, data } });
const sleepOk = () => jest.fn().mockResolvedValue(undefined);

beforeEach(() => {
  mockedApi.post.mockReset();
  mockedApi.get.mockReset();
});

describe('요청', () => {
  it('제한 시간 값은 웹과 같다', () => {
    expect(DUMP_TIMEOUTS).toEqual({ create: 35000, extract: 65000 });
    expect(EXTRACT_POLL).toEqual({ intervalMs: 3000, maxPolls: 30 });
  });

  it('createDump는_15초_기본을_덮는다', async () => {
    mockedApi.post.mockResolvedValue({ status: 201, data: { dumpId: 'd1' } });
    await createDump('할 일', 'r1');
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/brain-dump/v2',
      { rawText: '할 일', requestId: 'r1' },
      { timeout: DUMP_TIMEOUTS.create },
    );
  });

  it('201은_reused_false_200은_true', async () => {
    mockedApi.post.mockResolvedValueOnce({ status: 201, data: { dumpId: 'd1' } });
    expect(await createDump('a', 'r')).toEqual({ view: { dumpId: 'd1' }, reused: false });
    mockedApi.post.mockResolvedValueOnce({ status: 200, data: { dumpId: 'd1' } });
    expect((await createDump('a', 'r')).reused).toBe(true);
  });

  it('extractDump는_65초로_보내고_items를_돌려준다', async () => {
    mockedApi.post.mockResolvedValue({ status: 200, data: { dumpId: 'd', stage: 'EXTRACTED', items: [1], truncated: false } });
    expect(await extractDump('d')).toEqual({ items: [1], truncated: false, stage: 'EXTRACTED' });
    expect(mockedApi.post).toHaveBeenCalledWith('/brain-dump/d/extract', null, { timeout: DUMP_TIMEOUTS.extract });
  });

  it('getDump와_confirmDump는_35초로_보낸다', async () => {
    mockedApi.get.mockResolvedValue({ data: { stage: 'EXTRACTED' } });
    expect(await getDump('d')).toEqual({ stage: 'EXTRACTED' });
    expect(mockedApi.get).toHaveBeenCalledWith('/brain-dump/d', { timeout: DUMP_TIMEOUTS.create });
    mockedApi.post.mockResolvedValue({ status: 201, data: { tasks: [1], ideas: [2], extra: 0 } });
    expect(await confirmDump('d', [{ key: 'a', kind: 'TASK', task: null, idea: null }])).toEqual({ tasks: [1], ideas: [2] });
    expect(mockedApi.post.mock.calls[0][1]).toEqual({ items: [{ key: 'a', kind: 'TASK', task: null, idea: null }] });
    expect(mockedApi.post.mock.calls[0][2]).toEqual({ timeout: DUMP_TIMEOUTS.create });
  });

  it('newRequestId는_UUID_v4이고_매번_다르다', () => {
    const id = newRequestId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newRequestId()).not.toBe(id);
  });

  it('getRandomValues가_없는_곳에서도_UUID_v4를_만든다', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(newRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
      else delete (globalThis as { crypto?: unknown }).crypto;
    }
  });
});

describe('classifyDumpError', () => {
  const cases: [string, unknown][] = [
    ['timeout', { code: 'ECONNABORTED' }],
    ['timeout', { code: 'ERR_CANCELED' }],
    ['timeout', httpError(504)],
    ['network', { code: 'ERR_NETWORK' }],
    ['tooLong', httpError(400, { code: 'DUMP_TOO_LONG' })],
    ['limit', httpError(429, { code: 'AI_USAGE_LIMIT_EXCEEDED' })],
    ['classifyFailed', httpError(502, { code: 'AI_CLASSIFY_FAILED' })],
    ['extractFailed', httpError(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false })],
    ['inProgress', httpError(409, { code: 'EXTRACT_IN_PROGRESS' })],
    ['exhausted', httpError(410, { code: 'EXTRACT_EXHAUSTED', refunded: true })],
    ['expired', httpError(410, { code: 'DUMP_EXPIRED' })],
    ['alreadyConfirmed', httpError(409, { code: 'DUMP_ALREADY_CONFIRMED' })],
    ['notReady', httpError(409, { code: 'DUMP_NOT_READY' })],
    ['itemInvalid', httpError(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i3', field: 'task.title' })],
    ['notFound', httpError(404, { code: 'NOT_FOUND' })],
    ['notFound', httpError(403, { code: 'FORBIDDEN' })],
    ['server', httpError(500, { code: 'INTERNAL' })],
    ['requestIdReused', httpError(409, { code: 'REQUEST_ID_REUSED' })],
  ];
  it.each(cases)('%s', (kind, error) => {
    expect(classifyDumpError(error).kind).toBe(kind);
  });

  it('화면에_보일_문구에는_진단_태그를_붙이지_않는다', () => {
    const refunded = '문장을 나누다가 멈췄어요. 점수는 돌려드렸어요.';
    expect(classifyDumpError(httpError(502, { code: 'AI_CLASSIFY_FAILED', error: refunded, refunded: true })).message)
      .toBe(refunded);
    expect(classifyDumpError(httpError(500, { code: 'INTERNAL' })).message)
      .toBe('서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    expect(classifyDumpError(httpError(504)).message).not.toContain('[');
    expect(classifyDumpError({ code: 'ERR_NETWORK' }).message).not.toContain('[');
  });

  it('덧붙임_칸과_메시지를_보존한다', () => {
    expect(classifyDumpError(httpError(502, { code: 'AI_EXTRACT_FAILED', attemptsLeft: 1, refunded: false, error: '멈췄어요' })))
      .toEqual({ kind: 'extractFailed', message: '멈췄어요', attemptsLeft: 1, refunded: false });
    expect(classifyDumpError(httpError(400, { code: 'DUMP_ITEM_INVALID', itemKey: 'i3', field: 'task.title' })))
      .toMatchObject({ itemKey: 'i3', field: 'task.title' });
  });
});

describe('waitForExtract', () => {
  it('waitForExtract는_EXTRACTED에서_멈추고_items를_준다', async () => {
    const sleep = sleepOk();
    mockedApi.get
      .mockResolvedValueOnce({ data: { stage: 'EXTRACTING' } })
      .mockResolvedValueOnce({ data: { stage: 'EXTRACTED', items: [{ key: 'a' }], truncated: true } });
    const signal = new AbortController().signal;
    expect(await waitForExtract('d', { sleep, signal })).toEqual({ items: [{ key: 'a' }], truncated: true });
    expect(mockedApi.get).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(EXTRACT_POLL.intervalMs, signal);
    expect((mockedApi.get.mock.calls[0][1] as { signal?: unknown }).signal).toBeUndefined();
  });

  it('EXTRACT_FAILED는_남은_시도와_환불을_센다', async () => {
    const sleep = sleepOk();
    mockedApi.get.mockResolvedValueOnce({ data: { stage: 'EXTRACT_FAILED', extractAttempts: 1 } });
    expect(await waitForExtract('d', { sleep })).toEqual({ failed: true, attemptsLeft: 1, refunded: false });
    mockedApi.get.mockResolvedValueOnce({ data: { stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true } });
    expect(await waitForExtract('d', { sleep })).toEqual({ failed: true, attemptsLeft: 0, refunded: true });
  });

  it('CONFIRMED면_alreadyConfirmed', async () => {
    mockedApi.get.mockResolvedValue({ data: { stage: 'CONFIRMED', items: [] } });
    expect(await waitForExtract('d', { sleep: sleepOk() })).toEqual({ alreadyConfirmed: true });
  });

  it('waitForExtract는_30번_뒤_timedOut', async () => {
    mockedApi.get.mockResolvedValue({ data: { stage: 'EXTRACTING' } });
    expect(await waitForExtract('d', { sleep: sleepOk() })).toEqual({ timedOut: true });
    expect(mockedApi.get).toHaveBeenCalledTimes(EXTRACT_POLL.maxPolls);
  });

  it('중단 신호가_서면_더_부르지_않는다', async () => {
    const controller = new AbortController();
    controller.abort();
    const sleep = sleepOk();
    expect(await waitForExtract('d', { sleep, signal: controller.signal })).toEqual({ aborted: true });
    expect(sleep).not.toHaveBeenCalled();
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it('GET_중에_중단돼도_본_환불은_알린다', async () => {
    const controller = new AbortController();
    const sleep = sleepOk();
    mockedApi.get.mockImplementationOnce(async () => {
      controller.abort();
      return { data: { stage: 'EXTRACT_FAILED', extractAttempts: 2, refunded: true } };
    });
    expect(await waitForExtract('d', { sleep, signal: controller.signal })).toEqual({ aborted: true, refunded: true });

    const second = new AbortController();
    mockedApi.get.mockImplementationOnce(async () => {
      second.abort();
      return { data: { stage: 'EXTRACTING' } };
    });
    expect(await waitForExtract('d', { sleep, signal: second.signal })).toEqual({ aborted: true, refunded: false });
  });

  it('기본_대기는_중단되면_타이머를_지우고_바로_끝난다', async () => {
    jest.useFakeTimers();
    try {
      const controller = new AbortController();
      const waiting = waitForExtract('d', { signal: controller.signal });
      expect(jest.getTimerCount()).toBe(1);
      controller.abort();
      expect(await waiting).toEqual({ aborted: true });
      expect(jest.getTimerCount()).toBe(0);
      expect(mockedApi.get).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
