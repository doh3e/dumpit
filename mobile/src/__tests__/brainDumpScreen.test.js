/* global __dirname */
const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { AccessibilityInfo, BackHandler, PixelRatio, ScrollView, StyleSheet, Text, TextInput } = require('react-native');
const { readFileSync } = require('fs');

let mockTheme;
let mockUser;
let mockUsage;
let mockBackHandler;
const mockRouterBack = jest.fn();
const mockAnnounce = jest.fn();
const mockInvalidateAfterAi = jest.fn();
const mockAnim = { repeats: 0 };

jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../components/common/ConfirmDialogProvider', () => ({
  useConfirm: () => jest.fn().mockResolvedValue(true),
}));
jest.mock('../api/client', () => ({ api: { post: jest.fn(), get: jest.fn() } }));
jest.mock('../auth/AuthContext', () => ({ useAuth: () => ({ me: mockUser }) }));
jest.mock('../query/hooks', () => ({
  useAiUsage: () => ({ data: mockUsage }),
  invalidateAfterAi: (...args) => mockInvalidateAfterAi(...args),
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { back: (...args) => mockRouterBack(...args) },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 780, scale: 1, fontScale: 1 }),
}));
jest.mock('../components/shop/PixelSprite', () => ({ PixelSprite: 'PixelSprite' }));
// 결과 화면의 고르기 시트 — 이 파일은 결과 이전 단계만 본다(결과는 DumpResult.test.js)
jest.mock('@gorhom/bottom-sheet', () => {
  const ReactActual = require('react');
  const Modal = ReactActual.forwardRef(function Modal() {
    return null;
  });
  return { BottomSheetModal: Modal, BottomSheetScrollView: () => null };
});
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('react-native-reanimated', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: { View: 'AnimatedView' },
    useSharedValue: (initial) => ReactActual.useRef({ value: initial }).current,
    useAnimatedStyle: (factory) => factory(),
    withTiming: (toValue, config) => ({ toValue, config }),
    withDelay: (delayMs, animation) => ({ delayMs, animation }),
    withSequence: (...steps) => ({ steps }),
    withRepeat: (animation, reps) => {
      mockAnim.repeats += 1;
      return { animation, reps };
    },
    cancelAnimation: () => {},
  };
});

const asyncStorageModule = require('@react-native-async-storage/async-storage');
const AsyncStorage = asyncStorageModule.default ?? asyncStorageModule;
const { api } = require('../api/client');
const { DUMP_TIMEOUTS } = require('../api/brainDump');
const { readDraft, writeDraft } = require('../brainDump/draft');
const { readPendingDump, textHash, writePendingDump } = require('../brainDump/pending');
const { readResultDraft, writeResultDraft } = require('../brainDump/resultDraft');
const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { DUMP_SCREEN, SHELL } = require('../layout/homeMetrics');
const { default: SegmentBar } = require('../components/common/SegmentBar');
const { default: PixelButton } = require('../components/common/PixelButton');
const { default: PixelGlyph } = require('../components/common/PixelGlyph');
const { default: FloatingPlanet, PLANET_STAGE, planetStage } = require('../components/brainDump/FloatingPlanet');
const { default: DumpProcess, NO_USAGE_NOTICE, PROCESS, STOPPED_MESSAGE } = require('../components/brainDump/DumpProcess');
const { DUMP_TEXT_LIMIT, INPUT_HINT, OVER_NOTICE } = require('../components/brainDump/DumpInput');
const BrainDumpScreen = require('../../app/brain-dump').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const CASES_PATH = `${__dirname}/../../../backend/src/test/resources/dump-v2/dump-item-cases.json`;
const { mock } = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
const ACCOUNT = 'me@example.com';
const TEXT = mock.text;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const classified = (over = {}) => ({
  dumpId: 'd1',
  stage: 'CLASSIFIED',
  text: TEXT,
  segments: mock.segments,
  extractAttempts: 0,
  createdAt: mock.now,
  ...over,
});
const extracted = { dumpId: 'd1', stage: 'EXTRACTED', items: mock.items, truncated: false };
const ok = (data, status = 200) => ({ status, data });
const httpError = (status, data) => ({ isAxiosError: true, response: { status, data } });
// 거절은 요청 때 만든다 — 미리 만들어 두면 처리기가 붙기 전에 unhandled rejection이 된다.
const fail = (status, data) => () => Promise.reject(httpError(status, data));

