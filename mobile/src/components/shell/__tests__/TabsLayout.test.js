const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ReactNative = require('react-native');

const { AccessibilityInfo, BackHandler, StyleSheet, View } = ReactNative;

let mockTheme;
let mockMe;
let mockInsets;
const mockPush = jest.fn();
const mockPresent = jest.fn();
const mockInitPomodoro = jest.fn();
const mockReconcile = jest.fn();
const mockEmit = jest.fn(() => ({ defaultPrevented: false }));
const mockNavigate = jest.fn();
let mockScreenListeners = null;
let mockSession = null;
const mockListeners = new Set();

jest.mock('expo-router', () => {
  const React = require('react');
  const { View } = require('react-native');
  // 실제 bottom-tabs처럼 탭바를 내비게이터 안에 그린다 — 감싼 View의 숨김이 탭바까지 덮는지 보려면 필요하다
  // emit은 react-navigation처럼 screenListeners에도 전한다
  function Tabs({ tabBar, screenListeners }) {
    mockScreenListeners = screenListeners;
    const state = {
      index: 0,
      routes: ['index', 'routine', 'ideas', 'my'].map((name) => ({ key: `${name}-key`, name })),
    };
    const emit = (event) => {
      screenListeners?.[event.type]?.(event);
      return mockEmit(event);
    };
    return React.createElement(View, { testID: 'tabs-navigator' }, tabBar({
      state,
      navigation: { emit, navigate: (...a) => mockNavigate(...a) },
    }));
  }
  Tabs.Screen = function MockTabsScreen() { return null; };
  return { Tabs, router: { push: (...a) => mockPush(...a) } };
});
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { View: ReactNative.View },
    FadeIn: { duration: (ms) => ({ kind: 'FadeIn', ms }) },
    FadeOut: { duration: (ms) => ({ kind: 'FadeOut', ms }) },
    useAnimatedStyle: (factory) => factory(),
    withTiming: (value) => value,
  };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(() => Promise.resolve('1')), setItem: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../common/ConfirmDialogProvider', () => ({
  useConfirm: () => jest.fn().mockResolvedValue(true),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ me: mockMe }) }));
jest.mock('../../../pomodoro/store', () => ({
  initPomodoro: (...a) => mockInitPomodoro(...a),
  reconcile: (...a) => mockReconcile(...a),
  getSession: () => mockSession,
  subscribe: (fn) => {
    mockListeners.add(fn);
    return () => mockListeners.delete(fn);
  },
  pauseSession: jest.fn(async () => {}),
  resumeSession: jest.fn(async () => {}),
  resetSession: jest.fn(async () => true),
}));
jest.mock('../../common/ToastProvider', () => ({ useToast: () => ({ show: jest.fn(), error: jest.fn() }) }));
jest.mock('../../task/AddTaskSheet', () => {
  const React = require('react');
  return {
    AddTaskSheet: React.forwardRef(function MockAddTaskSheet(_props, ref) {
      React.useImperativeHandle(ref, () => ({ present: (...a) => mockPresent(...a) }));
      return null;
    }),
  };
});
jest.mock('../../notice/NoticePopup', () => ({ NoticePopup: () => null }));

const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { SHELL } = require('../../../layout/homeMetrics');
const AsyncStorage = require('@react-native-async-storage/async-storage').default;
const { getTourState, HELP_SEEN_KEY, resetTourStoreForTest } = require('../../../tour/tourStore');
const { PixelTabBar } = require('../PixelTabBar');
const { PomodoroStrip } = require('../PomodoroStrip');
const TabsLayout = require('../../../../app/(tabs)/_layout').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const flat = (style) => StyleSheet.flatten(style) || {};
const named = (n) => n.props.accessibilityRole === 'tab' || n.props.accessibilityRole === 'button';
const controls = (root) => root.findAll((n) => named(n) && !(n.parent && named(n.parent)));
const layer = (tree) => tree.root.findAll((n) => n.props.testID === 'command-layer' && typeof n.type !== 'string')[0] ?? null;
// 열린 동안 ＋도 "닫기"라서, 겹의 닫기와 탭바의 ＋를 자리로 구분한다
const fab = (tree) => controls(tree.root.findByProps({ testID: 'tabs-navigator' }))
  .find((n) => n.props.accessibilityRole === 'button');
