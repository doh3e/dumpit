const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { AccessibilityInfo, ActivityIndicator, PixelRatio, ScrollView, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockWindow;
let mockBottomInset = 0;
let mockPlanning;
let mockServer;
let mockSession = null;
let mockParams = {};
let mockCalendarProps = null;
const mockSyncKey = 7;
const mockNow = new Date(2026, 11, 9, 10, 0, 0);
const mockFocus = { blur: null };
const mockMutateAsync = jest.fn();
const mockRefetch = jest.fn();
const mockAiUsageRefetch = jest.fn();
const mockRefreshAuth = jest.fn();
const mockUnsubscribe = jest.fn();
const mockAnnounce = jest.fn();
const mockPresentCalendar = jest.fn();
const mockPresentDetail = jest.fn();
const mockUseCalendarImport = jest.fn();
const mockToast = { error: jest.fn(), show: jest.fn() };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 28, right: 0, bottom: mockBottomInset, left: 0 }),
}));
// 마운트가 곧 focus, mockFocus.blur()가 blur(탭 이동)다 — expo-router useFocusEffect는 blur·언마운트에 정리를 부른다
const mockSetParams = jest.fn();
jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { push: jest.fn(), setParams: (...args) => mockSetParams(...args) },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect) => {
      React.useEffect(() => {
        let cleanup = effect();
        const blur = () => {
          const run = cleanup;
          cleanup = undefined;
          if (typeof run === 'function') run();
        };
        mockFocus.blur = blur;
        return blur;
      }, [effect]);
    },
  };
});
jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ me: { equipments: {} }, refresh: mockRefreshAuth }),
}));
jest.mock('../components/common/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('../query/hooks', () => ({
  usePlanning: () => mockPlanning,
  useAiUsage: () => ({ data: undefined, refetch: mockAiUsageRefetch }),
  useToggleTask: () => ({ mutateAsync: (...args) => mockMutateAsync(...args) }),
  usePlanningSyncKey: () => mockSyncKey,
}));
jest.mock('../query/routineHooks', () => ({
  useUserSettings: () => ({ data: { routineStartHour: 9, routineEndHour: 22 } }),
}));
jest.mock('../pomodoro/store', () => ({
  getSession: () => mockSession,
  reconcile: jest.fn(),
  subscribe: () => mockUnsubscribe,
  takePendingSettleResult: () => null,
}));
jest.mock('../hooks/useMinuteClock', () => ({ useMinuteClock: () => mockNow }));
jest.mock('../hooks/useCalendarImport', () => ({ useCalendarImport: (...args) => mockUseCalendarImport(...args) }));
jest.mock('../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));
jest.mock('../components/home/HomeAppBar', () => ({ HomeAppBar: () => null }));
jest.mock('../components/fx/PixelBurst', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { PixelBurst: ({ x, y }) => React.createElement(View, { testID: 'burst', x, y }) };
});
jest.mock('../components/fx/CoinPop', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { CoinPop: ({ x, y, amount }) => React.createElement(View, { testID: 'coin-pop', x, y, amount }) };
});
jest.mock('../components/fx/CelebrationOverlay', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { CelebrationOverlay: () => React.createElement(View, { testID: 'celebration' }) };
});
jest.mock('../components/calendar/CalendarSheet', () => {
  const React = require('react');
  return {
    CalendarSheet: React.forwardRef(function MockCalendarSheet(props, ref) {
      mockCalendarProps = props;
      React.useImperativeHandle(ref, () => ({ present: mockPresentCalendar, dismiss: jest.fn() }));
      return null;
    }),
  };
});
jest.mock('../components/task/TaskDetailSheet', () => {
  const React = require('react');
  return {
    TaskDetailSheet: React.forwardRef(function MockTaskDetailSheet(_props, ref) {
      React.useImperativeHandle(ref, () => ({ present: mockPresentDetail }));
      return null;
    }),
  };
});

const { getApiErrorMessage } = require('../api/client');
const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { HOME, foldBottom, foldLimit, heroMaxHeight } = require('../layout/homeMetrics');
const { MIN_TOUCH } = require('../components/common/hit');
const { default: PixelButton } = require('../components/common/PixelButton');
const { default: PixelDots } = require('../components/common/PixelDots');
const { default: PixelFrame } = require('../components/common/PixelFrame');
const { NowHeroCard } = require('../components/home/NowHeroCard');
const { OrbitLine } = require('../components/home/OrbitLine');
const { TaskListCard } = require('../components/home/TaskListCard');
const {
  getTourState,
  HELP_SEEN_KEY,
  resetTourStoreForTest,
  resolveFirstVisitTourCheck,
} = require('../tour/tourStore');
const asyncStorageModule = require('@react-native-async-storage/async-storage');
const AsyncStorage = asyncStorageModule.default ?? asyncStorageModule;
const HomeScreen = require('../../app/(tabs)/index').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const pad = (n) => String(n).padStart(2, '0');
const at = (h, m = 0, day = 9) => `2026-12-${pad(day)}T${pad(h)}:${pad(m)}:00`;

