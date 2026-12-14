const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Image, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockClock;
let mockSheetProps;
let mockStoreSession = null;
let mockLoaded = true;
const mockStoreListeners = new Set();
const mockInitPomodoro = jest.fn();
let mockParams = {};
const mockSetParams = jest.fn();
const mockPresentSettings = jest.fn();
const mockPresentPicker = jest.fn();

jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../components/common/ConfirmDialogProvider', () => ({
  useConfirm: () => jest.fn().mockResolvedValue(false),
}));
jest.mock('../api/client', () => ({ getApiErrorMessage: (e, f) => f }));
jest.mock('../a11y/announce', () => ({ announce: jest.fn() }));
jest.mock('../components/common/ToastProvider', () => ({ useToast: () => ({ error: jest.fn(), show: jest.fn() }) }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), setParams: (...a) => mockSetParams(...a) },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../components/pomodoro/PomodoroSettingsSheet', () => ({
  PomodoroSettingsSheet: require('react').forwardRef((props, ref) => {
    mockSheetProps = props;
    require('react').useImperativeHandle(ref, () => ({ present: mockPresentSettings, dismiss: jest.fn() }));
    return null;
  }),
}));
jest.mock('../widget/mirror', () => ({ mirrorPomodoroIdle: jest.fn() }));
jest.mock('../components/pomodoro/TaskPickerSheet', () => ({
  TaskPickerSheet: require('react').forwardRef((props, ref) => {
    require('react').useImperativeHandle(ref, () => ({ present: mockPresentPicker, dismiss: jest.fn() }));
    return null;
  }),
}));
jest.mock('../pomodoro/notifications', () => ({
  checkExactAlarm: jest.fn(), openAlarmSettings: jest.fn(), requestNotificationPermission: jest.fn(),
}));
jest.mock('../pomodoro/persistence', () => ({
  loadSettings: () => Promise.resolve(require('../pomodoro/engine').DEFAULT_SETTINGS),
  saveSettings: jest.fn(),
}));
jest.mock('../pomodoro/store', () => ({
  getSession: () => mockStoreSession, pauseSession: jest.fn(), reconcile: jest.fn(), resumeSession: jest.fn(), startSession: jest.fn(),
  initPomodoro: (...a) => mockInitPomodoro(...a),
  isPomodoroLoaded: () => mockLoaded,
  subscribe: (fn) => {
    mockStoreListeners.add(fn);
    return () => mockStoreListeners.delete(fn);
  },
}));
jest.mock('../pomodoro/useResetConfirm', () => ({ resetPomodoro: jest.fn(), useResetConfirm: () => jest.fn() }));
jest.mock('../components/common/PixelGlyph', () => ({
  __esModule: true,
  default: (props) => require('react').createElement('Glyph', props),
}));
jest.mock('../pomodoro/useSessionClock', () => ({ usePomodoroClock: () => mockClock }));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { DEFAULT_SETTINGS } = require('../pomodoro/engine');
const { mirrorPomodoroIdle } = require('../widget/mirror');
const { startSession } = require('../pomodoro/store');
const notifications = require('../pomodoro/notifications');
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
  return tree.root.findByProps({ accessibilityRole: 'button', accessibilityLabel: label });
}
const { default: PixelFrame } = require('../components/common/PixelFrame');
function bandColor(control) {
  const frame = control.findByType(PixelFrame);
  const fill = StyleSheet.flatten(frame.props.children.props.style).backgroundColor;
  expect(frame.props.color).toBe(fill);
  return fill;
}
const glyphNames = (tree) => tree.root.findAll((n) => n.type === 'Glyph').map((n) => n.props.name);
const labelColor = (tree, label) => StyleSheet.flatten(
  tree.root.find((n) => n.type === Text && n.props.children === label).props.style,
).color;