const rows = (tree) => (layer(tree) ? controls(layer(tree)).slice(0, 3) : []);
const dim = (tree) => controls(layer(tree))[3];
const viewAbove = (node) => {
  let p = node.parent;
  while (p && p.type !== View) p = p.parent;
  return p;
};
const tabsHost = (tree) => viewAbove(tree.root.findByProps({ testID: 'tabs-navigator' }));
const fabSpin = (tree) => fab(tree).find((n) => n.type === View && Array.isArray(flat(n.props.style).transform));

let mounted = [];
function render() {
  let tree;
  act(() => { tree = create(<TabsLayout />); });
  mounted.push(tree);
  return tree;
}
const press = (node) => act(() => { node.props.onPress(); });

beforeEach(() => {
  mockTheme = { ...composeTheme('light', null), fonts: resolveFonts(false), scheme: 'light' };
  mockMe = { email: 'a@example.com' };
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockPush.mockReset();
  mockPresent.mockReset();
  mockEmit.mockClear();
  mockNavigate.mockReset();
  mockSession = null;
  mockListeners.clear();
  mockScreenListeners = null;
  AsyncStorage.getItem.mockReset().mockResolvedValue('1');
  AsyncStorage.setItem.mockReset().mockResolvedValue(undefined);
  resetTourStoreForTest();
  jest.useFakeTimers();
  // 명령창이 열리면 50ms 뒤 첫 줄로 포커스를 옮긴다. jest의 View는 네이티브 태그가 없어 태그를 꾸며 준다.
  jest.spyOn(ReactNative, 'findNodeHandle', 'get').mockReturnValue(
    (inst) => (inst?.props?.accessibilityLabel === '태스크 추가' ? 101 : null),
  );
  // 이전 테스트의 호출 수가 남지 않게 비운다
  jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {}).mockClear();
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {}).mockClear();
});

