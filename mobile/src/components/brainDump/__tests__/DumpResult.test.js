/* global __dirname */
const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const {
  AccessibilityInfo, Alert, BackHandler, Keyboard, PixelRatio, ScrollView, StyleSheet, Text, TextInput, View,
} = require('react-native');
const { readFileSync } = require('fs');

let mockTheme;
let mockUser;
const mockRouterBack = jest.fn();
const mockNavigate = jest.fn();
const mockDismissTo = jest.fn();
const mockAnnounce = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockDismiss = jest.fn();
const mockConfirm = jest.fn();

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../../components/common/ConfirmDialogProvider', () => ({
  useConfirm: () => (...args) => mockConfirm(...args),
}));
jest.mock('../../../api/client', () => ({ api: { post: jest.fn(), get: jest.fn() } }));
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ me: mockUser }) }));
jest.mock('../../../query/hooks', () => ({
  useAiUsage: () => ({ data: { used: 0, limit: 100, remaining: 100, resetAt: '2026-12-11T00:00:00' } }),
  invalidateAfterAi: () => {},
}));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: (...args) => mockInvalidateQueries(...args) }),
}));
jest.mock('../../../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: {
    back: (...args) => mockRouterBack(...args),
    navigate: (...args) => mockNavigate(...args),
    dismissTo: (...args) => mockDismissTo(...args),
  },
}));
let mockInsets;
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 780, scale: 1, fontScale: 1 }),
}));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('../../shop/PixelSprite', () => ({ PixelSprite: 'PixelSprite' }));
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
    withRepeat: (animation, reps) => ({ animation, reps }),
    cancelAnimation: () => {},
  };
});
// gorhom BottomSheetModal처럼 열린 동안만 내용을 마운트한다(닫으면 언마운트).
jest.mock('@gorhom/bottom-sheet', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const Modal = ReactActual.forwardRef(function Modal({ children, onChange, ...props }, ref) {
    const [open, setOpen] = ReactActual.useState(false);
    const wasOpen = ReactActual.useRef(false);
    ReactActual.useImperativeHandle(ref, () => ({
      present: () => setOpen(true),
      dismiss: () => { setOpen(false); mockDismiss(); },
    }));
    ReactActual.useEffect(() => {
      if (open === wasOpen.current) return;
      wasOpen.current = open;
      onChange?.(open ? 0 : -1);
    }, [open, onChange]);
    return <View testID="bottom-sheet-modal" {...props}>{open ? children : null}</View>;
  });
  function Scroll({ children, contentContainerStyle, ...props }) {
    return <View testID="bottom-sheet-scroll-content" style={contentContainerStyle} {...props}>{children}</View>;
  }
  return { BottomSheetModal: Modal, BottomSheetScrollView: Scroll };
});

const asyncStorageModule = require('@react-native-async-storage/async-storage');
const AsyncStorage = asyncStorageModule.default ?? asyncStorageModule;
const { api } = require('../../../api/client');
const { writeResultDraft, readResultDraft } = require('../../../brainDump/resultDraft');
const { todayDeadline } = require('../../../brainDump/items');
const { MOVED_NOTICE } = require('../../../brainDump/flow');
const { keys } = require('../../../query/keys');
const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { mixHex } = require('../../../theme/mix');
const { CAT_DUOTONE } = require('../../../assets/pixel/icons.generated');
const { TASK_CATEGORIES } = require('../../../tasks/constants');
const { MIN_TOUCH } = require('../../common/hit');
const { touchExtent } = require('../../../test/touch');
const { PANEL, sourceLineY } = require('../DumpOriginalPanel');
const { ITEM_ROW, STEM_X } = require('../DumpItemRow');
const { default: PixelButton } = require('../../common/PixelButton');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { crispDp } = require('../../common/PixelGlyph');
const BrainDumpScreen = require('../../../../app/brain-dump').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const CASES_PATH = `${__dirname}/../../../../../backend/src/test/resources/dump-v2/dump-item-cases.json`;
const { mock } = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
const ACCOUNT = 'me@example.com';
const TEXT = mock.text;
const sentence = (n) => {
  const segment = mock.segments.find((s) => s.n === n);
  return TEXT.slice(segment.start, segment.end);
};
const itemOf = (key) => mock.items.find((item) => item.key === key);
const titleOf = (key) => (itemOf(key).task ?? itemOf(key).idea).title;

const view = (over = {}) => ({
  dumpId: 'd1',
  stage: 'EXTRACTED',
  text: TEXT,
  segments: mock.segments,
  extractAttempts: 1,
  createdAt: mock.now,
  items: mock.items,
  truncated: false,
  ...over,
});
const ok = (data, status = 200) => ({ status, data });
const httpError = (status, data) => ({ isAxiosError: true, response: { status, data } });
const fail = (status, data) => () => Promise.reject(httpError(status, data));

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
const confirmCalls = () => api.post.mock.calls.filter(([url]) => url.endsWith('/confirm-v2'));

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}

const flush = () => act(async () => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
});