function task(taskId, title, overrides = {}) {
  return {
    taskId,
    parentTaskId: null,
    title,
    description: null,
    status: 'TODO',
    category: 'WORK',
    aiPriorityScore: 0.7,
    userPriorityScore: null,
    effectivePriority: 0.7,
    deadline: null,
    estimatedMinutes: 30,
    startTime: null,
    endTime: null,
    isLocked: false,
    routineId: null,
    routineScheduledDate: null,
    syncSource: 'LOCAL',
    createdAt: '2026-12-01T09:00:00',
    completedAt: null,
    stickerCode: null,
    coinsGranted: 0,
    ...overrides,
  };
}

// 오늘 3개 + 내일 1개 + 오늘 끝낸 일 1개(시안 phone24)
function seedTasks() {
  return [
    task('d0', '아침 물 마시기', { deadline: at(8), status: 'DONE', completedAt: at(8, 30), coinsGranted: 38, category: 'HEALTH' }),
    task('t1', '발표 자료 초안 정리하기', { deadline: at(12), description: '핵심 메시지부터', estimatedMinutes: 45 }),
    task('t2', '책 20쪽 읽고 한 줄 메모', { deadline: at(18), category: 'STUDY', estimatedMinutes: 25 }),
    task('t3', '저녁 산책 다녀오기', { deadline: at(20), category: 'HEALTH' }),
    task('t4', '장보기', { deadline: at(10, 0, 10), category: 'CHORE' }),
  ];
}

// 서버 상태(mockServer)에서 planning 응답을 만든다 — 다시 불러오기가 이것을 화면에 반영한다
function planningFrom(tasks) {
  const open = (t) => t.status !== 'DONE' && t.status !== 'CANCELLED';
  const onDay = (t, day) => t.deadline?.startsWith(`2026-12-${pad(day)}`);
  const suggested = tasks.find((t) => t.taskId === 't1' && open(t)) ?? null;
  return {
    now: at(10),
    availableFocusMinutes: 120,
    tasks,
    nowSuggestion: { type: 'OPEN_SLOT', title: '', message: '', task: suggested, focusMinutes: null },
    focusRecommendations: [],
    sections: {
      overdue: [],
      today: tasks.filter((t) => open(t) && onDay(t, 9)),
      tomorrow: tasks.filter((t) => open(t) && onDay(t, 10)),
      next7Days: [],
      later: [],
      someday: [],
      recentDone: tasks.filter((t) => t.status === 'DONE'),
    },
  };
}

function setPlanning(tasks) {
  mockPlanning = {
    data: planningFrom(tasks),
    error: null,
    isError: false,
    isLoading: false,
    dataUpdatedAt: 111,
    refetch: mockRefetch,
  };
}

function setServer(tasks) {
  mockServer = tasks;
  setPlanning(tasks);
}

const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
const hosts = (tree, id) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id);
const textOf = (node) => [].concat(node.props.children).filter((c) => typeof c === 'string' || typeof c === 'number').join('');
const allTexts = (tree) => tree.root.findAllByType(Text).map(textOf);
// Pressable은 memo라 타입으로 못 찾는다 — onPress 키를 가진 가장 바깥 합성 요소
function pressable(tree, match) {
  const found = tree.root.findAll((n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n))[0];
  if (!found) throw new Error('pressable not found');
  return found;
}
const byLabel = (tree, label) => pressable(tree, (n) => n.props.accessibilityLabel === label);
const heroCheck = (tree) => pressable(tree, (n) => n.props.accessibilityRole === 'button'
  && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('완료하기'));
const heroText = (tree) => tree.root.find((n) => typeof n.type === 'string' && n.props.accessible === true
  && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('지금 할 일'));
const coinPops = (tree) => hosts(tree, 'coin-pop').map((n) => ({ x: n.props.x, y: n.props.y, amount: n.props.amount }));

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

let trees = [];
async function renderHome() {
  let tree;
  await act(async () => { tree = create(<HomeScreen />); });
  trees.push(tree);
  await flush();
  return tree;
}