afterEach(() => {
  act(() => { for (const t of mounted) t.unmount(); });
  mounted = [];
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('탭 레이아웃 ＋ 명령창', () => {
  it('＋를 누르면 창에 세 줄이 열리고, 뽀모도로는 창을 닫고 /pomodoro로 간다', () => {
    const tree = render();
    expect(layer(tree)).toBeNull();
    expect(fab(tree).props.accessibilityLabel).toBe('추가');

    press(fab(tree));
    expect(layer(tree)).not.toBeNull();
    expect(rows(tree).map((r) => [r.props.accessibilityLabel, r.props.accessibilityHint])).toEqual([
      ['태스크 추가', '할 일 하나 바로 적기'],
      ['브레인덤프', '생각나는 대로 쏟아내고 AI가 정리'],
      ['뽀모도로', '25분 집중 타이머'],
    ]);
    expect(layer(tree).findAll((n) => n.props.name && n.props.size === 24).map((g) => g.props.name))
      .toEqual(['edit', 'dump', 'play']);
    expect(fab(tree).props.accessibilityLabel).toBe('닫기');
    expect(fab(tree).props.accessibilityState).toEqual({ expanded: true });
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '45deg' }]);

    press(rows(tree)[2]);
    expect(mockPush).toHaveBeenCalledWith('/pomodoro');
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(layer(tree)).toBeNull();
    expect(fab(tree).props.accessibilityLabel).toBe('추가');
  });

  it('태스크 추가는 창을 닫고 추가 시트를 열고, 브레인덤프는 /brain-dump로 간다', () => {
    const tree = render();
    press(fab(tree));
    press(rows(tree)[0]);
    expect(mockPresent).toHaveBeenCalledTimes(1);
    expect(layer(tree)).toBeNull();

    press(fab(tree));
    press(rows(tree)[1]);
    expect(mockPush).toHaveBeenCalledWith('/brain-dump');
    expect(layer(tree)).toBeNull();
  });

  it('열린 동안 Tabs를 감싼 View는 no-hide-descendants, 닫히면 auto', () => {
    const tree = render();
    expect(tabsHost(tree).props.importantForAccessibility).toBe('auto');
    press(fab(tree));
    expect(tabsHost(tree).props.importantForAccessibility).toBe('no-hide-descendants');
    // 창은 감싼 View 밖에 있어 계속 읽힌다
    let inside = false;
    for (let p = layer(tree).parent; p; p = p.parent) if (p === tabsHost(tree)) inside = true;
    expect(inside).toBe(false);
    press(dim(tree));
    expect(tabsHost(tree).props.importantForAccessibility).toBe('auto');
  });

  it('창 아래 끝은 탭바 줄 높이 + 아래 안전 영역', () => {
    mockInsets = { top: 0, right: 0, bottom: 24, left: 0 };
    const tree = render();
    press(fab(tree));
    expect(flat(layer(tree).props.style).bottom).toBe(SHELL.tabBar + 24);
  });

  it('탭바 렌더는 View 하나로 감싼다(Task 13이 줄을 끼운다)', () => {
    const tree = render();
    const navigator = tree.root.findByProps({ testID: 'tabs-navigator' });
    const wrapper = viewAbove(navigator.findByType(PixelTabBar));
    expect(wrapper).not.toBe(navigator);
    expect(viewAbove(wrapper)).toBe(navigator);
    expect(controls(wrapper).map((n) => n.props.accessibilityLabel)).toEqual(['홈', '루틴', '추가', '아이디어', 'MY']);
  });

  it('항목 없이 닫히면(겹·뒤로·＋) 50ms 뒤 ＋로 포커스, 항목으로 닫히면 돌리지 않는다', () => {
    let backHandler = null;
    const remove = jest.fn(() => { backHandler = null; });
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, fn) => {
      backHandler = fn;
      return { remove };
    });
    const focus = AccessibilityInfo.sendAccessibilityEvent;
    const tree = render();
    const expectFabFocus = () => {
      act(() => { jest.advanceTimersByTime(49); });
      expect(focus).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(1); });
      expect(focus).toHaveBeenCalledTimes(1);
      const [target, event] = focus.mock.calls[0];
      expect(event).toBe('focus');
      expect(target?.props?.accessibilityLabel).toBe('추가');
      focus.mockClear();
    };

    press(fab(tree));
    act(() => { jest.advanceTimersByTime(100); });
    press(dim(tree));
    expectFabFocus();

    press(fab(tree));
    act(() => { jest.advanceTimersByTime(100); });
    let handled;
    act(() => { handled = backHandler(); });
    expect(handled).toBe(true);
    expect(layer(tree)).toBeNull();
    expectFabFocus();

    press(fab(tree));
    act(() => { jest.advanceTimersByTime(100); });
    press(fab(tree));
    expectFabFocus();

    press(fab(tree));
    act(() => { jest.advanceTimersByTime(100); });
    press(rows(tree)[2]);
    act(() => { jest.advanceTimersByTime(200); });
    expect(focus).not.toHaveBeenCalled();
  });

  it('열린 동안 다시 그려도 뒤로 버튼 구독을 새로 하지 않는다', () => {
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
    const tree = render();
    press(fab(tree));
    expect(add).toHaveBeenCalledTimes(1);
    mockInsets = { top: 0, right: 0, bottom: 8, left: 0 };
    act(() => tree.update(<TabsLayout />));
    expect(flat(layer(tree).props.style).bottom).toBe(SHELL.tabBar + 8);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('＋를 빠르게 여닫아도 창이 열린 채·아이콘이 돈 채 남지 않는다', () => {
    const tree = render();
    // 한 프레임 안의 연타(같은 act)와 연속 탭(따로 act) 모두
    act(() => {
      const plus = fab(tree);
      plus.props.onPress();
      plus.props.onPress();
    });
    for (let i = 0; i < 4; i += 1) press(fab(tree));

    expect(layer(tree)).toBeNull();
    expect(fab(tree).props.accessibilityLabel).toBe('추가');
    expect(fab(tree).props.accessibilityState).toEqual({ expanded: false });
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '0deg' }]);
    expect(tabsHost(tree).props.importantForAccessibility).toBe('auto');

    act(() => { jest.advanceTimersByTime(200); });
    // 열자마자 닫혔으니 첫 줄 포커스는 없고, ＋ 포커스는 마지막 닫힘 한 번뿐이다
    expect(AccessibilityInfo.setAccessibilityFocus).not.toHaveBeenCalled();
    expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledTimes(1);

    press(fab(tree));
    expect(layer(tree)).not.toBeNull();
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '45deg' }]);
  });

  it('실행 중이면 탭바 바로 위에 줄을 그리고, 창 아래 끝을 줄 위로 올린다', () => {
    const now = new Date(2026, 11, 9, 14, 0, 0).getTime();
    jest.setSystemTime(now);
    mockInsets = { top: 0, right: 0, bottom: 24, left: 0 };
    mockSession = {
      settings: { focusMin: 25, breakMin: 5, setsTarget: 1, longBreakMin: 15, longBreakEvery: 4 },
      anchor: now - 60_000, pausedAt: null, taskId: null, taskTitle: null, lastSettled: 0,
    };
    const tree = render();
    const navigator = tree.root.findByProps({ testID: 'tabs-navigator' });
    const wrapper = viewAbove(navigator.findByType(PixelTabBar));
    expect(viewAbove(wrapper)).toBe(navigator);
    expect(wrapper.findByType(PomodoroStrip)).toBeTruthy();
    // TalkBack 순서: 줄(본문·❚❚·■) → 탭바
    expect(controls(wrapper).map((n) => n.props.accessibilityLabel)).toEqual([
      '집중, 24분 남음', '일시정지', '그만하기', '홈', '루틴', '추가', '아이디어', 'MY',
    ]);

    const plus = () => controls(navigator).find((n) => n.props.accessibilityState?.expanded !== undefined);
    press(plus());
    expect(flat(layer(tree).props.style).bottom).toBe(SHELL.tabBar + SHELL.strip + 24);

    // 세션이 끝나면 줄이 빠지고 창도 탭바 위로 내려온다
    mockSession = null;
    act(() => { mockListeners.forEach((fn) => fn()); });
    expect(wrapper.findAllByType(PixelTabBar)).toHaveLength(1);
    expect(controls(wrapper).map((n) => n.props.accessibilityLabel)).toEqual(['홈', '루틴', '닫기', '아이디어', 'MY']);
    expect(flat(layer(tree).props.style).bottom).toBe(SHELL.tabBar + 24);
  });

  it('창이 열린 채 탭을 누르거나 화면을 떠나면 창을 닫고 ＋로 포커스를 돌리지 않는다', () => {
    const tree = render();
    const tab = (label) => controls(tree.root.findByProps({ testID: 'tabs-navigator' }))
      .find((n) => n.props.accessibilityLabel === label);

    press(fab(tree));
    press(tab('루틴'));
    expect(mockNavigate).toHaveBeenCalledWith('routine');
    expect(layer(tree)).toBeNull();
    expect(tabsHost(tree).props.importantForAccessibility).toBe('auto');

    // 이미 선택된 탭도 닫는다
    press(fab(tree));
    press(tab('홈'));
    expect(layer(tree)).toBeNull();

    // 줄을 눌러 뽀모도로 화면으로 가는 등 이 탭 묶음이 가려질 때(blur)
    press(fab(tree));
    act(() => { mockScreenListeners.blur({ type: 'blur', target: 'index-key' }); });
    expect(layer(tree)).toBeNull();
    expect(fab(tree).props.accessibilityLabel).toBe('추가');

    act(() => { jest.advanceTimersByTime(200); });
    expect(AccessibilityInfo.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('로그인 정보가 없으면 아무것도 그리지 않는다', () => {
    mockMe = null;
    const tree = render();
    expect(tree.toJSON()).toBeNull();
  });

  it('첫 방문(dumpit_help_seen 없음)에는 /help로 보내지 않고 홈 둘러보기 대기를 켠다', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(null);
    render();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(HELP_SEEN_KEY);
    expect(mockPush).not.toHaveBeenCalledWith('/help');
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(getTourState().firstVisitPending).toBe(true);
  });
});