let trees;
async function renderResult(over = {}) {
  await writeResultDraft(ACCOUNT, { dumpId: 'd1', edits: {}, added: [], nextClientKey: 1 });
  respond('get', ok(view(over)));
  let tree;
  act(() => {
    tree = create(<BrainDumpScreen />);
  });
  trees.push(tree);
  await flush();
  return tree;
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
const byTestId = (root, id) => root.findAll((n) => typeof n.type === 'string' && n.props.testID === id);
const one = (root, id) => {
  const found = byTestId(root, id);
  expect(found).toHaveLength(1);
  return found[0];
};
const has = (root, id) => byTestId(root, id).length > 0;
// Pressable은 memo라 타입으로 못 찾는다 — 같은 onPress를 가진 조상-자손 중 가장 바깥만 고른다
function pressables(root, match) {
  const hit = (n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n);
  return root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
}
const button = (root, label) => pressables(root, (n) => Boolean(n.props.accessibilityRole) && n.props.accessibilityLabel === label)[0];
const rowBody = (root, key) => pressables(
  one(root, `dump-item-${key}`),
  (n) => n.props.accessibilityHint === '편집',
)[0];
const groupBody = (root, key) => pressables(
  one(root, `dump-group-${key}`),
  (n) => n.props.accessibilityHint === '편집',
)[0];
const input = (root, label) => root.findAll((n) => n.type === TextInput && n.props.accessibilityLabel === label)[0];
const checkbox = (root, title) => pressables(root, (n) => n.props.accessibilityRole === 'checkbox'
  && n.props.accessibilityLabel === `${title} 고르기`)[0];
const disabled = (node) => node.props.accessibilityState?.disabled === true;

async function press(node) {
  expect(node).toBeDefined();
  expect(node.props.onPress).toBeDefined();
  await act(async () => node.props.onPress());
  await flush();
}
async function expand(tree, key) {
  await press(rowBody(tree.root, key));
}
const panelHeadTexts = (tree) => texts(one(tree.root, 'dump-panel-head'));
const panelHead = (tree) => pressables(tree.root, (n) => n.props.testID === 'dump-panel-head')[0];
const makeBarTexts = (tree) => texts(one(tree.root, 'dump-make-bar'));
const originalText = (tree) => one(tree.root, 'dump-original-text');
const nested = (tree, id) => originalText(tree).findAll((n) => n.type === Text && n.props.testID === id);
const sheetRows = (tree) => tree.root.findAll((n) => typeof n.type !== 'string' && n.props.accessibilityRole === 'radio'
  && 'onPress' in n.props && n.parent && !('onPress' in n.parent.props)
  && n.findAll((c) => c.props.testID === 'bottom-sheet-modal').length === 0)
  .filter((n) => {
    let p = n.parent;
    while (p) {
      if (p.props.testID === 'bottom-sheet-scroll-content') return true;
      p = p.parent;
    }
    return false;
  });

// 키보드 이벤트는 구독한 처리기를 모아 두었다가 테스트가 직접 낸다(KeyboardAvoidingView도 같은 길로 구독한다).
let keyboardHandlers;
const KEYBOARD_EVENT = {
  duration: 0,
  easing: 'keyboard',
  endCoordinates: { height: 300, screenX: 0, screenY: 480, width: 360 },
};
async function keyboard(name) {
  await act(async () => {
    for (const handler of [...(keyboardHandlers[name] ?? [])]) handler(KEYBOARD_EVENT);
  });
  await flush();
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(mock.now) });
  setTheme();
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  keyboardHandlers = {};
  mockUser = { email: ACCOUNT, equipments: {} };
  mockRouterBack.mockReset();
  mockNavigate.mockReset();
  mockDismissTo.mockReset();
  mockAnnounce.mockReset();
  mockInvalidateQueries.mockReset();
  mockDismiss.mockReset();
  trees = [];
  routes = { get: [], confirm: [] };
  api.post.mockReset();
  api.get.mockReset();
  api.post.mockImplementation((url, body, config) => {
    if (url.endsWith('/confirm-v2')) return next('confirm', { body, config });
    return Promise.reject(new Error(`예상 밖 요청 ${url}`));
  });
  api.get.mockImplementation((url) => next('get', url));
  ScrollView.prototype.scrollTo.mockClear();
  TextInput.prototype.focus.mockClear();
  await AsyncStorage.clear();
  jest.spyOn(PixelRatio, 'get').mockReturnValue(2.625);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, handler) => {
    (keyboardHandlers[name] ??= []).push(handler);
    return {
      remove: () => {
        keyboardHandlers[name] = keyboardHandlers[name].filter((h) => h !== handler);
      },
    };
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

describe('원문 판', () => {
  it('원문판은_접힘이_기본이고_문장14_잡담2', async () => {
    const tree = await renderResult();
    expect(panelHeadTexts(tree)).toEqual(['적은 글', '문장 14 · 잡담 2', '펼치기']);
    expect(has(tree.root, 'dump-panel-body')).toBe(false);

    // 목록 위에 붙는 띠(시안 B3 .phone .op): ScrollView 첫 자식이 sticky다
    const scroll = tree.root.findAll((n) => n.type === ScrollView && n.props.testID === 'dump-body')[0];
    expect(scroll.props.stickyHeaderIndices).toEqual([0]);
    const panel = one(tree.root, 'dump-panel');
    expect(flat(panel)).toEqual(expect.objectContaining({
      paddingTop: 2, paddingBottom: 8, backgroundColor: mockTheme.colors.bg,
    }));
    const head = one(tree.root, 'dump-panel-head');
    expect(flat(head)).toEqual(expect.objectContaining({ height: PANEL.head, backgroundColor: mockTheme.colors.chip }));
    expect(flat(textNode(head, '문장 14 · 잡담 2'))).toEqual(expect.objectContaining({
      fontFamily: mockTheme.fonts.chrome, fontSize: 12, color: mockTheme.colors.accentText,
    }));
    expect(flat(textNode(head, '적은 글'))).toEqual(expect.objectContaining({ fontFamily: mockTheme.fonts.displayBold, fontSize: 14 }));
  });

  it('항목을_누르면_판이_펼쳐지고_강조_2문장', async () => {
    const tree = await renderResult();
    await expand(tree, 'i1');

    expect(panelHeadTexts(tree)).toEqual(['적은 글', '강조 2문장', '접기']);
    expect(flat(one(tree.root, 'dump-panel-body'))).toEqual(expect.objectContaining({
      height: PANEL.body, marginTop: PANEL.bodyTop, backgroundColor: mockTheme.colors.card,
    }));
    // 회의 안건은 근거가 1번·14번 두 문장 — 떨어진 두 곳이 함께 칠해진다
    const marks = nested(tree, 'dump-hl');
    expect(marks.map(textOf)).toEqual([sentence(1), sentence(14)]);
    const c = CAT_DUOTONE.work.line;
    expect(flat(marks[0])).toEqual(expect.objectContaining({
      backgroundColor: mixHex(c, mockTheme.colors.card, 0.26),
      textDecorationLine: 'underline',
    }));
    expect(flat(originalText(tree))).toEqual(expect.objectContaining({ fontSize: 14, lineHeight: 24.5 }));

    // 판 머리를 누르면 접히고 개수는 펼친 항목 기준 그대로다
    await press(panelHead(tree));
    expect(panelHeadTexts(tree)).toEqual(['적은 글', '강조 2문장', '펼치기']);
    expect(has(tree.root, 'dump-panel-body')).toBe(false);
  });

  it('다크_강조는_카테고리_연한_색', async () => {
    setTheme('dark');
    const tree = await renderResult();
    await expand(tree, 'i10');
    const [mark] = nested(tree, 'dump-hl');
    expect(textOf(mark)).toBe(sentence(13));
    expect(flat(mark).backgroundColor).toBe(mixHex(CAT_DUOTONE.hobby.fill, mockTheme.colors.card, 0.24));
  });

  it('펼친_판은_첫_근거_줄로_판_안에서_스크롤한다', async () => {
    const tree = await renderResult();
    await expand(tree, 'i10');
    // onTextLayout 줄: 보이는 글(＋항목으로 포함)을 줄바꿈으로 나눈 것
    const shown = textOf(originalText(tree));
    let y = 0;
    const lines = shown.split(/(?<=\n)/).map((line) => {
      const out = { text: line, y, height: 24.5, width: 300, x: 0, ascender: 0, descender: 0, capHeight: 0, xHeight: 0 };
      y += 24.5;
      return out;
    });
    await act(async () => originalText(tree).props.onTextLayout({ nativeEvent: { lines } }));
    await flush();
    const offset = shown.indexOf(sentence(13));
    const lineY = sourceLineY(lines, offset);
    expect(lineY).toBe(lines.find((line) => line.text.includes(sentence(13))).y);
    const inner = tree.root.findAll((n) => n.type === ScrollView && n.props.testID === 'dump-panel-scroll')[0];
    expect(inner.props.nestedScrollEnabled).toBe(true);
    const call = ScrollView.prototype.scrollTo.mock.calls.findIndex((args, i) => (
      ScrollView.prototype.scrollTo.mock.contexts[i] === inner.instance));
    expect(call).toBeGreaterThanOrEqual(0);
    expect(ScrollView.prototype.scrollTo.mock.calls[call][0]).toEqual({
      y: PANEL.textPadTop + lineY - PANEL.scrollGap, animated: true,
    });
  });

  it('머리글_줄은_흐리지_않고_항목으로가_없다', async () => {
    const tree = await renderResult();
    await press(panelHead(tree));
    expect(has(tree.root, 'dump-panel-body')).toBe(true);

    const dim = nested(tree, 'dump-nz').map(textOf);
    expect(dim).toEqual([sentence(2), sentence(12)]);
    expect(dim).not.toContain(sentence(9));
    const rescues = originalText(tree).findAll((n) => n.type === Text && n.props.accessibilityRole === 'button');
    expect(rescues.map((n) => n.props.accessibilityLabel)).toEqual([
      `'${sentence(2)}' 항목으로`,
      `'${Array.from(sentence(12)).slice(0, 20).join('')}' 항목으로`,
    ]);
    expect(textOf(rescues[0])).toContain('＋항목으로');
    expect(flat(rescues[0])).toEqual(expect.objectContaining({
      backgroundColor: mockTheme.colors.accentSoft,
      color: mockTheme.colors.onAccentSoft,
      fontFamily: mockTheme.fonts.displayBold,
      fontSize: 12,
    }));
    // 머리글 줄 '오늘 할 일:'은 보통 글자로 둔다
    expect(textOf(originalText(tree))).toContain(sentence(9));
  });

  it('항목으로는_c1을_만들고_펼친다', async () => {
    const tree = await renderResult();
    await press(panelHead(tree));
    const rescue = (n) => originalText(tree).findAll((node) => node.type === Text
      && node.props.accessibilityLabel === `'${Array.from(sentence(n)).slice(0, 20).join('')}' 항목으로`)[0];

    await press(rescue(2));
    expect(has(tree.root, 'dump-item-c1')).toBe(true);
    expect(input(one(tree.root, 'dump-item-c1'), '아이디어 제목').props.value).toBe(sentence(2));
    expect(panelHeadTexts(tree)).toEqual(['적은 글', '강조 1문장', '접기']);
    // 문장 순서 자리(i1 뒤)에 들어간다
    const order = tree.root.findAll((n) => typeof n.type === 'string' && /^dump-item-/.test(n.props.testID ?? ''))
      .map((n) => n.props.testID);
    expect(order.slice(0, 3)).toEqual(['dump-item-i1', 'dump-item-c1', 'dump-item-i2']);
    expect(nested(tree, 'dump-nz').map(textOf)).toEqual([sentence(12)]);

    // TalkBack은 판 글의 동작 메뉴로 같은 일을 한다(안드로이드 중첩 Text 단추는 link 역할만 따로 잡힌다)
    const label12 = `'${Array.from(sentence(12)).slice(0, 20).join('')}' 항목으로`;
    expect(originalText(tree).props.accessibilityActions).toEqual([{ name: 'rescue-12', label: label12 }]);

    // 두 번째 구제는 c1을 다시 쓰지 않는다
    await act(async () => originalText(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'rescue-12' } }));
    await flush();
    expect(has(tree.root, 'dump-item-c2')).toBe(true);
    expect(has(tree.root, 'dump-item-c1')).toBe(true);
    expect(makeBarTexts(tree)).toContain('만들기 (12)');
    // 구제 항목은 결과 임시 저장에 남는다
    await act(async () => { jest.advanceTimersByTime(500); });
    await flush();
    const draft = await readResultDraft(ACCOUNT);
    expect(draft.added.map((item) => item.key)).toEqual(['c1', 'c2']);
    expect(draft.nextClientKey).toBe(3);
  });
});

