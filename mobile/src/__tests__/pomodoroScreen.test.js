const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Image, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockClock;
let mockSheetProps;
let mockStoreSession = null;
let mockLoaded = true;
let mockLoadedSettings;
const mockStoreListeners = new Set();
const mockInitPomodoro = jest.fn();
let mockParams = {};
const mockSetParams = jest.fn();
const mockPresentSettings = jest.fn();
const mockPresentPicker = jest.fn();
const mockConfirm = jest.fn();
const mockOnReset = jest.fn();

jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../components/common/ConfirmDialogProvider', () => ({
  useConfirm: () => mockConfirm,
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
  loadSettings: () => Promise.resolve(mockLoadedSettings),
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
jest.mock('../pomodoro/useResetConfirm', () => ({ resetPomodoro: jest.fn(), useResetConfirm: () => mockOnReset }));
jest.mock('../components/common/PixelGlyph', () => ({
  __esModule: true,
  default: (props) => require('react').createElement('Glyph', props),
  crispDp: (dp) => dp,
}));
jest.mock('../pomodoro/useSessionClock', () => ({ usePomodoroClock: () => mockClock }));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { DEFAULT_SETTINGS } = require('../pomodoro/engine');
const { mirrorPomodoroIdle } = require('../widget/mirror');
const { pauseSession, resumeSession, startSession } = require('../pomodoro/store');
const { resetPomodoro } = require('../pomodoro/useResetConfirm');
const notifications = require('../pomodoro/notifications');
const { default: PixelFrame } = require('../components/common/PixelFrame');
const PomodoroScreen = require('../../app/pomodoro').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const FOUR_SETS = { ...DEFAULT_SETTINGS, setsTarget: 4 };

function setTheme(equipments = null) {
  mockTheme = { ...composeTheme('light', equipments, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
}

function session(over = {}) {
  return { settings: DEFAULT_SETTINGS, anchor: NOW - MIN, pausedAt: null, taskId: null, taskTitle: null, lastSettled: 0, ...over };
}

function setClock(s) {
  mockStoreSession = s;
  mockClock = { session: s, now: NOW };
}

async function render() {
  let tree;
  await act(async () => { tree = create(React.createElement(PomodoroScreen)); });
  return tree;
}

function button(tree, label) {
  return tree.root.findByProps({ accessibilityRole: 'button', accessibilityLabel: label });
}
const hasButton = (tree, label) => tree.root.findAllByProps({ accessibilityRole: 'button', accessibilityLabel: label }).length > 0;
const disabled = (node) => node.props.accessibilityState?.disabled === true;
const texts = (tree) => tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
const glyphNames = (tree) => tree.root.findAll((n) => n.type === 'Glyph').map((n) => n.props.name);
const modeLine = (tree) => tree.root.findByProps({ testID: 'pomodoro-mode' });
const flat = (node) => StyleSheet.flatten(node.props.style);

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
  mockLoadedSettings = FOUR_SETS;
  mockStoreListeners.clear();
  mockParams = {};
  jest.clearAllMocks();
  mockConfirm.mockResolvedValue(false);
});

