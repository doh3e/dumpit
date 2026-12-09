const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text, View } = require('react-native');

let mockTheme;
let mockSession = null;
let mockWindowWidth = 320;
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const mockToastShow = jest.fn();
const mockRouterPush = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 800, scale: 1, fontScale: 1 }),
}));
jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => mockTheme,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock('../../retro/ToastProvider', () => ({
  useToast: () => ({ show: mockToastShow }),
}));
jest.mock('expo-router', () => ({
  router: { push: mockRouterPush },
}));
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { View: ReactNative.View },
    useSharedValue: (value) => ({ value }),
    useAnimatedStyle: (factory) => factory(),
    withSequence: (...values) => values.at(-1),
    withSpring: (value) => value,
  };
});
jest.mock('../../../pomodoro/store', () => ({
  getSession: () => mockSession,
  subscribe: () => () => {},
}));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { DEFAULT_SETTINGS } = require('../../../pomodoro/engine');
const { PomodoroCard } = require('../PomodoroCard');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = {
    ...composeTheme(scheme, equipments, { highContrast }),
    fonts: resolveFonts(false),
    scheme,
  };
}

async function render(element) {
  let tree;
  await act(async () => {
    tree = create(element);
  });
  return tree;
}

function byLabel(tree, label) {
  return tree.root.find(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  );
}

function pressableStyle(node, pressed = false) {
  const style = typeof node.props.style === 'function'
    ? node.props.style({ pressed })
    : node.props.style;
  return StyleSheet.flatten(style);
}

function accessibleAncestors(node) {
  const ancestors = [];
  let parent = node.parent;
  while (parent) {
    if (parent.props?.accessible === true) ancestors.push(parent);
    parent = parent.parent;
  }
  return ancestors;
}

function refinedCards(tree) {
  return tree.root.findAll(
    (node) => node.type === View
      && StyleSheet.flatten(node.props.style)?.borderRadius === 12
      && (StyleSheet.flatten(node.props.style)?.boxShadow ?? 'none') === 'none',
  );
}

async function unmount(tree) {
  await act(async () => tree.unmount());
}

beforeEach(() => {
  setTheme();
  mockSession = null;
  mockWindowWidth = 320;
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockToastShow.mockClear();
  mockRouterPush.mockClear();
});

describe('뽀모도로 진입 카드', () => {
  it.each(['light', 'dark'])('%s 기본·고대비와 배경 스킨에서 실행·일시정지 상태의 불투명 pressed 대비를 지킨다', async (scheme) => {
    for (const skin of [null, ...Object.keys(BG_SKINS)]) {
      for (const highContrast of [false, true]) {
        for (const paused of [false, true]) {
          setTheme(scheme, skin ? { BACKGROUND: `bg.${skin}` } : null, highContrast);
          const anchor = Date.now() - 60_000;
          mockSession = {
            settings: DEFAULT_SETTINGS,
            anchor,
            pausedAt: paused ? anchor + 30_000 : null,
            taskId: 'task-1',
            taskTitle: '발표 자료 검토',
            lastSettled: 0,
          };
          const tree = await render(<PomodoroCard />);
          const openCard = byLabel(tree, '뽀모도로 타이머 열기');
          const resting = pressableStyle(openCard);
          const pressed = pressableStyle(openCard, true);
          const title = openCard.find(
            (node) => node.type === Text && StyleSheet.flatten(node.props.style)?.fontSize === 15,
          );
          const status = openCard.find(
            (node) => node.type === Text && StyleSheet.flatten(node.props.style)?.fontSize === 12,
          );
          const titleStyle = StyleSheet.flatten(title.props.style);
          const statusStyle = StyleSheet.flatten(status.props.style);

          expect(resting.backgroundColor).toBe(mockTheme.colors.card);
          expect(pressed.backgroundColor).toBe(mockTheme.colors.chip);
          expect(resting.borderRadius).toBe(8);
          expect(pressed.borderRadius).toBe(8);
          expect(pressed.opacity ?? 1).toBe(1);
          expect(contrastRatio(titleStyle.color, resting.backgroundColor)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(titleStyle.color, pressed.backgroundColor)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(statusStyle.color, resting.backgroundColor)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(statusStyle.color, pressed.backgroundColor)).toBeGreaterThanOrEqual(4.5);
          await unmount(tree);
        }
      }
    }
  });

  it('실행 중 다시 열기 조작을 독립된 48dp refined 버튼으로 유지한다', async () => {
    mockSession = {
      settings: DEFAULT_SETTINGS,
      anchor: Date.now(),
      pausedAt: null,
      taskId: 'task-1',
      taskTitle: '발표 자료 검토',
      lastSettled: 0,
    };
    const tree = await render(<PomodoroCard />);
    const openCard = byLabel(tree, '뽀모도로 타이머 열기');
    const openButton = byLabel(tree, '집중 중 · 확인하기');

    expect(refinedCards(tree)).not.toHaveLength(0);
    expect(pressableStyle(openCard).minHeight).toBeGreaterThanOrEqual(48);
    expect(pressableStyle(openButton).minHeight).toBeGreaterThanOrEqual(48);
    expect(accessibleAncestors(openButton)).toHaveLength(0);

    await act(async () => openCard.props.onPress());
    await act(async () => openButton.props.onPress());
    expect(mockRouterPush).toHaveBeenNthCalledWith(1, '/pomodoro');
    expect(mockRouterPush).toHaveBeenNthCalledWith(2, '/pomodoro');
    await unmount(tree);
  });
});