describe('목록', () => {
  it('접힌_행은_종류_꼬리표와_요약', async () => {
    const tree = await renderResult();
    expect(textOf(one(tree.root, 'dump-list-head'))).toBe('항목 10개 — 만들 것만 골라요');
    const i1 = one(tree.root, 'dump-item-i1');
    expect(texts(i1)).toEqual(expect.arrayContaining([titleOf('i1'), '내일 10:00 · 30분 · 업무', '할 일']));
    const due = textNode(i1, '내일 10:00');
    expect(flat(due)).toEqual(expect.objectContaining({ fontFamily: mockTheme.fonts.chrome, color: mockTheme.colors.warnText }));
    expect(flat(one(i1, 'dump-kind-tag'))).toEqual(expect.objectContaining({ backgroundColor: mockTheme.colors.chip }));
    expect(flat(i1)).toEqual(expect.objectContaining({ paddingVertical: ITEM_ROW.padY, paddingHorizontal: ITEM_ROW.padX }));
    // 둘 다(접힘)는 할 일·아이디어 두 줄
    const i7 = one(tree.root, 'dump-item-i7');
    expect(texts(i7)).toEqual(expect.arrayContaining([
      '할 일', itemOf('i7').task.title, '아이디어', itemOf('i7').idea.title, '둘 다',
    ]));
    // 접힌 행에는 종류 토글이 없다
    expect(tree.root.findAll((n) => n.props.accessibilityRole === 'radiogroup'
      && /종류$/.test(n.props.accessibilityLabel ?? ''))).toHaveLength(0);
  });

  it('묶음은_아이디어_3개_머리줄과_연결선', async () => {
    const tree = await renderResult();
    const group = one(tree.root, 'dump-group-i3');
    expect(texts(group)).toEqual(expect.arrayContaining([titleOf('i3'), '아이디어 · 3개']));
    expect(flat(group)).toEqual(expect.objectContaining({ paddingVertical: ITEM_ROW.groupPadY }));
    expect(ITEM_ROW.groupPadY).toBe(8);
    expect(STEM_X).toBe(13);
    expect(flat(one(group, 'dump-tree-stem'))).toEqual(expect.objectContaining({ position: 'absolute', left: STEM_X, top: 32, bottom: 0 }));

    const kids = ['i4', 'i5', 'i6'];
    for (const [index, key] of kids.entries()) {
      const child = one(tree.root, `dump-child-${key}`);
      expect(flat(child).marginLeft).toBe(ITEM_ROW.childIndent);
      const stem = one(child, 'dump-tree-v');
      const branch = one(child, 'dump-tree-h');
      expect(flat(stem).left).toBe(STEM_X - ITEM_ROW.childIndent);
      expect(flat(branch)).toEqual(expect.objectContaining({ left: STEM_X - ITEM_ROW.childIndent, top: 17 }));
      if (index === kids.length - 1) expect(flat(stem)).toEqual(expect.objectContaining({ top: 0, height: 19 }));
      else expect(flat(stem)).toEqual(expect.objectContaining({ top: 0, bottom: 0 }));
    }

    // 접기 단추는 자식을 숨기고 다시 보인다
    const fold = button(group, `${titleOf('i3')} 묶음`);
    expect(fold.props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    await press(fold);
    expect(has(tree.root, 'dump-child-i4')).toBe(false);
    expect(has(one(tree.root, 'dump-group-i3'), 'dump-tree-stem')).toBe(false);
    await press(button(tree.root, `${titleOf('i3')} 묶음`));
    expect(has(tree.root, 'dump-child-i4')).toBe(true);
  });

  it('머리글_해제하면_연결선_없이_뿌리', async () => {
    const tree = await renderResult();
    await press(checkbox(tree.root, titleOf('i3')));
    expect(has(tree.root, 'dump-group-i3')).toBe(false);
    expect(has(tree.root, 'dump-tree-v')).toBe(false);
    for (const key of ['i4', 'i5', 'i6']) {
      expect(has(tree.root, `dump-child-${key}`)).toBe(false);
      expect(has(tree.root, `dump-item-${key}`)).toBe(true);
    }
    expect(makeBarTexts(tree)).toEqual(expect.arrayContaining(['할 일 5 · 아이디어 5', '만들기 (9)']));
  });

  it('둘다_펼침은_두_묶음과_각자_카테고리_선택칸', async () => {
    const tree = await renderResult();
    await expand(tree, 'i7');
    const row = one(tree.root, 'dump-item-i7');
    const { task, idea } = itemOf('i7');
    expect(input(row, '할 일 제목').props.value).toBe(task.title);
    expect(input(row, '아이디어 제목').props.value).toBe(idea.title);
    expect(texts(row)).toEqual(expect.arrayContaining(['할 일', '아이디어', '마감', '예상 시간', '설명', '내용', '머리글']));
    const toggle = row.findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole === 'radiogroup'
      && n.props.accessibilityLabel === `${task.title} 종류`);
    expect(toggle).toHaveLength(1);
    const selected = pressables(toggle[0], (n) => n.props.accessibilityState?.selected === true);
    expect(selected.map((n) => n.props.accessibilityLabel)).toEqual(['둘 다']);

    const taskCategory = button(row, '할 일 카테고리');
    const ideaCategory = button(row, '아이디어 카테고리');
    expect(taskCategory.props.accessibilityValue).toEqual({ text: '취미' });
    expect(ideaCategory.props.accessibilityValue).toEqual({ text: '취미' });
    expect(button(row, '카테고리')).toBeUndefined();
    // 펼친 항목은 카테고리 색 바탕 — 칸 이름은 fg(U37)
    expect(flat(row).backgroundColor).toBe(mixHex(CAT_DUOTONE.hobby.line, mockTheme.colors.bg, 0.13));
    expect(flat(textNode(row, '마감')).color).toBe(mockTheme.colors.fg);
    expect(flat(textNode(row, '머리글')).color).toBe(mockTheme.colors.fg);
  });

  it('카테고리_선택칸을_누르면_시트가_열린다', async () => {
    const tree = await renderResult();
    await expand(tree, 'i7');
    expect(sheetRows(tree)).toHaveLength(0);
    await press(button(one(tree.root, 'dump-item-i7'), '할 일 카테고리'));
    const rows = sheetRows(tree);
    expect(rows.map((n) => n.props.accessibilityLabel)).toEqual(TASK_CATEGORIES.map((c) => c.label));
    expect(rows.find((n) => n.props.accessibilityState.selected).props.accessibilityLabel).toBe('취미');

    await press(rows.find((n) => n.props.accessibilityLabel === '업무'));
    expect(mockDismiss).toHaveBeenCalled();
    const row = one(tree.root, 'dump-item-i7');
    expect(button(row, '할 일 카테고리').props.accessibilityValue).toEqual({ text: '업무' });
    expect(button(row, '아이디어 카테고리').props.accessibilityValue).toEqual({ text: '취미' });

    // 머리글 칸은 머리글 시트
    await press(button(row, '머리글'));
    const parents = sheetRows(tree).map((n) => n.props.accessibilityLabel);
    expect(parents[0]).toBe('없음');
    expect(parents).toContain(titleOf('i3'));
    expect(parents).not.toContain(itemOf('i7').idea.title);
  });

  it('종류_바꾸면_알림_줄', async () => {
    const tree = await renderResult();
    await expand(tree, 'i10');
    let row = one(tree.root, 'dump-item-i10');
    await press(button(row, '할 일'));
    row = one(tree.root, 'dump-item-i10');
    const notice = textNode(row, MOVED_NOTICE.toDescription);
    expect(notice).toBeDefined();
    expect(flat(notice).color).toBe(mockTheme.colors.fg);
    expect(mockAnnounce).toHaveBeenCalledWith(MOVED_NOTICE.toDescription);
    expect(input(row, '설명').props.value).toBe(itemOf('i10').idea.content);
    expect(texts(row)).toContain('기한 없는 일로 만들어요.');
    expect(makeBarTexts(tree)).toContain('할 일 6 · 아이디어 5');

    // 다음 편집 때 사라진다
    await act(async () => input(row, '설명').props.onChangeText('고친 설명'));
    await flush();
    expect(textNode(one(tree.root, 'dump-item-i10'), MOVED_NOTICE.toDescription)).toBeUndefined();
  });

  it('펼친_항목은_붙은_판_바로_아래로_스크롤한다', async () => {
    // 목록 안 y=500인 행을 펼치면 목록 스크롤을 500 − 틈만큼 내린다(판은 위에 붙어 있다)
    const measure = View.prototype.measureLayout;
    measure.mockReset();
    measure.mockImplementation((_relative, onSuccess) => onSuccess(0, 500));
    try {
      const tree = await renderResult();
      ScrollView.prototype.scrollTo.mockClear();
      await expand(tree, 'i9');
      const row = tree.root.findAll((n) => n.type === View && n.props.testID === 'dump-item-i9')[0];
      const list = tree.root.findAll((n) => n.type === View && n.props.testID === 'dump-list-box')[0];
      expect(measure.mock.contexts).toEqual([row.instance]);
      expect(measure.mock.calls[0][0]).toBe(list.instance);
      const outer = tree.root.findAll((n) => n.type === ScrollView && n.props.testID === 'dump-body')[0];
      const calls = ScrollView.prototype.scrollTo.mock.calls
        .filter((_args, i) => ScrollView.prototype.scrollTo.mock.contexts[i] === outer.instance);
      expect(calls).toEqual([[{ y: 496, animated: true }]]);
    } finally {
      measure.mockReset();
    }
  });

  it('키보드가_뜨면_원문_판을_접고_내리면_되돌린다', async () => {
    // 360×780에서 판(272)+만들기 줄+키보드면 목록이 한 칸도 안 남는다(시안도 편집은 판을 접은 상태로 본다)
    mockInsets = { top: 0, right: 0, bottom: 24, left: 0 };
    const tree = await renderResult();
    await expand(tree, 'i1');
    expect(has(tree.root, 'dump-panel-body')).toBe(true);
    expect(flat(one(tree.root, 'dump-make-bar')).paddingBottom).toBe(24);

    await keyboard('keyboardDidShow');
    expect(has(tree.root, 'dump-panel-body')).toBe(false);
    expect(panelHeadTexts(tree)).toEqual(['적은 글', '강조 2문장', '펼치기']);
    // 키보드가 제스처 영역을 덮는 동안은 아래 여백을 두지 않는다
    expect(flat(one(tree.root, 'dump-make-bar')).paddingBottom).toBe(0);

    // 떠 있는 동안 다른 항목을 펼쳐도 판은 접힌 채다. 높이만 바뀐 두 번째 show도 되돌릴 상태를 덮지 않는다.
    await expand(tree, 'i2');
    await keyboard('keyboardDidShow');
    expect(has(tree.root, 'dump-panel-body')).toBe(false);

    await keyboard('keyboardDidHide');
    expect(has(tree.root, 'dump-panel-body')).toBe(true);
    expect(panelHeadTexts(tree)).toEqual(['적은 글', '강조 1문장', '접기']);
    expect(flat(one(tree.root, 'dump-make-bar')).paddingBottom).toBe(24);

    // 키보드가 없으면 항목을 펼칠 때 판이 다시 펼쳐진다
    await press(panelHead(tree));
    await expand(tree, 'i8');
    expect(has(tree.root, 'dump-panel-body')).toBe(true);
  });

  it('판을_접어_둔_채_키보드를_올렸다_내리면_접힌_채다', async () => {
    const tree = await renderResult();
    await expand(tree, 'i1');
    await press(panelHead(tree));
    expect(has(tree.root, 'dump-panel-body')).toBe(false);
    await keyboard('keyboardDidShow');
    await keyboard('keyboardDidHide');
    expect(has(tree.root, 'dump-panel-body')).toBe(false);
  });

  it('잘림이면_한_줄_안내', async () => {
    const tree = await renderResult({ truncated: true });
    const note = textNode(tree.root, '할 일이 많아 20개까지만 정리했어요');
    expect(note).toBeDefined();
    expect(flat(note).color).toBe(mockTheme.colors.warnText);
  });

  it('지난_마감_비움_알림은_결과_단계에만', async () => {
    jest.setSystemTime(new Date('2026-12-10T22:00:00'));
    const tree = await renderResult();
    expect(texts(tree.root)).toContain('지난 마감 1개를 비웠어요.');
    expect(mockAnnounce).toHaveBeenCalledWith('정리했어요. 지난 마감 1개를 비웠어요.');
    respond('confirm', ok({ tasks: [{}, {}, {}, {}, {}], ideas: [{}, {}, {}, {}, {}, {}] }, 201));
    await press(button(tree.root, '만들기 (10)'));
    expect(texts(tree.root)).not.toContain('지난 마감 1개를 비웠어요.');
  });
});