/** 저장 세션 읽기가 끝난 순간 — 스토어가 알린다 */
async function finishLoad(storedSession = null) {
  await act(async () => {
    mockStoreSession = storedSession;
    mockClock = { session: storedSession, now: NOW };
    mockLoaded = true;
    mockStoreListeners.forEach((fn) => fn());
  });
}

beforeEach(() => {
  setTheme();
  mockClock = { session: null, now: NOW };
  mockStoreSession = null;
  mockLoaded = true;
  mockStoreListeners.clear();
  mockParams = {};
  jest.clearAllMocks();
});

describe('뽀모도로 화면 색·아이콘', () => {
  it('스킨 없으면 집중 시작이 accentFill·onAccent, pomo.ocean이면 #2E7D8A·#F4FBF9', async () => {
    let tree = await render();
    expect(bandColor(button(tree, '집중 시작'))).toBe(mockTheme.colors.accentFill);
    expect(labelColor(tree, '집중 시작')).toBe(mockTheme.colors.onAccent);
    await act(async () => tree.unmount());

    setTheme({ POMODORO: 'pomo.ocean' });
    expect(mockTheme.pomo.focus).not.toBe(mockTheme.colors.accentFill);
    tree = await render();
    expect(bandColor(button(tree, '집중 시작'))).toBe('#2E7D8A');
    expect(labelColor(tree, '집중 시작')).toBe('#F4FBF9');
    await act(async () => tree.unmount());
  });

  it('일시정지 중 재개 버튼도 pomo 색이고 글자에 ▶가 없다', async () => {
    setTheme({ POMODORO: 'pomo.ocean' });
    mockClock = { session: session({ pausedAt: NOW - 1000 }), now: NOW };
    const tree = await render();
    expect(button(tree, '재개').props.accessibilityLabel).toBe('재개');
    expect(glyphNames(tree)).toEqual(['tomato', 'play']);
    expect(bandColor(button(tree, '재개'))).toBe('#2E7D8A');
    expect(labelColor(tree, '재개')).toBe('#F4FBF9');
    expect(tree.root.findAll((n) => n.type === Text && String(n.props.children).includes('▶'))).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  it('화면에 옛 PNG Image가 없고 PixelGlyph tomato·target이 있다', async () => {
    const tree = await render();
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(glyphNames(tree)).toEqual(['tomato', 'target']);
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

  it('진행 중이면 일시정지 버튼이 pause 아이콘과 접근성 이름을 갖는다', async () => {
    mockClock = { session: session({ taskTitle: '보고서' }), now: NOW };
    const tree = await render();
    expect(button(tree, '일시정지').props.accessibilityLabel).toBe('일시정지');
    expect(glyphNames(tree)).toEqual(['tomato', 'target', 'pause']);
    await act(async () => tree.unmount());
  });

  it('모든 세트를 마친 DONE 상태에는 party가 링과 문구에 보인다', async () => {
    mockClock = { session: session({ settings: { ...DEFAULT_SETTINGS, setsTarget: 2 }, anchor: NOW - 10 * 60 * 60_000 }), now: NOW };
    const tree = await render();
    expect(glyphNames(tree)).toEqual(['tomato', 'party', 'party']);
    await act(async () => tree.unmount());
  });
});

describe('뽀모도로 설정 적용 미러', () => {
  it('세션이 없을 때 설정 적용은 대기 미러를 보낸다', async () => {
    const tree = await render();
    const next = { ...DEFAULT_SETTINGS, focusMin: 50, setsTarget: 4 };
    await act(async () => mockSheetProps.onApply(next));
    expect(mirrorPomodoroIdle).toHaveBeenCalledWith(next);
    await act(async () => tree.unmount());
  });

  it('세션이 있으면 대기 미러를 보내지 않는다', async () => {
    mockStoreSession = session();
    mockClock = { session: mockStoreSession, now: NOW };
    const tree = await render();
    await act(async () => mockSheetProps.onApply({ ...DEFAULT_SETTINGS, focusMin: 50 }));
    expect(mirrorPomodoroIdle).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
});

describe('집중 시작은 저장 세션을 읽은 뒤에만', () => {
  async function pressStart(tree) {
    await act(async () => { await button(tree, '집중 시작').props.onPress(); });
  }

  // 권한이 모두 있으면 가드가 없을 때 곧장 startSession까지 간다
  beforeEach(() => {
    notifications.requestNotificationPermission.mockResolvedValue(true);
    notifications.checkExactAlarm.mockResolvedValue(true);
  });
  afterEach(() => {
    notifications.requestNotificationPermission.mockReset();
    notifications.checkExactAlarm.mockReset();
  });

  it('읽기 전에 누르면 권한 묻기도 시작도 하지 않는다', async () => {
    mockLoaded = false;
    const tree = await render();
    await pressStart(tree);
    expect(notifications.requestNotificationPermission).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('스토어에 세션이 생겼으면 화면이 아직 대기여도 시작하지 않는다', async () => {
    const tree = await render();
    mockStoreSession = session();
    await pressStart(tree);
    expect(startSession).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('읽었고 세션이 없으면 시작한다', async () => {
    const tree = await render();
    await pressStart(tree);
    expect(startSession).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
});

describe('위젯 딥링크 시트 파라미터', () => {
  it('sheet=settings, 세션 없음: 설정 시트를 한 번 열고 파라미터를 지운다', async () => {
    mockParams = { sheet: 'settings' };
    await render();
    expect(mockPresentSettings).toHaveBeenCalledTimes(1);
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
  });

  it('sheet=task: 고르기 시트를 연다', async () => {
    mockParams = { sheet: 'task' };
    await render();
    expect(mockPresentPicker).toHaveBeenCalledTimes(1);
    expect(mockPresentSettings).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
  });

  it('세션이 있으면 열지 않고 지운다', async () => {
    mockParams = { sheet: 'task' };
    mockStoreSession = session();
    mockClock = { session: mockStoreSession, now: NOW };
    await render();
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockPresentSettings).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
  });

  it('저장 세션을 이미 읽었으면 다시 읽지 않는다', async () => {
    await render();
    expect(mockInitPomodoro).not.toHaveBeenCalled();
  });

  it('콜드 스타트로 읽기 전이면 읽기를 시작하고, 다 읽을 때까지 시트를 열지도 파라미터를 지우지도 않는다', async () => {
    mockLoaded = false;
    mockParams = { sheet: 'task' };
    await render();
    expect(mockInitPomodoro).toHaveBeenCalledTimes(1);
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockSetParams).not.toHaveBeenCalled();
  });

  it('늦게 읽은 저장 세션이 진행 중이면 시트를 열지 않고 파라미터만 지운다', async () => {
    mockLoaded = false;
    mockParams = { sheet: 'task' };
    const tree = await render();
    await finishLoad(session({ taskTitle: '보고서' }));
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockPresentSettings).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
    expect(() => button(tree, '집중 시작')).toThrow();
    await act(async () => tree.unmount());
  });

  it('늦게 읽었는데 저장 세션이 없으면 그때 시트를 연다', async () => {
    mockLoaded = false;
    mockParams = { sheet: 'settings' };
    await render();
    expect(mockPresentSettings).not.toHaveBeenCalled();
    await finishLoad();
    expect(mockPresentSettings).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
  });

  it('모르는 값은 열지 않고 파라미터를 지우며, 다시 그려도 또 지우지 않는다', async () => {
    mockParams = { sheet: 'evil' };
    const tree = await render();
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockPresentSettings).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({ sheet: undefined });
    await act(async () => tree.update(React.createElement(PomodoroScreen)));
    expect(mockSetParams).toHaveBeenCalledTimes(1);
  });

  it('파라미터가 없으면 아무것도 하지 않는다', async () => {
    await render();
    expect(mockPresentPicker).not.toHaveBeenCalled();
    expect(mockSetParams).not.toHaveBeenCalled();
  });
});
