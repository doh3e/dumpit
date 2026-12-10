const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Image, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockClock;

jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../api/client', () => ({ getApiErrorMessage: (e, f) => f }));
jest.mock('../a11y/announce', () => ({ announce: jest.fn() }));
jest.mock('../components/retro/ToastProvider', () => ({ useToast: () => ({ error: jest.fn(), show: jest.fn() }) }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../components/pomodoro/PomodoroSettingsSheet', () => ({ PomodoroSettingsSheet: () => null }));
jest.mock('../components/pomodoro/TaskPickerSheet', () => ({ TaskPickerSheet: () => null }));
jest.mock('../pomodoro/notifications', () => ({
  checkExactAlarm: jest.fn(), openAlarmSettings: jest.fn(), requestNotificationPermission: jest.fn(),
}));
jest.mock('../pomodoro/persistence', () => ({
  loadSettings: () => Promise.resolve(require('../pomodoro/engine').DEFAULT_SETTINGS),
  saveSettings: jest.fn(),
}));
jest.mock('../pomodoro/store', () => ({
  pauseSession: jest.fn(), reconcile: jest.fn(), resumeSession: jest.fn(), startSession: jest.fn(),
}));
jest.mock('../pomodoro/useResetConfirm', () => ({ resetPomodoro: jest.fn(), useResetConfirm: () => jest.fn() }));
jest.mock('../pomodoro/useSessionClock', () => ({ usePomodoroClock: () => mockClock }));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { DEFAULT_SETTINGS } = require('../pomodoro/engine');
const PomodoroScreen = require('../../app/pomodoro').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = 1_800_000_000_000;

function setTheme(equipments = null) {
  mockTheme = { ...composeTheme('light', equipments, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
}

function session(over = {}) {
  return { settings: DEFAULT_SETTINGS, anchor: NOW - 60_000, pausedAt: null, taskId: null, taskTitle: null, lastSettled: 0, ...over };
}

async function render() {
  let tree;
  await act(async () => { tree = create(React.createElement(PomodoroScreen)); });
  return tree;
}

function button(tree, label) {
  return tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label && typeof n.props.style === 'function');
}
const styleOf = (n) => StyleSheet.flatten(n.props.style({ pressed: false }));
const labelColor = (tree, label) => StyleSheet.flatten(
  tree.root.find((n) => n.type === Text && n.props.children === label).props.style,
).color;

beforeEach(() => {
  setTheme();
  mockClock = { session: null, now: NOW };
});

describe('뽀모도로 화면 색·아이콘', () => {
  it('스킨 없으면 집중 시작이 accentFill·onAccent, pomo.ocean이면 #2E7D8A·#F4FBF9', async () => {
    let tree = await render();
    expect(styleOf(button(tree, '집중 시작')).backgroundColor).toBe(mockTheme.colors.accentFill);
    expect(labelColor(tree, '집중 시작')).toBe(mockTheme.colors.onAccent);
    await act(async () => tree.unmount());

    setTheme({ POMODORO: 'pomo.ocean' });
    expect(mockTheme.pomo.focus).not.toBe(mockTheme.colors.accentFill);
    tree = await render();
    const style = styleOf(button(tree, '집중 시작'));
    expect(style.backgroundColor).toBe('#2E7D8A');
    expect(style.borderColor).toBe('#2E7D8A');
    expect(labelColor(tree, '집중 시작')).toBe('#F4FBF9');
    await act(async () => tree.unmount());
  });

  it('일시정지 중 재개 버튼도 pomo 색이고 글자에 ▶가 없다', async () => {
    setTheme({ POMODORO: 'pomo.ocean' });
    mockClock = { session: session({ pausedAt: NOW - 1000 }), now: NOW };
    const tree = await render();
    expect(styleOf(button(tree, '재개')).backgroundColor).toBe('#2E7D8A');
    expect(labelColor(tree, '재개')).toBe('#F4FBF9');
    expect(tree.root.findAll((n) => n.type === Text && String(n.props.children).includes('▶'))).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  it('화면에 옛 PNG Image가 없고 PixelGlyph tomato·target이 있다', async () => {
    const tree = await render();
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    const svgs = tree.root.findAll((n) => n.type === 'Svg');
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    await act(async () => tree.unmount());
  });

  it('진행 중 화면도 옛 PNG가 없고, 완료 문구에 !가 없다', async () => {
    mockClock = { session: session({ settings: { ...DEFAULT_SETTINGS, setsTarget: 2 }, taskTitle: "보고서", anchor: NOW - 10 * 60 * 60_000 }), now: NOW };
    const tree = await render();
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    const texts = tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
    expect(texts.some((t) => t.includes('모든 세트를 마쳤어요'))).toBe(true);
    expect(texts.some((t) => t.includes('!'))).toBe(false);
    await act(async () => tree.unmount());
  });
});