describe('편집', () => {
  it('오늘까지는_흐름_시계의_오늘_23시59분', async () => {
    const tree = await renderResult();
    await expand(tree, 'i2');
    const row = one(tree.root, 'dump-item-i2');
    await press(button(row, '오늘까지'));
    expect(texts(one(tree.root, 'dump-item-i2'))).toContain('오늘 밤 11시 59분 마감으로 만들어요.');
    respond('confirm', () => new Promise(() => {}));
    await press(button(tree.root, '만들기 (10)'));
    const body = confirmCalls()[0][1];
    expect(body.items.find((item) => item.key === 'i2').task.deadline).toBe(todayDeadline(new Date(mock.now)));
  });

  it('예상_시간은_서버_한도_1–1440분_안의_값만_남긴다', async () => {
    const tree = await renderResult();
    await expand(tree, 'i1');
    const minutes = () => input(one(tree.root, 'dump-item-i1'), '예상 시간');
    await act(async () => minutes().props.onChangeText('0'));
    expect(minutes().props.value).toBe('');
    await act(async () => minutes().props.onChangeText('2000'));
    expect(minutes().props.value).toBe('1440');
    respond('confirm', () => new Promise(() => {}));
    await press(button(tree.root, '만들기 (10)'));
    expect(confirmCalls()[0][1].items.find((item) => item.key === 'i1').task.estimatedMinutes).toBe(1440);
  });

  it('확정_중에는_조작을_막는다', async () => {
    const tree = await renderResult();
    await expand(tree, 'i1');
    respond('confirm', () => new Promise(() => {}));
    await press(button(tree.root, '만들기 (10)'));
    const row = one(tree.root, 'dump-item-i1');
    expect(disabled(checkbox(tree.root, titleOf('i1')))).toBe(true);
    expect(disabled(button(row, '할 일'))).toBe(true);
    expect(input(row, '할 일 제목').props.editable).toBe(false);
    expect(disabled(button(row, '카테고리'))).toBe(true);
    // 마감 세 칸과 일시 선택도 막는다 — 확정 중 편집은 흐름이 버린다
    for (const label of ['오늘까지', '언젠가', '직접 입력', '날짜 선택, 현재 12/11 (금)', '시각 선택, 현재 10:00']) {
      expect(disabled(button(row, label))).toBe(true);
      expect(button(row, label).props.onPress).toBeUndefined();
    }
    expect(disabled(button(tree.root, '새로 쓰기'))).toBe(true);
    expect(disabled(button(tree.root, '만들기 (10)'))).toBe(true);
  });

  it('확정_검증_실패는_그_항목을_펼치고_칸에_표시한다', async () => {
    const tree = await renderResult();
    const message = '제목은 200자 이하로 입력해 주세요.';
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', error: message, itemKey: 'i2', field: 'task.title' }));
    await press(button(tree.root, '만들기 (10)'));
    const row = one(tree.root, 'dump-item-i2');
    const title = input(row, '할 일 제목');
    expect(title).toBeDefined();
    expect(texts(row)).toContain(message);
    expect(flat(textNode(row, message)).color).toBe(mockTheme.colors.dangerText);
    expect(TextInput.prototype.focus.mock.contexts).toContain(title.instance);
    // 입력 초점은 칸 이름만 읽힌다 — 편집 칸이 문구를 한 번 알리고, 화면은 따로 알리지 않는다
    const announcedMessage = () => mockAnnounce.mock.calls.filter(([spoken]) => spoken === message).length;
    expect(announcedMessage()).toBe(1);
    expect(texts(one(tree.root, 'dump-make-bar'))).not.toContain(message);

    // 오류가 새로 올 때만 초점을 옮긴다 — 판 머리·다른 행 체크로 다시 그려도 키보드·TalkBack 초점이 돌아오지 않는다
    const focusCount = () => TextInput.prototype.focus.mock.contexts.filter((c) => c === title.instance).length;
    expect(focusCount()).toBe(1);
    await press(panelHead(tree));
    await press(checkbox(tree.root, titleOf('i1')));
    await press(panelHead(tree));
    expect(focusCount()).toBe(1);
    expect(announcedMessage()).toBe(1);
    expect(texts(one(tree.root, 'dump-item-i2'))).toContain(message);

    // 그 항목을 고치면 문구를 거둔다
    await act(async () => input(one(tree.root, 'dump-item-i2'), '할 일 제목').props.onChangeText('엄마 선물'));
    await flush();
    expect(texts(one(tree.root, 'dump-item-i2'))).not.toContain(message);
  });

  it('글_칸이_아닌_칸_검증_실패는_오류_문구에_초점을_주고_따로_알리지_않는다', async () => {
    // 목의 sendAccessibilityEvent는 이미 jest.fn이라 spyOn이 같은 함수를 돌려준다 — 앞 테스트의 호출을 비운다
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    send.mockClear();
    const tree = await renderResult();
    const message = '마감일시는 현재 시간 이후로 설정해야 합니다.';
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', error: message, itemKey: 'i1', field: 'task.deadline' }));
    await press(button(tree.root, '만들기 (10)'));

    const errorText = textNode(one(tree.root, 'dump-item-i1'), message);
    expect(errorText).toBeDefined();
    const focusEvents = send.mock.calls.filter(([, event]) => event === 'focus');
    expect(focusEvents).toHaveLength(1);
    expect(focusEvents[0][0]).toBe(errorText.instance);
    expect(mockAnnounce.mock.calls.filter(([spoken]) => spoken === message)).toHaveLength(0);
  });

  it('모르는_항목_검증_실패는_만들기_줄에_알린다', async () => {
    const tree = await renderResult();
    const message = '항목을 확인해 주세요.';
    respond('confirm', fail(400, { code: 'DUMP_ITEM_INVALID', error: message, itemKey: 'zz', field: 'task.title' }));
    await press(button(tree.root, '만들기 (10)'));
    expect(texts(one(tree.root, 'dump-make-bar'))).toContain(message);
    expect(byTestId(tree.root, 'dump-editor')).toHaveLength(0);
    expect(mockAnnounce).toHaveBeenCalledWith(message);
  });
});