describe('뽀모도로 플레이어 — 위젯·웹 사이드바와 같은 배치', () => {
  it('대기: FOCUS 1/4, 25:00, 시작 버튼, 그만하기는 흐림, 옛 버튼 글자는 없다', async () => {
    const tree = await render();
    expect(modeLine(tree).props.children).toBe('FOCUS 1/4');
    const all = texts(tree);
    expect(all).toContain('25:00');
    expect(all).toContain('00:00');
    expect(all).toContain('집중 25분 · 휴식 5분 · 4세트');
    expect(all).toContain('집중할 일');
    expect(all).toContain('선택 안 함');
    expect(all.some((t) => t.includes('집중 시작'))).toBe(false);
    expect(all.some((t) => t.includes('타이머 설정'))).toBe(false);
    expect(disabled(button(tree, '시작'))).toBe(false);
    expect(disabled(button(tree, '그만하기'))).toBe(true);
    expect(disabled(button(tree, '뽀모도로 설정'))).toBe(false);
    expect(hasButton(tree, '일시정지')).toBe(false);
    await act(async () => tree.unmount());
  });

  it('대기: 고르는 칸과 ⚙는 기존 시트를 연다', async () => {
    const tree = await render();
    const pick = button(tree, '집중할 일 선택 안 함');
    expect(disabled(pick)).toBe(false);
    await act(async () => pick.props.onPress());
    expect(mockPresentPicker).toHaveBeenCalledTimes(1);
    await act(async () => button(tree, '뽀모도로 설정').props.onPress());
    expect(mockPresentSettings).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('무한 세트면 번호만, 요약은 ∞세트', async () => {
    mockLoadedSettings = { ...DEFAULT_SETTINGS, setsTarget: 0 };
    const tree = await render();
    expect(modeLine(tree).props.children).toBe('FOCUS 1');
    expect(texts(tree)).toContain('집중 25분 · 휴식 5분 · ∞세트');
    await act(async () => tree.unmount());
  });

  it('집중 중: 일시정지 버튼, 설정은 흐림, 고르는 칸은 고른 일만 보이고 누를 수 없다', async () => {
    setClock(session({ settings: FOUR_SETS, taskTitle: '보고서' }));
    const tree = await render();
    expect(modeLine(tree).props.children).toBe('FOCUS 1/4');
    expect(texts(tree)).toEqual(expect.arrayContaining(['24:00', '01:00', '25:00', '보고서']));
    expect(disabled(button(tree, '일시정지'))).toBe(false);
    expect(disabled(button(tree, '뽀모도로 설정'))).toBe(true);
    expect(disabled(button(tree, '그만하기'))).toBe(false);
    expect(disabled(button(tree, '집중할 일 보고서'))).toBe(true);
    expect(hasButton(tree, '시작')).toBe(false);
    await act(async () => button(tree, '일시정지').props.onPress());
    expect(pauseSession).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('집중 중에는 띠가 없다', async () => {
    setClock(session({ settings: FOUR_SETS }));
    const tree = await render();
    expect(flat(modeLine(tree)).backgroundColor).toBeUndefined();
    expect(flat(modeLine(tree)).color).toBe(mockTheme.colors.accentText);
    await act(async () => tree.unmount());
  });

  it('휴식 중: BREAK 1/4 + 옅은 대표색 띠', async () => {
    setClock(session({ settings: FOUR_SETS, anchor: NOW - 27 * MIN }));
    const tree = await render();
    const mode = modeLine(tree);
    expect(mode.props.children).toBe('BREAK 1/4');
    expect(flat(mode).backgroundColor).toBe(mockTheme.pomo.rest);
    expect(flat(mode).color).toBe(mockTheme.pomo.restText);
    expect(texts(tree)).toEqual(expect.arrayContaining(['03:00', '02:00', '05:00']));
    expect(hasButton(tree, '일시정지')).toBe(true);
    await act(async () => tree.unmount());
  });

  it('일시정지: PAUSE, 큰 버튼은 다시 시작', async () => {
    setClock(session({ settings: FOUR_SETS, pausedAt: NOW - 1000 }));
    const tree = await render();
    expect(modeLine(tree).props.children).toBe('PAUSE');
    expect(hasButton(tree, '일시정지')).toBe(false);
    expect(glyphNames(tree)).toEqual(['tomato', 'stop', 'play', 'setting']);
    await act(async () => button(tree, '다시 시작').props.onPress());
    expect(resumeSession).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('완료: 버튼 줄 자리에 완료 한 줄과 타이머 정리(기존 정산 흐름)', async () => {
    setClock(session({ settings: { ...DEFAULT_SETTINGS, setsTarget: 2 }, anchor: NOW - 10 * 60 * MIN }));
    const tree = await render();
    expect(modeLine(tree).props.children).toBe('DONE');
    const all = texts(tree);
    expect(all).toContain('모든 세트를 마쳤어요');
    expect(all.some((t) => t.includes('!'))).toBe(false);
    expect(hasButton(tree, '그만하기')).toBe(false);
    expect(hasButton(tree, '일시정지')).toBe(false);
    expect(hasButton(tree, '뽀모도로 설정')).toBe(false);
    await act(async () => button(tree, '타이머 정리').props.onPress());
    expect(resetPomodoro).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('그만하기는 기존 리셋 확인을 거친다', async () => {
    setClock(session({ settings: FOUR_SETS }));
    const tree = await render();
    await act(async () => button(tree, '그만하기').props.onPress());
    expect(mockOnReset).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
});

describe('뽀모도로 플레이어 색·아이콘', () => {
  const primaryFill = (tree, label) => button(tree, label).findByType(PixelFrame).props.color;
  const primaryInk = (tree, label) => button(tree, label).find((n) => n.type === 'Glyph').props.color;

  it('스킨 없으면 큰 버튼이 accentFill·onAccent, pomo.ocean이면 #2E7D8A·#F4FBF9', async () => {
    let tree = await render();
    expect(primaryFill(tree, '시작')).toBe(mockTheme.colors.accentFill);
    expect(primaryInk(tree, '시작')).toBe(mockTheme.colors.onAccent);
    await act(async () => tree.unmount());

    setTheme({ POMODORO: 'pomo.ocean' });
    expect(mockTheme.pomo.focus).not.toBe(mockTheme.colors.accentFill);
    tree = await render();
    expect(primaryFill(tree, '시작')).toBe('#2E7D8A');
    expect(primaryInk(tree, '시작')).toBe('#F4FBF9');
    await act(async () => tree.unmount());
  });

  it('옛 PNG·점 고리 없이 도트 아이콘 stop·play·setting, 일시정지는 pause', async () => {
    let tree = await render();
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(glyphNames(tree)).toEqual(['tomato', 'stop', 'play', 'setting']);
    expect(texts(tree).some((t) => t.includes('▶'))).toBe(false);
    await act(async () => tree.unmount());

    setClock(session({ settings: FOUR_SETS }));
    tree = await render();
    expect(glyphNames(tree)).toEqual(['tomato', 'stop', 'pause', 'setting']);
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
    setClock(session());
    const tree = await render();
    await act(async () => mockSheetProps.onApply({ ...DEFAULT_SETTINGS, focusMin: 50 }));
    expect(mirrorPomodoroIdle).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
});

describe('시작은 저장 세션을 읽은 뒤에만, 권한·정확한 알람 흐름을 거쳐', () => {
  async function pressStart(tree) {
    await act(async () => { await button(tree, '시작').props.onPress(); });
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

  it('읽었고 세션이 없으면 알림 권한 → 정확한 알람 확인 뒤 시작한다', async () => {
    const tree = await render();
    await pressStart(tree);
    expect(notifications.requestNotificationPermission).toHaveBeenCalledTimes(1);
    expect(notifications.checkExactAlarm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(startSession).toHaveBeenCalledWith(FOUR_SETS, null);
    await act(async () => tree.unmount());
  });

  it('정확한 알람이 없으면 확인창을 띄우고, 그냥 시작을 고르면 시작한다', async () => {
    notifications.checkExactAlarm.mockResolvedValue(false);
    const tree = await render();
    await pressStart(tree);
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: '정확한 알람 권한', cancelLabel: '그냥 시작' }));
    expect(notifications.openAlarmSettings).not.toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('확인창에서 설정 열기를 고르면 시작하지 않고 알람 설정을 연다', async () => {
    notifications.checkExactAlarm.mockResolvedValue(false);
    mockConfirm.mockResolvedValue(true);
    const tree = await render();
    await pressStart(tree);
    expect(notifications.openAlarmSettings).toHaveBeenCalledTimes(1);
    expect(startSession).not.toHaveBeenCalled();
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
    setClock(session());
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
    expect(hasButton(tree, '시작')).toBe(false);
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