// 경로별로 응답을 줄 세운다. 줄이 비면 끝나지 않는 요청이다.
let routes;
function respond(name, ...results) {
  routes[name].push(...results);
}
function next(name, arg) {
  const result = routes[name].shift();
  if (result === undefined) return new Promise(() => {});
  if (typeof result === 'function') return result(arg);
  return Promise.resolve(result);
}
const postCalls = (match) => api.post.mock.calls.filter(([url]) => match(url));
const createCalls = () => postCalls((url) => url === '/brain-dump/v2');
const extractCalls = () => postCalls((url) => url.endsWith('/extract'));

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}

// AsyncStorage와 요청 사슬이 모두 끝나도록 마이크로태스크를 넉넉히 돌린다.
const flush = () => act(async () => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
});

let trees;
/** 그린 직후(저장소 읽기 전) 모습을 first로 남기고, 복원이 끝날 때까지 기다린다. */
async function renderScreen() {
  let tree;
  act(() => {
    tree = create(<BrainDumpScreen />);
  });
  trees.push(tree);
  const first = { texts: texts(tree.root), inputs: inputs(tree).length };
  await flush();
  return { tree, first };
}
async function unmount(tree) {
  trees = trees.filter((t) => t !== tree);
  act(() => tree.unmount());
  await flush();
}

const flat = (node) => {
  const style = typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style;
  return StyleSheet.flatten(style) || {};
};
const textOf = (node) => [].concat(node.props.children)
  .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : (c && c.props ? textOf(c) : '')))
  .join('');
const texts = (root) => root.findAllByType(Text).filter((n) => !(n.parent && n.parent.type === Text)).map(textOf);
const textNode = (root, value) => root.findAllByType(Text).find((n) => textOf(n) === value);
const inputs = (tree) => tree.root.findAll((n) => n.type === TextInput && n.props.accessibilityLabel === '브레인덤프');
const byTestId = (root, id) => root.findAll((n) => typeof n.type === 'string' && n.props.testID === id);
// Pressable은 memo라 타입으로 못 찾는다 — 같은 role·onPress를 가진 조상-자손 중 가장 바깥만 고른다
function pressables(root, match) {
  const hit = (n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n);
  return root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
}
// PixelButton이 accessibilityLabel을 prop으로 받으면 컴포넌트와 그 안의 Pressable이 둘 다 맞으므로 가장 안쪽을 쓴다.
const button = (tree, label) => pressables(tree.root, (n) => n.props.accessibilityLabel === label).flatMap((n) => {
  const inner = n.findAll((m) => typeof m.type !== 'string' && 'onPress' in m.props && m.props.accessibilityRole === 'button' && m.props.accessibilityLabel === label);
  return inner.length ? inner.slice(-1) : [n];
})[0];
const logLines = (tree) => byTestId(tree.root, 'dump-log-line').map((n) => n.props.accessibilityLabel);