describe('만들기와 완료', () => {
  it('만들기_N과_요약', async () => {
    const tree = await renderResult();
    const bar = one(tree.root, 'dump-make-bar');
    expect(texts(bar)).toEqual(['할 일 5 · 아이디어 6', '만들기 (10)']);
    // 큰 주 버튼은 누르는 상자 52 = 보이는 52(띠 48 + 테두리 2·2)이고, 그림 24가 crispDp로 커져도(최대 32) 8 + 그림 + 8 ≤ 48이라 그대로다.
    // 줄 위아래 안쪽 8이 곧 보이는 간격 8, 줄 8 + 52 + 8 = 68. 줄 높이는 고정하지 않는다(글자 배율이 크면 띠가 자란다)
    const makeRow = flat(one(tree.root, 'dump-make-row'));
    expect(makeRow).toEqual(expect.objectContaining({ paddingVertical: 8, paddingLeft: 16, paddingRight: 16, alignItems: 'center' }));
    expect(makeRow.height).toBeUndefined();
    const makeBtn = one(tree.root, 'dump-make-row').findByType(PixelButton);
    expect(makeBtn.props.size).toBe('lg');
    expect(makeBtn.props.icon.props.size).toBe(24);
    const target = flat(makeBtn.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.type === 'string')[0]);
    const band = flat(makeBtn.findByType(PixelFrame).findAll((n) => typeof n.type === 'string')[1]);
    for (const r of [0.75, 1, 1.5, 2, 2.625, 2.75, 3, 3.5, 4]) {
      expect(band.paddingVertical * 2 + crispDp(24, 24, r)).toBeLessThanOrEqual(band.minHeight);
    }
    expect(band.minHeight + 2 * 2).toBe(52);
    expect(target.minHeight).toBe(52);
    expect(makeRow.paddingVertical * 2 + target.minHeight).toBe(68);
    expect(flat(textNode(bar, '할 일 5 · 아이디어 6'))).toEqual(expect.objectContaining({ fontFamily: mockTheme.fonts.chrome, fontSize: 12.5 }));

    await press(checkbox(tree.root, titleOf('i1')));
    expect(makeBarTexts(tree)).toEqual(['할 일 4 · 아이디어 6', '만들기 (9)']);
    await press(checkbox(tree.root, titleOf('i7')));
    expect(makeBarTexts(tree)).toEqual(['할 일 3 · 아이디어 5', '만들기 (8)']);

    respond('confirm', () => new Promise(() => {}));
    await press(button(tree.root, '만들기 (8)'));
    const [url, body] = confirmCalls()[0];
    expect(url).toBe('/brain-dump/d1/confirm-v2');
    expect(body.items.map((item) => item.key)).toEqual(['i2', 'i3', 'i4', 'i5', 'i6', 'i8', 'i9', 'i10']);
  });

  it('하나도_안_고르면_만들기_막힘', async () => {
    const tree = await renderResult();
    for (const item of mock.items) {
      if (item.key === 'i4' || item.key === 'i5' || item.key === 'i6') continue;
      await press(checkbox(tree.root, (item.task ?? item.idea).title));
    }
    for (const key of ['i4', 'i5', 'i6']) await press(checkbox(tree.root, titleOf(key)));
    expect(disabled(button(tree.root, '만들기 (0)'))).toBe(true);
  });

  it('완료_할일보기는_tab_all', async () => {
    const tree = await renderResult();
    respond('confirm', ok({ tasks: [{}, {}, {}, {}, {}], ideas: [{}, {}, {}, {}, {}, {}] }, 201));
    await press(button(tree.root, '만들기 (10)'));

    const done = one(tree.root, 'dump-done');
    expect(texts(done)).toEqual(['할 일 5 · 아이디어 6 만들었어요', '할 일 보기', '아이디어 보기', '새로 쓰기']);
    expect(flat(done)).toEqual(expect.objectContaining({ marginTop: 48, gap: 16 }));
    expect(done.findAllByType(PixelButton).map((b) => b.props.size)).toEqual(['lg', 'lg']);
    expect(mockAnnounce).toHaveBeenCalledWith('정리했어요. 할 일 5 · 아이디어 6 만들었어요');
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: keys.planning });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: keys.ideas });
    // 머리줄의 새로 쓰기는 결과 단계에만 있다(시안 B5)
    expect(texts(one(tree.root, 'dump-header'))).toEqual(['←', '브레인덤프']);

    // 쌓인 브레인덤프 화면을 걷어내고 아래 탭 화면으로 돌아간다(POP_TO) — 뒤로가 완료 화면으로 오지 않는다.
    // '/'는 인증 게이트 app/index.tsx와도 맞아 탭 파라미터를 잃는다 — 탭 묶음 경로를 쓴다.
    await press(button(done, '할 일 보기'));
    expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/(tabs)', params: { tab: 'all', at: String(Date.now()) } });
    await press(button(done, '아이디어 보기'));
    expect(mockDismissTo).toHaveBeenLastCalledWith('/(tabs)/ideas');
    expect(mockNavigate).not.toHaveBeenCalled();

    // 완료 화면의 새로 쓰기는 묻지 않고 입력으로 간다
    mockConfirm.mockClear();
    const alert = jest.spyOn(Alert, 'alert');
    await press(button(done, '새로 쓰기'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(tree.root.findAll((n) => n.type === TextInput && n.props.accessibilityLabel === '브레인덤프')).toHaveLength(1);
  });

  it('이미_확정한_정리면_완료로', async () => {
    const tree = await renderResult();
    respond('confirm', fail(409, { code: 'DUMP_ALREADY_CONFIRMED', error: '이미 만든 정리예요.' }));
    await press(button(tree.root, '만들기 (10)'));
    expect(texts(one(tree.root, 'dump-done'))).toContain('할 일 5 · 아이디어 6 만들었어요');
  });

  it('결과의_새로_쓰기는_확인_창', async () => {
    const tree = await renderResult();
    let resolveConfirm;
    mockConfirm.mockReset().mockImplementationOnce(() => new Promise((resolve) => { resolveConfirm = resolve; }));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const header = one(tree.root, 'dump-header');
    expect(texts(header)).toEqual(['←', '브레인덤프', '새로 쓰기']);
    await press(button(header, '새로 쓰기'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).toHaveBeenCalledWith({
      title: '새로 쓰기',
      body: '정리한 항목은 저장되지 않아요.',
      cancelLabel: '닫기',
      confirmLabel: '새로 쓰기',
      danger: true,
    });
    expect(has(tree.root, 'dump-make-bar')).toBe(true);

    await act(async () => { resolveConfirm(true); });
    await flush();
    expect(has(tree.root, 'dump-make-bar')).toBe(false);
    expect(await readResultDraft(ACCOUNT)).toBeNull();
    const box = tree.root.findAll((n) => n.type === TextInput && n.props.accessibilityLabel === '브레인덤프');
    expect(box).toHaveLength(1);
    expect(box[0].props.defaultValue).toBe('');
  });
});