let send;
beforeEach(() => {
  mockTheme = { ...composeTheme('light', null, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
  mockWindow = { width: 360, height: 780, scale: 3, fontScale: 1 };
  mockBottomInset = 0;
  mockSession = null;
  mockParams = {};
  mockCalendarProps = null;
  mockFocus.blur = null;
  mockSetParams.mockReset();
  resetTourStoreForTest();
  setServer(seedTasks());
  for (const fn of [mockMutateAsync, mockRefetch, mockAiUsageRefetch, mockRefreshAuth, mockUnsubscribe, mockAnnounce,
    mockPresentCalendar, mockPresentDetail, mockUseCalendarImport, mockToast.error, mockToast.show]) fn.mockReset();
  // PATCH는 서버 상태를 바꾸고 지급액을 돌려준다. 다시 불러오기가 그 상태를 화면 데이터로 옮긴다.
  mockMutateAsync.mockImplementation(async ({ taskId, status }) => {
    const current = mockServer.find((t) => t.taskId === taskId);
    const updated = { ...current, status, coinsGranted: status === 'DONE' ? 38 : 0, completedAt: status === 'DONE' ? at(10) : null };
    mockServer = mockServer.map((t) => (t.taskId === taskId ? updated : t));
    return updated;
  });
  mockRefetch.mockImplementation(async () => {
    setPlanning(mockServer);
    return { isSuccess: true, data: mockPlanning.data };
  });
  jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  // RN jest 설정이 이미 jest.fn으로 둔 함수라 spyOn이 같은 목을 돌려준다 — 호출 기록을 비운다
  send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
  send.mockClear();
});

afterEach(() => {
  trees.forEach((tree) => act(() => tree.unmount()));
  trees = [];
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('홈 — 설계 §4.1 고정 순서', () => {
  it('§4.1 순서: 하루 제목 → 히어로 → 궤도선 → 해야 할 일 → 탭 → 행 3개', async () => {
    const tree = await renderHome();
    const tokens = [];
    const ids = new Set(['home-day-title', 'home-hero', 'home-orbit', 'home-tasks-head', 'home-tabs']);
    for (const n of tree.root.findAll((x) => typeof x.type === 'string')) {
      const id = n.props.testID;
      if (ids.has(id) || /^task-row-/.test(id ?? '')) tokens.push(id);
      else if (n.type === 'Text' && textOf(n) === '오늘 끝낸 일 1개 보기') tokens.push('more');
    }
    expect(tokens).toEqual([
      'home-day-title', 'home-hero', 'home-orbit', 'home-tasks-head', 'home-tabs',
      'task-row-t1', 'task-row-t2', 'task-row-t3', 'more',
    ]);
    expect(textOf(host(tree, 'home-day-title').findByType(Text))).not.toBe('');
    expect(heroText(tree).props.accessibilityLabel).toContain('발표 자료 초안 정리하기');
    expect(byLabel(tree, '달력 보기')).toBeTruthy();
  });

  it('본문에 뽀모도로·달력 상자·태스크 전체 보기가 없다', async () => {
    const tree = await renderHome();
    const texts = allTexts(tree).join('\n');
    expect(texts).not.toMatch(/뽀모도로/);
    expect(texts).not.toMatch(/태스크 전체 보기/);
    expect(texts).not.toMatch(/!/);
    expect(hosts(tree, 'cal-grid')).toHaveLength(0);
    // 본문 달력이 사라졌으니 가져오기 상태는 시트 안(CalendarSheet)에서만 다룬다
    expect(mockUseCalendarImport).not.toHaveBeenCalled();
    // 테두리 상자는 히어로 하나(16dp 체크 칸은 상자가 아니다)
    const boxes = tree.root.findAllByType(PixelFrame)
      .filter((n) => n.props.color === mockTheme.colors.pxLine && n.props.testID !== 'check-box');
    expect(boxes.map((n) => n.props.testID)).toEqual(['home-hero']);
    const content = StyleSheet.flatten(tree.root.findByType(ScrollView).props.contentContainerStyle);
    expect(content.gap ?? 0).toBe(0);
    expect(content.rowGap ?? 0).toBe(0);
  });

  it('한 화면 치수는 homeMetrics 값을 쓴다', async () => {
    const tree = await renderHome();
    const { fonts } = mockTheme;

    const scroll = tree.root.findByType(ScrollView);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingTop).toBe(HOME.contentPadTop);

    const day = host(tree, 'home-day-title');
    expect(flat(day.findByType(Text))).toEqual(expect.objectContaining({
      fontFamily: fonts.dayTitle, fontSize: 16, lineHeight: HOME.dayTitleLine,
    }));
    let dayRow = day.parent;
    while (typeof dayRow.type !== 'string') dayRow = dayRow.parent;
    expect(flat(dayRow).marginBottom).toBe(HOME.dayTitleGap);

    const hero = host(tree, 'home-hero');
    expect(flat(hero)).toEqual(expect.objectContaining({ paddingTop: HOME.heroPad, paddingBottom: HOME.heroPad }));
    const heroLines = hero.findAllByType(Text).map(flat);
    expect(heroLines[0].lineHeight).toBe(HOME.heroLabelLine);
    expect(heroLines[1]).toEqual(expect.objectContaining({ lineHeight: HOME.heroTitleLine, marginTop: HOME.heroGap }));
    expect(hero.findAllByType(Text)[1].props.numberOfLines).toBe(2);
    expect(heroLines[2]).toEqual(expect.objectContaining({ lineHeight: HOME.heroDueLine, marginTop: HOME.heroGap }));
    expect(heroLines[3]).toEqual(expect.objectContaining({ lineHeight: HOME.heroDescLine, marginTop: HOME.heroGap }));

    // 히어로 높이는 왼쪽 글자 열이 정한다 — 오른쪽 큰 체크 열(시안 78)이 최대 높이를 넘지 않는다
    const wrap = flat(host(tree, 'big-check-wrap'));
    expect(wrap.paddingTop + 44 + wrap.gap + 18 + wrap.paddingBottom + 2 * HOME.heroPad).toBeLessThanOrEqual(heroMaxHeight());

    const orbit = flat(host(tree, 'home-orbit'));
    expect(orbit).toEqual(expect.objectContaining({ height: HOME.orbitHeight, marginTop: HOME.orbitTop }));

    // 궤도선 아래 ~ 머리줄 글자 위는 HOME.listHeadTop. 48dp 머리줄의 글자는 8 아래에서 시작한다
    const head = flat(host(tree, 'home-tasks-head'));
    const headInset = (MIN_TOUCH - HOME.listHeadHeight) / 2;
    expect((orbit.marginBottom ?? 0) + head.marginTop + headInset).toBe(HOME.listHeadTop);
    expect((orbit.marginBottom ?? 0) + head.marginTop + head.height + head.marginBottom).toBe(HOME.listHeadTop + HOME.listHeadHeight);
    expect(head.height - headInset + head.marginBottom).toBe(HOME.listHeadHeight);

    const tabs = flat(host(tree, 'home-tabs'));
    const scroller = flat(host(tree, 'tab-scroller'));
    expect(scroller.height + (tabs.marginTop - HOME.tabTop) + (tabs.marginBottom - HOME.tabBottom)).toBe(32);
    expect(scroller.height + tabs.marginTop + tabs.marginBottom).toBe(HOME.tabTop + HOME.tabBand + HOME.tabBottom);

    let rowsHeight = 0;
    for (const id of ['t1', 't2', 't3']) {
      const row = host(tree, `task-row-${id}`);
      expect(flat(row).paddingVertical).toBe(HOME.rowPadV);
      const [title] = row.findAllByType(Text);
      expect(flat(title).lineHeight).toBe(HOME.rowTitleLine);
      const metaLine = row.find((n) => typeof n.type === 'string' && n.props.testID === 'task-meta');
      expect(flat(metaLine).height).toBe(HOME.rowMetaLine);
      rowsHeight += Math.max(flat(row).minHeight, 2 * flat(row).paddingVertical + flat(title).lineHeight + flat(metaLine).height);
    }

    // 행 사이 점선 높이도 HOME에서 온다(PixelDots 기본값에 기대지 않는다)
    const dividers = host(tree, 'home-tasks').findAllByType(PixelDots);
    expect(dividers).toHaveLength(2);
    for (const divider of dividers) {
      expect(divider.props.dot).toBe(HOME.rowDivider);
      expect(flat(divider.find((n) => typeof n.type === 'string')).height).toBe(HOME.rowDivider);
      rowsHeight += flat(divider.find((n) => typeof n.type === 'string')).height;
    }

    // 그린 치수를 더한 셋째 행 아래가 foldBottom과 같고 접힘선(줄 있음·없음) 위다
    const rendered = HOME.contentPadTop + HOME.dayTitleLine + flat(dayRow).marginBottom
      + heroMaxHeight()
      + orbit.marginTop + orbit.height + (orbit.marginBottom ?? 0)
      + head.marginTop + head.height + head.marginBottom
      + tabs.marginTop + scroller.height + tabs.marginBottom
      + rowsHeight;
    expect(rendered).toBe(foldBottom(3));
    expect(rendered).toBeLessThanOrEqual(foldLimit(true));
    expect(rendered).toBeLessThanOrEqual(foldLimit(false));
  });

  it('궤도선은 ScrollView 콘텐츠의 직접 자식이다(zIndex는 형제 사이에서만 먹는다)', async () => {
    const tree = await renderHome();
    const scroll = tree.root.findByType(ScrollView);
    const content = scroll.find((n) => typeof n.type === 'string' && n.props.children === scroll.props.children);
    const orbit = tree.root.findByType(OrbitLine);
    // 렌더러 인스턴스는 실패 diff로 찍으면 너무 크다 — 같은지만 본다
    expect(orbit.parent === content).toBe(true);
    expect(tree.root.findByType(NowHeroCard).parent === content).toBe(true);
    expect(tree.root.findByType(TaskListCard).parent === content).toBe(true);
    expect(orbit.props).toEqual(expect.objectContaining({ startHour: 9, endHour: 22, now: mockNow, hotId: 't1' }));
    expect(orbit.props.items.map((item) => item.id)).toEqual(['d0', 't1', 't2', 't3']);
  });

  it('창 크기를 바꿔도 프레임(좌우 236/16)과 위 10·아래 24 여백을 유지한다', async () => {
    const tree = await renderHome();
    const scroll = tree.root.findByType(ScrollView);

    mockWindow = { ...mockWindow, width: 1200 };
    await act(async () => tree.update(<HomeScreen />));
    expect(tree.root.findByType(ScrollView)).toBe(scroll);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toEqual(expect.objectContaining({
      paddingLeft: 236, paddingRight: 236, paddingTop: HOME.contentPadTop, paddingBottom: 24,
    }));

    mockWindow = { ...mockWindow, width: 600 };
    await act(async () => tree.update(<HomeScreen />));
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toEqual(expect.objectContaining({
      paddingLeft: 16, paddingRight: 16, paddingTop: HOME.contentPadTop, paddingBottom: 24,
    }));
  });

  it.each([0, 24, 48])('하단 안전 영역이 %idp여도 콘텐츠 여백은 고정, 언마운트하면 뽀모도로 구독을 푼다', async (bottomInset) => {
    mockBottomInset = bottomInset;
    const tree = await renderHome();
    const spacing = StyleSheet.flatten(tree.root.findByType(ScrollView).props.contentContainerStyle);
    expect(spacing).toEqual(expect.objectContaining({ paddingTop: HOME.contentPadTop, paddingBottom: 24 }));
    expect(tree.root.findByType(ScrollView).props.refreshControl).toBeTruthy();
    await act(async () => tree.unmount());
    trees = [];
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('목록이 있는 채로 당겨서 새로고침이 실패하면 한 번 알린다 — 성공은 조용하다', async () => {
    const tree = await renderHome();
    const pull = () => tree.root.findByType(ScrollView).props.refreshControl.props.onRefresh();

    await act(async () => { pull(); });
    await flush();
    expect(mockToast.error).not.toHaveBeenCalled();

    // react-query는 다시 불러오기가 실패해도 있던 data를 남기고 isError로 끝낸다(throw하지 않는다)
    mockRefetch.mockResolvedValueOnce({ isSuccess: false, isError: true, data: mockPlanning.data });
    await act(async () => { pull(); });
    await flush();
    expect(mockToast.error.mock.calls).toEqual([['목록을 새로 불러오지 못했어요']]);
    expect(hosts(tree, 'home-hero')).toHaveLength(1);
    expect(tree.root.findByType(ScrollView).props.refreshControl.props.refreshing).toBe(false);
  });

  it('처음 불러오기 실패에서 당기면 본문 문구가 알리므로 토스트를 띄우지 않는다', async () => {
    mockPlanning = { data: undefined, error: new Error('x'), isError: true, isLoading: false, dataUpdatedAt: 0, refetch: mockRefetch };
    mockRefetch.mockResolvedValue({ isSuccess: false, isError: true, data: undefined });
    const tree = await renderHome();
    await act(async () => { tree.root.findByType(ScrollView).props.refreshControl.props.onRefresh(); });
    await flush();
    expect(mockToast.error).not.toHaveBeenCalled();
  });

  it('불러오는 중은 accentFill 표시, 실패는 상자 없이 문구 + 다시 시도', async () => {
    mockPlanning = { data: undefined, error: null, isError: false, isLoading: true, dataUpdatedAt: 0, refetch: mockRefetch };
    let tree = await renderHome();
    expect(tree.root.findByType(ActivityIndicator).props.color).toBe(mockTheme.colors.accentFill);
    await act(async () => tree.unmount());
    trees = [];

    const error = Object.assign(new Error('Network Error'), { response: { status: 500, data: {} } });
    mockPlanning = { data: undefined, error, isError: true, isLoading: false, dataUpdatedAt: 0, refetch: mockRefetch };
    tree = await renderHome();
    expect(tree.root.findAllByType(PixelFrame).filter((n) => n.props.color === mockTheme.colors.pxLine)).toHaveLength(0);
    const expected = getApiErrorMessage(error, '할 일을 불러오지 못했어요.');
    const message = tree.root.findAllByType(Text).find((n) => textOf(n) === expected);
    expect(flat(message)).toEqual(expect.objectContaining({
      fontFamily: mockTheme.fonts.body, fontSize: 13, color: mockTheme.colors.sub,
    }));
    const retry = tree.root.findByType(PixelButton);
    expect(retry.props.label).toBe('다시 시도');
    mockRefetch.mockClear();
    await act(async () => retry.props.onPress());
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    // 시트는 불러오기 상태와 무관하게 늘 붙어 있다(가져오기 잠금이 시트 본문에 산다)
    expect(mockCalendarProps).not.toBeNull();
  });
});

describe('홈 — 완료·되돌리기·코인', () => {
  const heroPress = { nativeEvent: { pageX: 300, pageY: 160 } };
  const undoPress = { nativeEvent: { pageX: 200, pageY: 700 } };

  it('히어로 완료 → mutateAsync DONE → 되돌리기 → TODO', async () => {
    jest.useFakeTimers();
    const tree = await renderHome();
    mockRefetch.mockClear();

    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    expect(mockMutateAsync).toHaveBeenLastCalledWith({ taskId: 't1', status: 'DONE' });
    // 다시 불러오기에 끼어 기다린다(토글 onSettled의 무효화와 같은 요청)
    expect(mockRefetch).toHaveBeenCalledWith({ cancelRefetch: false });
    expect(hosts(tree, 'burst').map((n) => [n.props.x, n.props.y])).toEqual([[300, 160]]);
    expect(coinPops(tree)).toEqual([{ x: 300, y: 160, amount: 38 }]);
    expect(textOf(host(tree, 'undo-toast').findAllByType(Text)[0])).toBe('"발표 자료 초안 정리하기" 완료');
    // 알림은 체크를 놓은 뒤(초점 이동 뒤) 한 번
    expect(mockAnnounce).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(mockAnnounce.mock.calls).toEqual([['"발표 자료 초안 정리하기" 완료']]);
    expect(send).not.toHaveBeenCalled();

    await act(async () => { byLabel(tree, '되돌리기').props.onPress(undoPress); });
    await flush();
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(mockMutateAsync).toHaveBeenCalledTimes(2);
    expect(mockMutateAsync).toHaveBeenLastCalledWith({ taskId: 't1', status: 'TODO' });
    expect(coinPops(tree)).toEqual([{ x: 300, y: 160, amount: 38 }, { x: 200, y: 700, amount: -38 }]);
    // 되돌린 뒤 초점은 히어로 체크로 돌아간다
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe('focus');
    expect(send.mock.calls[0][0].props.accessibilityLabel).toBe('완료하기 발표 자료 초안 정리하기');
  });

  it('되돌리기 알림이 떠 있는 동안 히어로 글자 묶음의 "되돌리기" 동작이 같은 되돌리기를 한다', async () => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const tree = await renderHome();
    expect(heroText(tree).props.accessibilityActions).toBeUndefined();

    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(hosts(tree, 'undo-toast')).toHaveLength(1);
    expect(heroText(tree).props.accessibilityActions).toEqual([{ name: 'undo', label: '되돌리기' }]);
    // 화면 읽기 프로그램이 켜져 있으면 알림은 10초 동안 남는다
    await act(async () => { jest.advanceTimersByTime(9000); });
    expect(hosts(tree, 'undo-toast')).toHaveLength(1);
    send.mockClear();

    await act(async () => { heroText(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'undo' } }); });
    await flush();
    expect(mockMutateAsync).toHaveBeenCalledTimes(2);
    expect(mockMutateAsync).toHaveBeenLastCalledWith({ taskId: 't1', status: 'TODO' });
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(heroText(tree).props.accessibilityActions).toBeUndefined();
    // 누른 자리가 없으니 음수 코인은 띄우지 않는다
    expect(coinPops(tree).filter((p) => p.amount < 0)).toHaveLength(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].props.accessibilityLabel).toBe('완료하기 발표 자료 초안 정리하기');
  });

  it('되돌리기 알림이 저절로 닫히면 히어로의 되돌리기 동작도 사라진다', async () => {
    jest.useFakeTimers();
    const tree = await renderHome();
    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(heroText(tree).props.accessibilityActions).toHaveLength(1);
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(heroText(tree).props.accessibilityActions).toBeUndefined();
  });

  it('히어로 완료는 다시 불러오기가 끝난 뒤에 풀린다 — 그 전엔 되돌리기 없음·체크 유지', async () => {
    jest.useFakeTimers();
    const tree = await renderHome();
    let finishRefetch = null;
    mockRefetch.mockImplementationOnce(() => new Promise((resolve) => {
      finishRefetch = () => {
        setPlanning(mockServer);
        resolve({ isSuccess: true, data: mockPlanning.data });
      };
    }));

    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    expect(finishRefetch).not.toBeNull();
    // 다시 불러오기가 끝나지 않았으니 550ms 붙잡기도 시작하지 않는다
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(heroCheck(tree).props.accessibilityState.checked).toBe(true);
    expect(mockAnnounce).not.toHaveBeenCalled();

    await act(async () => { finishRefetch(); });
    await flush();
    expect(hosts(tree, 'undo-toast')).toHaveLength(1);
    expect(heroCheck(tree).props.accessibilityState.checked).toBe(true);
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(heroCheck(tree).props.accessibilityState.checked).toBe(false);
    expect(mockAnnounce.mock.calls).toEqual([['"발표 자료 초안 정리하기" 완료']]);
  });

  it('이미 해제된 태스크는 되돌리기에서 PATCH하지 않는다', async () => {
    jest.useFakeTimers();
    const tree = await renderHome();
    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(mockMutateAsync).toHaveBeenCalledTimes(1);

    // 그사이 목록에서 체크를 풀었다
    setServer(mockServer.map((t) => (t.taskId === 't1' ? { ...t, status: 'TODO', coinsGranted: 0 } : t)));
    await act(async () => tree.update(<HomeScreen />));
    await act(async () => { byLabel(tree, '되돌리기').props.onPress(undoPress); });
    await flush();
    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    expect(coinPops(tree).filter((p) => p.amount < 0)).toHaveLength(0);
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].props.accessibilityLabel).toBe('완료하기 발표 자료 초안 정리하기');
  });

  it('완료가 실패하면 알리고 히어로에 다시 던진다 — 알림·되돌리기 없음', async () => {
    jest.useFakeTimers();
    const tree = await renderHome();
    mockMutateAsync.mockRejectedValueOnce(Object.assign(new Error('boom'), { response: { status: 500, data: {} } }));
    await act(async () => { heroCheck(tree).props.onPress(heroPress); });
    await flush();
    expect(mockToast.error).toHaveBeenCalledTimes(1);
    expect(hosts(tree, 'undo-toast')).toHaveLength(0);
    expect(coinPops(tree)).toEqual([]);
    // 히어로는 거부를 받아 바로 놓았다 — 다시 누를 수 있다
    expect(heroCheck(tree).props.accessibilityState.checked).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(mockAnnounce).not.toHaveBeenCalled();
  });

  it('목록 체크 해제는 지급액만큼 음수 코인 튀김', async () => {
    const tree = await renderHome();
    await act(async () => { byLabel(tree, '오늘 끝낸 일 1개 보기').props.onPress(); });
    await act(async () => { byLabel(tree, '아침 물 마시기 완료 해제').props.onPress({ nativeEvent: { pageX: 30, pageY: 600 } }); });
    await flush();
    expect(mockMutateAsync).toHaveBeenLastCalledWith({ taskId: 'd0', status: 'TODO' });
    expect(coinPops(tree)).toEqual([{ x: 30, y: 600, amount: -38 }]);
    expect(hosts(tree, 'burst')).toHaveLength(0);

    await act(async () => { byLabel(tree, '책 20쪽 읽고 한 줄 메모 완료').props.onPress({ nativeEvent: { pageX: 30, pageY: 500 } }); });
    await flush();
    expect(mockMutateAsync).toHaveBeenLastCalledWith({ taskId: 't2', status: 'DONE' });
    expect(hosts(tree, 'burst').map((n) => [n.props.x, n.props.y])).toEqual([[30, 500]]);
    expect(coinPops(tree)).toEqual([{ x: 30, y: 600, amount: -38 }, { x: 30, y: 500, amount: 38 }]);
    expect(mockAnnounce).not.toHaveBeenCalled();
  });

  it('효과는 각각 3개까지', async () => {
    const tree = await renderHome();
    for (const label of ['발표 자료 초안 정리하기 완료', '책 20쪽 읽고 한 줄 메모 완료', '저녁 산책 다녀오기 완료']) {
      await act(async () => { byLabel(tree, label).props.onPress({ nativeEvent: { pageX: 10, pageY: 10 } }); });
      await flush();
    }
    await act(async () => { byLabel(tree, '오늘 끝낸 일 1개 보기').props.onPress(); });
    // 4번째는 해제(음수) — 튀김이 이미 3개라 더하지 않는다
    await act(async () => { byLabel(tree, '아침 물 마시기 완료 해제').props.onPress({ nativeEvent: { pageX: 10, pageY: 10 } }); });
    await flush();
    expect(hosts(tree, 'burst')).toHaveLength(3);
    expect(hosts(tree, 'coin-pop')).toHaveLength(3);
  });

  it('달력 보기 버튼이 시트를 연다', async () => {
    const tree = await renderHome();
    await act(async () => { byLabel(tree, '달력 보기').props.onPress(); });
    expect(mockPresentCalendar).toHaveBeenCalledTimes(1);
    expect(mockCalendarProps.tasks).toBe(mockPlanning.data.tasks);
    // 재확인 잠금은 서버 다시 불러오기 성공 횟수로만 풀린다(dataUpdatedAt은 낙관 갱신에도 바뀐다)
    expect(mockCalendarProps.syncKey).toBe(mockSyncKey);
    mockRefetch.mockClear();
    await expect(mockCalendarProps.onTaskAdded()).resolves.toBe(true);
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('행을 누르면 상세 시트를 연다', async () => {
    const tree = await renderHome();
    const body = pressable(tree, (n) => n.props.accessibilityHint === '상세 보기'
      && n.props.accessibilityLabel.startsWith('저녁 산책 다녀오기'));
    await act(async () => body.props.onPress());
    expect(mockPresentDetail).toHaveBeenCalledWith(expect.objectContaining({ taskId: 't3' }));
  });
});

describe('홈 — 완주 알림과 초점(인계 a)', () => {
  // t1만 남은 하루
  const lastOne = () => seedTasks().map((t) => (['t2', 't3'].includes(t.taskId)
    ? { ...t, status: 'DONE', completedAt: at(9), coinsGranted: 38 }
    : t));

  it('히어로에서 마지막 일을 끝내면 초점을 히어로 글자로 옮긴 뒤 한 번에 알린다', async () => {
    jest.useFakeTimers();
    setServer(lastOne());
    const tree = await renderHome();
    await act(async () => { heroCheck(tree).props.onPress({ nativeEvent: { pageX: 300, pageY: 160 } }); });
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(mockAnnounce).not.toHaveBeenCalled();

    await act(async () => { jest.advanceTimersByTime(550); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe('focus');
    expect(send.mock.calls[0][0].props.accessibilityLabel).toMatch(/^지금 할 일, 오늘 할 일을 다 끝냈어요/);
    expect(mockAnnounce.mock.calls).toEqual([['"발표 자료 초안 정리하기" 완료. 오늘 할 일을 다 끝냈어요']]);
    expect(send.mock.invocationCallOrder[0]).toBeLessThan(mockAnnounce.mock.invocationCallOrder[0]);
    // 토스트 글자는 그대로 짧게
    expect(textOf(host(tree, 'undo-toast').findAllByType(Text)[0])).toBe('"발표 자료 초안 정리하기" 완료');
  });

  it('목록에서 마지막 일을 끝내면(초점이 히어로 밖) 초점은 두고 완주만 알린다', async () => {
    jest.useFakeTimers();
    setServer(lastOne());
    const tree = await renderHome();
    await act(async () => { byLabel(tree, '발표 자료 초안 정리하기 완료').props.onPress({ nativeEvent: { pageX: 30, pageY: 420 } }); });
    await flush();
    // 토글의 낙관 갱신·무효화가 목록을 바꾼 것과 같다
    setPlanning(mockServer);
    await act(async () => tree.update(<HomeScreen />));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(heroText(tree).props.accessibilityLabel).toMatch(/^지금 할 일, 오늘 할 일을 다 끝냈어요/);
    expect(send).not.toHaveBeenCalled();
    expect(mockAnnounce.mock.calls).toEqual([['오늘 할 일을 다 끝냈어요']]);
  });
});

describe('홈 — 궤도 말풍선(인계 d·e)', () => {
  it('점 영역은 첫 onLayout 뒤에 생기고, 화면을 떠나면(blur) 열린 말풍선을 닫는다', async () => {
    const tree = await renderHome();
    const dotButtons = () => tree.root.findAll((n) => typeof n.type !== 'string' && 'onPress' in n.props
      && typeof n.props.accessibilityLabel === 'string' && /\d{2}:\d{2} 마감/.test(n.props.accessibilityLabel));
    expect(dotButtons()).toHaveLength(0);

    await act(async () => {
      host(tree, 'home-orbit').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 324, height: HOME.orbitHeight } } });
    });
    expect(dotButtons().length).toBeGreaterThan(0);
    await act(async () => { dotButtons()[0].props.onPress(); });
    expect(hosts(tree, 'orbit-tip')).toHaveLength(1);

    await act(async () => { mockFocus.blur(); });
    expect(hosts(tree, 'orbit-tip')).toHaveLength(0);
  });
});