async function type(tree, value) {
  await act(async () => inputs(tree)[0].props.onChangeText(value));
  await flush();
}
async function press(tree, label) {
  const target = button(tree, label);
  expect(target).toBeDefined();
  expect(target.props.onPress).toBeDefined();
  await act(async () => target.props.onPress());
  await flush();
}
const disabled = (node) => node.props.accessibilityState?.disabled === true;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(mock.now) });
  setTheme();
  mockUser = { email: ACCOUNT, equipments: {} };
  mockUsage = { used: 0, limit: 100, remaining: 100, resetAt: '2026-12-11T00:00:00' };
  mockBackHandler = null;
  mockAnim.repeats = 0;
  mockRouterBack.mockReset();
  mockAnnounce.mockReset();
  mockInvalidateAfterAi.mockReset();
  trees = [];
  routes = { create: [], extract: [], get: [] };
  api.post.mockReset();
  api.get.mockReset();
  api.post.mockImplementation((url, body, config) => {
    if (url === '/brain-dump/v2') return next('create', { body, config });
    if (url.endsWith('/extract')) return next('extract', { url, config });
    return Promise.reject(new Error(`예상 밖 요청 ${url}`));
  });
  api.get.mockImplementation((url) => next('get', url));
  await AsyncStorage.clear();
  jest.spyOn(PixelRatio, 'get').mockReturnValue(2.625);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    mockBackHandler = handler;
    return { remove: jest.fn() };
  });
});