describe('접근성', () => {
  it('조작은_48dp', async () => {
    const tree = await renderResult();
    const check = checkbox(tree.root, titleOf('i1'));
    expect(touchExtent(check)).toEqual({ width: MIN_TOUCH, height: MIN_TOUCH });
    expect(touchExtent(rowBody(tree.root, 'i1')).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(touchExtent(groupBody(tree.root, 'i3')).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(touchExtent(button(tree.root, `${titleOf('i3')} 묶음`))).toEqual({ width: MIN_TOUCH, height: MIN_TOUCH });
    expect(touchExtent(button(tree.root, '만들기 (10)')).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(touchExtent(button(tree.root, '새로 쓰기')).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    // 판 머리는 높이 40 + 세로 hitSlop. 판은 스크롤 맨 위에 붙어 있어 위로는 판 위 여백(padTop)까지만 넓힌다
    const head = one(tree.root, 'dump-panel-head');
    const headPress = pressables(tree.root, (n) => n.props.testID === 'dump-panel-head')[0];
    expect(headPress.props.hitSlop.top).toBe(PANEL.padTop);
    expect(flat(head).height + headPress.props.hitSlop.top + headPress.props.hitSlop.bottom).toBe(MIN_TOUCH);

    await expand(tree, 'i7');
    const row = one(tree.root, 'dump-item-i7');
    for (const label of ['할 일', '아이디어', '둘 다']) {
      expect(touchExtent(button(row, label)).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
    expect(touchExtent(button(row, `${itemOf('i7').task.title} 접기`))).toEqual({ width: MIN_TOUCH, height: MIN_TOUCH });
    for (const label of ['할 일 카테고리', '아이디어 카테고리', '머리글']) {
      expect(touchExtent(button(row, label)).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
    for (const label of ['할 일 제목', '아이디어 제목', '예상 시간', '설명', '내용']) {
      expect(touchExtent(input(row, label)).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });
});