describe('홈 — tab 파라미터', () => {
  const selectedTab = (tree) => {
    const strip = host(tree, 'home-tabs');
    const picked = strip.findAll((n) => n.props.accessibilityState?.selected === true && typeof n.props.onPress === 'function');
    return picked.map((n) => n.props.accessibilityLabel ?? n.findAllByType(Text)[0]?.props.children);
  };

  it('홈_tab_all이면_전부_탭', async () => {
    mockParams = { tab: 'all', at: '1' };
    const tree = await renderHome();
    expect(selectedTab(tree)).toEqual(['전부']);
  });

  it('at이_바뀌면_다시_전부로', async () => {
    mockParams = { tab: 'all', at: '1' };
    const tree = await renderHome();
    const pick = (label) => host(tree, 'home-tabs').find((n) => n.props.accessibilityState && typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => t.props.children === label));
    await act(async () => pick('내일').props.onPress());
    expect(selectedTab(tree)).toEqual(['내일']);
    mockParams = { tab: 'all', at: '2' };
    await act(async () => { tree.update(<HomeScreen />); });
    expect(selectedTab(tree)).toEqual(['전부']);
  });

  it('첫_렌더부터_전부_탭(오늘_프레임_없음)', async () => {
    const taskTabs = require('../tasks/taskTabs');
    const spy = jest.spyOn(taskTabs, 'tabRows');
    mockParams = { tab: 'all', at: '1' };
    await renderHome();
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.calls.every(([, id]) => id === 'all')).toBe(true);
    spy.mockRestore();
  });

  it('이상한_tab은_무시', async () => {
    mockParams = { tab: 'nonsense', at: '1' };
    const tree = await renderHome();
    expect(selectedTab(tree)).toEqual(['오늘']);
  });
});