afterEach(async () => {
  for (const tree of trees) act(() => tree.unmount());
  trees = [];
  await flush();
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('머리줄', () => {
  it('제목은_브레인덤프_붙여씀_배지_없음', async () => {
    const { tree } = await renderScreen();
    const header = byTestId(tree.root, 'dump-header')[0];
    expect(flat(header).height).toBe(SHELL.stackHeader);
    expect(texts(header)).toEqual(['←', '브레인덤프']);
    expect(texts(tree.root).some((value) => value.includes('브레인 덤프'))).toBe(false);

    const title = textNode(header, '브레인덤프');
    expect(flat(title)).toEqual(expect.objectContaining({
      fontFamily: mockTheme.fonts.displayBold, fontSize: 17, lineHeight: 24,
    }));
    const back = button(tree, '뒤로');
    expect(back.props.accessibilityRole).toBe('button');
    expect(flat(back)).toEqual(expect.objectContaining({ width: 48, height: 48 }));
  });

  it('하드웨어_뒤로와_←는_화면을_떠난다', async () => {
    const { tree } = await renderScreen();
    expect(mockBackHandler()).toBe(true);
    await press(tree, '뒤로');
    expect(mockRouterBack).toHaveBeenCalledTimes(2);
  });
});

describe('입력', () => {
  it("'쏟아내기' 글자·접근성 이름이 없고 이름은 브레인덤프다", async () => {
    const { tree } = await renderScreen();
    expect(texts(tree.root).some((value) => value.includes('쏟아내기'))).toBe(false);
    const names = tree.root.findAll((n) => typeof n.props.accessibilityLabel === 'string').map((n) => n.props.accessibilityLabel);
    expect(names.some((name) => name.includes('쏟아내기'))).toBe(false);
    expect(inputs(tree)).toHaveLength(1);
    expect(texts(tree.root)).not.toContain('브레인덤프\n브레인덤프');
    expect(texts(tree.root).filter((value) => value === '브레인덤프')).toHaveLength(1);
  });

  it('placeholder 예시 네 줄', async () => {
    const { tree } = await renderScreen();
    expect(inputs(tree)[0].props.placeholder).toBe([
      '떠오르는 대로 적어 보세요.',
      '',
      '예)',
      '내일 오전까지 기획서 초안 보내기',
      '금요일에 엄마 생신 선물 사기',
      '주말에 대청소',
      '여행 사진으로 블로그 연재를 해 보면 어떨까',
    ].join('\n'));
  });

  it('글자 수는 안내 줄 오른쪽 끝에 있다', async () => {
    const { tree } = await renderScreen();
    const count = textNode(tree.root, '0/1,500');
    const hint = textNode(tree.root, INPUT_HINT);
    expect(count.parent.parent).toBe(hint.parent.parent);
    expect(flat(hint.parent.parent).flexDirection).toBe('row');
    expect(flat(hint).flex).toBe(1);
    // 시안 dump-foot-h1 .fa1 gap 16(웹 .dump-hint와 같다)
    expect(flat(hint.parent.parent).gap).toBe(16);
  });

  it('정리하기는 size lg block이고 이름에 5점이 있다', async () => {
    const { tree } = await renderScreen();
    const go = tree.root.findByType(PixelButton);
    expect(go.props.size).toBe('lg');
    expect(go.props.block).toBe(true);
    expect(go.props.label).toBe('정리하기');
    const mark = go.findAll((n) => n.type === Text && textOf(n) === '5점')[0];
    expect(flat(mark).fontSize).toBe(12);
    // 번개 → 숫자 4(웹 정리하기·태스크로 전환과 같다)
    expect(flat(mark.parent).gap).toBe(4);
  });

  it('입력에_maxLength가_없고_1501자면_버튼_막힘과_한도문구', async () => {
    const { tree } = await renderScreen();
    const box = inputs(tree)[0];
    expect(box.props.maxLength).toBeUndefined();
    expect(box.props.multiline).toBe(true);
    expect(texts(tree.root)).toEqual(expect.arrayContaining([INPUT_HINT, '0/1,500', '5점']));
    expect(disabled(button(tree, '정리하기, AI 5점 사용'))).toBe(true);
    const glyphs = button(tree, '정리하기, AI 5점 사용').findAllByType(PixelGlyph);
    expect(glyphs.map((n) => [n.props.name, n.props.size])).toEqual([['energy-sm', 16]]);

    await type(tree, 'a'.repeat(DUMP_TEXT_LIMIT + 1));
    const go = button(tree, '정리하기, AI 5점 사용');
    expect(disabled(go)).toBe(true);
    expect(go.props.onPress).toBeUndefined();
    expect(texts(tree.root)).toEqual(expect.arrayContaining([OVER_NOTICE, '1,501/1,500']));
    expect(texts(tree.root)).not.toContain(INPUT_HINT);
    expect(flat(textNode(tree.root, '1,501/1,500')).color).toBe(mockTheme.colors.warnText);
    expect(flat(textNode(tree.root, OVER_NOTICE)).color).toBe(mockTheme.colors.warnText);
    expect(mockAnnounce).toHaveBeenCalledWith(OVER_NOTICE);

    // 앞뒤 공백은 세지 않는다(서버도 JS trim으로 자른 뒤 1,500을 잰다)
    await type(tree, `  ${'a'.repeat(DUMP_TEXT_LIMIT)}\n `);
    expect(disabled(button(tree, '정리하기, AI 5점 사용'))).toBe(false);
    expect(texts(tree.root)).toEqual(expect.arrayContaining([INPUT_HINT, '1,500/1,500']));
  });

  it('입력_칸은_비제어이고_쓴_글은_v1_초안에_남는다', async () => {
    await writeDraft(ACCOUNT, '지난번에 쓰던 글');
    const { tree, first } = await renderScreen();
    expect(first.inputs).toBe(0);
    const box = inputs(tree)[0];
    expect(box.props.value).toBeUndefined();
    expect(box.props.defaultValue).toBe('지난번에 쓰던 글');
    expect(texts(tree.root)).toContain('9/1,500');

    await type(tree, '새로 쓴 글');
    expect(inputs(tree)[0].props.defaultValue).toBe('지난번에 쓰던 글');
    expect((await readDraft(ACCOUNT)).rawText).toBe('새로 쓴 글');
  });

  it('로그아웃으로_화면이_내려간_뒤_캡처된_입력_callback은_초안을_되살리지_않는다', async () => {
    const { tree } = await renderScreen();
    const lateInput = inputs(tree)[0].props.onChangeText;
    await unmount(tree);

    await act(async () => lateInput('늦은 로그아웃 입력'));
    await flush();

    expect(await readDraft(ACCOUNT)).toBeNull();
  });

  it('점수가_모자라도_보내는_중_표식과_같은_글이면_막지_않는다', async () => {
    mockUsage = { used: 100, limit: 100, remaining: 0, resetAt: '2026-12-11T00:00:00' };
    await writeDraft(ACCOUNT, TEXT);
    await writePendingDump(ACCOUNT, { requestId: 'r-kept', textHash: textHash(TEXT) });
    const { tree } = await renderScreen();
    expect(disabled(button(tree, '정리하기, AI 5점 사용'))).toBe(false);
    expect(texts(tree.root)).not.toContain(NO_USAGE_NOTICE);

    await type(tree, `${TEXT} 더`);
    expect(disabled(button(tree, '정리하기, AI 5점 사용'))).toBe(true);
    expect(texts(tree.root)).toContain(NO_USAGE_NOTICE);
  });

  it('한도_초과_429는_입력으로_돌아와_서버_문구를_진단_태그_없이_보인다', async () => {
    const message = '오늘 쓸 수 있는 AI 점수를 모두 썼어요.';
    respond('create', fail(429, { code: 'AI_USAGE_LIMIT_EXCEEDED', error: message }));
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    await press(tree, '정리하기, AI 5점 사용');

    expect(inputs(tree)).toHaveLength(1);
    expect(inputs(tree)[0].props.defaultValue).toBe(TEXT);
    expect(texts(tree.root)).toContain(message);
    expect(texts(tree.root).some((value) => value.includes('[HTTP-'))).toBe(false);
    expect(mockAnnounce).toHaveBeenCalledWith(message);
    expect(mockInvalidateAfterAi).toHaveBeenCalled();

    // 글을 고치면 서버 문구를 거둔다
    await type(tree, `${TEXT}.`);
    expect(texts(tree.root)).not.toContain(message);
  });
});

describe('정리하기', () => {
  it('정리하기는_requestId와_15초를_덮는_timeout', async () => {
    let atRequest = null;
    respond('create', async ({ body }) => {
      atRequest = { draft: (await readDraft(ACCOUNT))?.rawText, marker: await readPendingDump(ACCOUNT) };
      return new Promise(() => {});
    });
    const { tree } = await renderScreen();
    // 원문 초안(3,000자)에 못 담던 글도 보내기 전에 보낼 글로 남긴다 — 다시 열어 같은 글이면 같은 requestId다.
    const typed = `${' '.repeat(3000)}${TEXT}\n`;
    await type(tree, typed);
    expect(await readDraft(ACCOUNT)).toBeNull();
    await press(tree, '정리하기, AI 5점 사용');

    expect(createCalls()).toHaveLength(1);
    const [, body, config] = createCalls()[0];
    expect(body).toEqual({ rawText: TEXT, requestId: expect.stringMatching(UUID) });
    expect(config).toEqual({ timeout: DUMP_TIMEOUTS.create });
    expect(DUMP_TIMEOUTS.create).toBeGreaterThan(15_000);
    expect(atRequest.draft).toBe(TEXT);
    expect(atRequest.marker).toEqual(expect.objectContaining({ requestId: body.requestId, textHash: textHash(TEXT) }));
  });

  it('두_번_눌러도_요청은_한_번', async () => {
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    const go = button(tree, '정리하기, AI 5점 사용');
    await act(async () => {
      go.props.onPress();
      go.props.onPress();
    });
    await flush();
    expect(createCalls()).toHaveLength(1);
  });

  it('처리_중_행성_막대_로그', async () => {
    const created = [];
    respond('create', () => new Promise((resolve) => created.push(resolve)));
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    await press(tree, '정리하기, AI 5점 사용');

    expect(inputs(tree)).toHaveLength(0);
    expect(tree.root.findByType(FloatingPlanet).props).toEqual(expect.objectContaining({ state: 'run', reduceMotion: false }));
    expect(tree.root.findByType(SegmentBar).props).toEqual(expect.objectContaining({ filled: 0, blinkHead: true }));
    expect(texts(tree.root)).toContain('정리하는 중');
    expect(logLines(tree)).toEqual(['문장을 나누는 중…']);
    expect(mockAnnounce).toHaveBeenCalledWith('정리하는 중');

    await act(async () => created[0](ok(classified(), 201)));
    await flush();
    expect(extractCalls()).toHaveLength(1);
    expect(tree.root.findByType(SegmentBar).props.filled).toBe(8);
    expect(logLines(tree)).toEqual([
      `문장 ${mock.segments.length}개로 나눴어요`,
      expect.stringMatching(/^할 일 \d+ · 아이디어 \d+ · 둘 다 \d+$/),
      '할 일과 아이디어를 뽑는 중…',
    ]);
    // 201은 차감했다 — 사용량을 다시 읽는다
    expect(mockInvalidateAfterAi).toHaveBeenCalledTimes(1);
    // 정리를 시작한 글은 덤프에 있다 — v1 원문 초안을 비운다
    expect(await readDraft(ACCOUNT)).toBeNull();
    expect((await readResultDraft(ACCOUNT)).dumpId).toBe('d1');
  });

  it('움직임_줄이기면_행성_정적', async () => {
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    await press(tree, '정리하기, AI 5점 사용');

    expect(tree.root.findByType(FloatingPlanet).props).toEqual(expect.objectContaining({ state: 'run', reduceMotion: true }));
    expect(tree.root.findByType(SegmentBar).props.blinkHead).toBe(false);
    expect(mockAnim.repeats).toBe(0);
  });

  it('처리_중_화면을_떠나도_다시_열어_같은_글을_보내면_같은_requestId', async () => {
    const first = await renderScreen();
    await type(first.tree, TEXT);
    await press(first.tree, '정리하기, AI 5점 사용');
    const [, { requestId }] = createCalls()[0];
    expect(mockBackHandler()).toBe(true);
    await unmount(first.tree);

    const again = await renderScreen();
    expect(inputs(again.tree)[0].props.defaultValue).toBe(TEXT);
    await press(again.tree, '정리하기, AI 5점 사용');
    expect(createCalls()).toHaveLength(2);
    expect(createCalls()[1][1].requestId).toBe(requestId);
  });
});

describe('오류·환불', () => {
  async function failFirstExtract() {
    respond('create', ok(classified(), 201));
    respond('extract', fail(502, {
      code: 'AI_EXTRACT_FAILED', error: '항목을 뽑다가 멈췄어요.', attemptsLeft: 1, refunded: false,
    }));
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    await press(tree, '정리하기, AI 5점 사용');
    return tree;
  }

  it('뽑기_실패_다시시도_1번_남음', async () => {
    const tree = await failFirstExtract();
    expect(texts(tree.root)).toEqual(expect.arrayContaining(['정리하다 멈췄어요', '다시 시도해도 점수는 그대로예요.']));
    expect(logLines(tree)[logLines(tree).length - 1]).toBe('항목을 뽑다가 멈췄어요');
    expect(tree.root.findByType(FloatingPlanet).props.state).toBe('rest');
    expect(tree.root.findByType(SegmentBar).props.warn).toEqual([9, 20]);
    // 라벨과 안내를 한 번에 알린다 — 둘을 따로 알리면 TalkBack이 앞 말을 끊는다
    expect(mockAnnounce).toHaveBeenCalledWith('정리하다 멈췄어요. 다시 시도해도 점수는 그대로예요.');
    expect(mockAnnounce).not.toHaveBeenCalledWith('정리하다 멈췄어요');

    respond('extract', ok(extracted));
    await press(tree, '다시 시도 (1번 남음)');
    expect(extractCalls()).toHaveLength(2);
    expect(createCalls()).toHaveLength(1);
  });

  it('두번째_실패_처음부터_다시_5점은_새_requestId', async () => {
    const tree = await failFirstExtract();
    const before = mockInvalidateAfterAi.mock.calls.length;
    respond('extract', fail(410, {
      code: 'EXTRACT_EXHAUSTED', error: '정리하지 못했어요. 점수는 돌려드렸어요.', refunded: true,
    }));
    await press(tree, '다시 시도 (1번 남음)');

    expect(texts(tree.root)).toEqual(expect.arrayContaining([STOPPED_MESSAGE.refunded, '적은 글', TEXT]));
    expect(tree.root.findByType(SegmentBar).props.warn).toEqual([1, 20]);
    expect(mockAnnounce).toHaveBeenCalledWith(`정리하다 멈췄어요. ${STOPPED_MESSAGE.refunded}`);
    // 환불 응답 뒤 사용량을 다시 읽는다
    expect(mockInvalidateAfterAi.mock.calls.length).toBeGreaterThan(before);
    // 적은 글이 길 수 있어 환불 블록은 스크롤 안에 있다
    const body = tree.root.findAllByType(ScrollView).find((s) => s.props.testID === 'dump-body');
    expect(body.findAllByType(DumpProcess)).toHaveLength(1);

    respond('create', () => new Promise(() => {}));
    await press(tree, '처음부터 다시 (5점)');
    expect(createCalls()).toHaveLength(2);
    const [first, second] = createCalls().map(([, body]) => body);
    expect(second.rawText).toBe(TEXT);
    expect(second.requestId).toEqual(expect.stringMatching(UUID));
    expect(second.requestId).not.toBe(first.requestId);
  });

  it('환불_뒤_점수가_모자라면_처음부터_다시는_막힌다', async () => {
    const tree = await failFirstExtract();
    respond('extract', fail(410, { code: 'EXTRACT_EXHAUSTED', error: '정리하지 못했어요. 점수는 돌려드렸어요.', refunded: true }));
    await press(tree, '다시 시도 (1번 남음)');
    mockUsage = { used: 100, limit: 100, remaining: 0, resetAt: '2026-12-11T00:00:00' };
    await act(async () => tree.update(<BrainDumpScreen />));
    await flush();
    expect(disabled(button(tree, '처음부터 다시 (5점)'))).toBe(true);
    expect(texts(tree.root)).toContain(NO_USAGE_NOTICE);
  });
});

describe('복원', () => {
  beforeEach(async () => {
    await writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 });
  });

  it('복원_EXTRACTING이면_뽑기로_이어진다', async () => {
    const got = [];
    respond('get', () => new Promise((resolve) => got.push(resolve)));
    const { tree, first } = await renderScreen();
    // 입력 칸을 먼저 그렸다가 바꾸지 않는다
    expect(first.inputs).toBe(0);
    expect(first.texts).toContain('불러오는 중이에요.');
    expect(inputs(tree)).toHaveLength(0);
    expect(texts(tree.root)).toContain('불러오는 중이에요.');

    await act(async () => got[0](ok(classified({ stage: 'EXTRACTING', extractAttempts: 1 }))));
    await flush();
    expect(api.get).toHaveBeenCalledWith('/brain-dump/d1', { timeout: DUMP_TIMEOUTS.create });
    expect(extractCalls()).toHaveLength(1);
    expect(createCalls()).toHaveLength(0);
    expect(logLines(tree)[logLines(tree).length - 1]).toBe('할 일과 아이디어를 뽑는 중…');
    expect(texts(tree.root)).not.toContain('불러오는 중이에요.');
  });

  it('복원_CONFIRMED면_입력', async () => {
    await writeDraft(ACCOUNT, '남아 있던 글');
    respond('get', ok({ ...classified({ stage: 'CONFIRMED' }), items: mock.items }));
    const { tree, first } = await renderScreen();
    expect(first.inputs).toBe(0);
    expect(inputs(tree)).toHaveLength(1);
    expect(inputs(tree)[0].props.defaultValue).toBe('남아 있던 글');
    expect(byTestId(tree.root, 'dump-process')).toHaveLength(0);
    expect(await readResultDraft(ACCOUNT)).toBeNull();
  });

  it('복원한_첫_뽑기_실패는_다시시도_1번_남음이고_스스로_다시_뽑지_않는다', async () => {
    respond('get', ok(classified({ stage: 'EXTRACT_FAILED', extractAttempts: 1 })));
    const { tree } = await renderScreen();
    expect(button(tree, '다시 시도 (1번 남음)')).toBeDefined();
    expect(texts(tree.root)).toContain('다시 시도해도 점수는 그대로예요.');
    expect(mockAnnounce).toHaveBeenCalledWith('정리하다 멈췄어요. 다시 시도해도 점수는 그대로예요.');
    await act(async () => jest.advanceTimersByTime(60_000));
    await flush();
    expect(extractCalls()).toHaveLength(0);
  });

  it('복원한_24시간_지난_덤프는_만료와_적은_글', async () => {
    respond('get', ok(classified({ createdAt: '2026-12-09T08:00:00' })));
    const { tree } = await renderScreen();
    expect(texts(tree.root)).toEqual(expect.arrayContaining([STOPPED_MESSAGE.expired, '적은 글', TEXT]));
    expect(mockAnnounce).toHaveBeenCalledWith(`정리하다 멈췄어요. ${STOPPED_MESSAGE.expired}`);
    expect(extractCalls()).toHaveLength(0);
  });
});