describe('홈 — 5단계 화면 둘러보기(tour_v1)', () => {
  it('첫 방문 빈 홈에서 메모리 예시 할 일 3개를 보여 주고 건너뛰기 시 즉시 제거하며 dumpit_help_seen을 기록한다', async () => {
    setServer([]);
    resolveFirstVisitTourCheck(true);
    const setItemSpy = jest.spyOn(AsyncStorage, 'setItem').mockResolvedValue(undefined);
    const tree = await renderHome();

    expect(getTourState().active).toBe(true);
    expect(hosts(tree, 'home-tour-overlay')).toHaveLength(1);
    expect(allTexts(tree)).toContain('지금 할 일');
    expect(allTexts(tree)).toContain('발표 자료 만들기');
    expect(allTexts(tree)).toContain('헬스장 가기');
    expect(allTexts(tree)).toContain('도서관 책 반납');
    expect(mockMutateAsync).not.toHaveBeenCalled();

    await act(async () => { byLabel(tree, '건너뛰기').props.onPress(); });
    await flush();
    expect(getTourState().active).toBe(false);
    expect(hosts(tree, 'home-tour-overlay')).toHaveLength(0);
    expect(allTexts(tree)).not.toContain('발표 자료 만들기');
    expect(setItemSpy).toHaveBeenCalledWith(HELP_SEEN_KEY, '1');
  });

  it('tour=1 파라미터로 다시 보기를 실행하고 tour 파라미터를 비운다', async () => {
    mockParams = { tour: '1' };
    const tree = await renderHome();
    expect(getTourState().active).toBe(true);
    expect(hosts(tree, 'home-tour-overlay')).toHaveLength(1);
    expect(mockSetParams).toHaveBeenCalledWith({ tour: undefined });
  });

  it('로딩 중이거나 오류가 난 상태에서는 둘러보기를 열지 않는다', async () => {
    resolveFirstVisitTourCheck(true);
    mockPlanning = { data: undefined, error: null, isError: false, isLoading: true, dataUpdatedAt: 0, refetch: mockRefetch };
    let tree = await renderHome();
    expect(getTourState().active).toBe(false);
    expect(hosts(tree, 'home-tour-overlay')).toHaveLength(0);
    await act(async () => tree.unmount());
    trees = [];

    resolveFirstVisitTourCheck(true);
    mockPlanning = { data: undefined, error: new Error('fail'), isError: true, isLoading: false, dataUpdatedAt: 0, refetch: mockRefetch };
    tree = await renderHome();
    expect(getTourState().active).toBe(false);
    expect(hosts(tree, 'home-tour-overlay')).toHaveLength(0);
  });
});