describe('첫 화면', () => {
  it('360x780에서_로그가_첫화면_안', async () => {
    // 상태바 + 머리줄 + 본문 위 여백 + 처리 블록(행성 → 라벨 → 막대 → 로그)이 제스처 막대 위에서 끝난다
    const fold = SHELL.screenH - SHELL.gestureBar;
    for (const r of [1, 1.25, 1.5, 2, 2.625, 3, 3.5]) {
      const logBottom = SHELL.statusBar + SHELL.stackHeader + DUMP_SCREEN.bodyTop
        + PROCESS.top + planetStage(r).height + PLANET_STAGE.overlap
        + PROCESS.gap + PROCESS.labelLine
        + PROCESS.gap + PROCESS.cell
        + PROCESS.gap + PROCESS.logMinHeight;
      expect(logBottom).toBeLessThanOrEqual(fold);
    }

    // 위 계산이 그린 화면과 같은 값을 쓰는지 — 머리줄 높이, 본문 위 여백, 본문 첫 요소가 처리 블록
    const { tree } = await renderScreen();
    await type(tree, TEXT);
    await press(tree, '정리하기, AI 5점 사용');
    expect(flat(byTestId(tree.root, 'dump-header')[0]).height).toBe(SHELL.stackHeader);
    const body = tree.root.findAllByType(ScrollView).find((s) => s.props.testID === 'dump-body');
    expect(StyleSheet.flatten(body.props.contentContainerStyle).paddingTop).toBe(DUMP_SCREEN.bodyTop);
    expect(body.findAllByType(DumpProcess)).toHaveLength(1);
    const block = byTestId(body, 'dump-process')[0];
    expect(flat(block).marginTop).toBe(PROCESS.top);
  });
});

describe('이름', () => {
  it('app·src 문자열에 쏟아내기가 없다(서버 문구를 따른 나눠서 쏟아내 주세요는 제외)', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..');
    const hits = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (!/\.test\.[^/\\]+$/.test(entry.name)) {
          fs.readFileSync(full, 'utf8').split(/\r?\n/).forEach((line, i) => {
            if (line.includes('쏟아내기')) hits.push(`${path.relative(root, full)}:${i + 1}`);
          });
        }
      }
    };
    walk(path.join(root, 'app'));
    walk(path.join(root, 'src'));
    expect(hits).toEqual([]);
  });
});
