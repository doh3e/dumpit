const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ReactNative = require('react-native');
const { AccessibilityInfo, Alert, Image, Keyboard, Platform, StyleSheet, Text, TextInput, View } = ReactNative;

Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });

let mockTheme;
const mockOnChange = jest.fn();
const mockDismiss = jest.fn();
const mockCreateTask = jest.fn();
const mockProposeSplit = jest.fn();
const mockConfirmSplit = jest.fn();
const mockDeleteTask = jest.fn();
const mockSetSticker = jest.fn();
const mockRouterPush = jest.fn();
const mockPatchTask = jest.fn();
const mockToastError = jest.fn();
const mockToastShow = jest.fn();
const mockSaveSettings = jest.fn();
const mockStartSession = jest.fn();
const mockPauseSession = jest.fn();
const mockResumeSession = jest.fn();
let mockWindowWidth = 320;
let mockWindowHeight = 800;
let mockQueryData = ['sticker.star'];
let mockAiRemaining = 100;
let mockKeyboardMetrics = null;
let mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 700 };
let mockDeferViewportMeasurement = false;
let mockPendingViewportMeasurements = [];
const mockKeyboardListeners = {
  keyboardDidShow: new Set(),
  keyboardDidHide: new Set(),
};

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: mockWindowHeight, scale: 1, fontScale: 1 }),
}));

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { TextInput, View } = require('react-native');
  const Modal = React.forwardRef(function Modal({ children, onChange, onDismiss, ...props }, ref) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({
      present: () => { setOpen(true); onChange?.(0); },
      dismiss: () => { setOpen(false); onChange?.(-1); onDismiss?.(); mockDismiss(); },
    }));
    return <View testID="bottom-sheet-modal" accessibilityState={{ expanded: open }} {...props}>{children}</View>;
  });
  const Scroll = React.forwardRef(function Scroll({ children, contentContainerStyle, ...props }, ref) {
    React.useImperativeHandle(ref, () => ({
      measureInWindow: (callback) => {
        const measure = () => callback(
          mockSheetViewportFrame.x,
          mockSheetViewportFrame.y,
          mockSheetViewportFrame.width,
          mockSheetViewportFrame.height,
        );
        if (mockDeferViewportMeasurement) mockPendingViewportMeasurements.push(measure);
        else measure();
      },
    }));
    return <View testID="bottom-sheet-scroll-content" style={contentContainerStyle} contentContainerStyle={contentContainerStyle} {...props}>{children}</View>;
  });
  return { BottomSheetModal: Modal, BottomSheetView: View, BottomSheetScrollView: Scroll, BottomSheetTextInput: TextInput };
});
jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 8, left: 12 }) }));
jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey, enabled }) => ({
    data: queryKey[1] === 'task-source'
      ? (enabled && queryKey[2] === 'task-1' ? { parentTitle: '정리할 아이디어' } : null)
      : mockQueryData,
    isLoading: mockQueryData === undefined,
    isFetching: false,
  }),
  useQueryClient: () => ({ cancelQueries: jest.fn(), getQueryData: jest.fn(), setQueryData: jest.fn(), invalidateQueries: jest.fn() }),
}));
jest.mock('../query/hooks', () => ({
  usePlanning: () => ({ data: { tasks: [] } }),
  useAiUsage: () => ({ data: { remaining: mockAiRemaining } }),
  invalidateAfterAi: jest.fn(),
}));
jest.mock('../api/tasks', () => ({
  createTask: (...args) => mockCreateTask(...args),
  proposeSplit: (...args) => mockProposeSplit(...args),
  confirmSplit: (...args) => mockConfirmSplit(...args),
  deleteTask: (...args) => mockDeleteTask(...args),
  setSticker: (...args) => mockSetSticker(...args),
  patchTask: (...args) => mockPatchTask(...args), reanalyzeTask: jest.fn(),
}));
jest.mock('../api/shop', () => ({ fetchOwnedStickers: jest.fn() }));
jest.mock('../query/routineHooks', () => ({
  useUserSettings: () => ({ data: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60], briefingEnabled: true } }),
  useSaveSettings: () => ({ mutate: (...args) => mockSaveSettings(...args), isPending: false }),
}));
jest.mock('../components/common/ToastProvider', () => ({ useToast: () => ({ show: mockToastShow, error: mockToastError }) }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: (...args) => mockRouterPush(...args) },
  useFocusEffect: (effect) => effect(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../components/shell/ScreenHeader', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { ScreenHeader: ({ title }) => <Text accessibilityRole="header">{title}</Text> };
});
jest.mock('../pomodoro/notifications', () => ({ requestNotificationPermission: jest.fn(async () => true), checkExactAlarm: jest.fn(async () => true), openAlarmSettings: jest.fn() }));
jest.mock('../pomodoro/persistence', () => ({ loadSettings: jest.fn(async () => ({ focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 })), saveSettings: jest.fn() }));
jest.mock('../pomodoro/store', () => ({
  getSession: () => null, initPomodoro: jest.fn(), isPomodoroLoaded: () => true,
  subscribe: () => () => {}, reconcile: jest.fn(), resetSession: jest.fn(async () => true),
  pauseSession: (...args) => mockPauseSession(...args), resumeSession: (...args) => mockResumeSession(...args),
  startSession: (...args) => mockStartSession(...args),
}));

const { composeTheme } = require('../theme/compose');
const { contrastRatio } = require('../theme/contrast');
const { BG_SKINS } = require('../theme/skins');
const { resolveFonts } = require('../theme/typography');
const { ConfirmDialogProvider } = require('../components/common/ConfirmDialogProvider');
const { resetAllFormDraftsForTest } = require('../draft/formDraft');
const { DateTimeField } = require('../components/task/DateTimeField');
const { TimeField } = require('../components/task/TimeField');
const { TaskPickerSheet } = require('../components/pomodoro/TaskPickerSheet');
const { PomodoroSettingsSheet } = require('../components/pomodoro/PomodoroSettingsSheet');
const { ActiveHoursCard } = require('../components/routine/ActiveHoursCard');
const { NotificationSettingsCard } = require('../components/settings/NotificationSettingsCard');
const { AddTaskSheet } = require('../components/task/AddTaskSheet');
const { SubtaskProposalSheet } = require('../components/task/SubtaskProposalSheet');
const { StickerSlot } = require('../components/task/StickerSlot');
const { StickerTray } = require('../components/task/StickerTray');
const { TaskDetailSheet } = require('../components/task/TaskDetailSheet');
const { default: PixelButton } = require('../components/common/PixelButton');
const { default: TextLink, TEXT_LINK_DISABLED_OPACITY } = require('../components/common/TextLink');
const { AI_COSTS } = require('../tasks/constants');
const PomodoroScreen = require('../../app/pomodoro').default;
const IdeaEditScreen = require('../../app/idea-edit').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

function wrap(element) {
  return <ConfirmDialogProvider>{element}</ConfirmDialogProvider>;
}

async function render(element) {
  let tree;
  await act(async () => { tree = create(wrap(element)); });
  return tree;
}

function control(tree, label) {
  return tree.root.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label);
}

function tab(tree, label) {
  const hit = (node) => node.props.accessibilityRole === 'tab'
    && node.findAll((child) => child.type === Text && child.props.children === label).length > 0;
  return tree.root.find((node) => hit(node) && !(node.parent && hit(node.parent)));
}

function checkbox(tree, label) {
  return tree.root.find((node) => node.props.accessibilityRole === 'checkbox' && node.props.accessibilityLabel === label);
}

function input(tree, label) {
  return tree.root.find((node) => node.type === TextInput && node.props.accessibilityLabel === label);
}

function inputs(tree, label) {
  return tree.root.findAll((node) => node.type === TextInput && node.props.accessibilityLabel === label);
}

function dialogButton(tree, label) {
  const dialog = tree.root.find((node) => typeof node.type === 'string' && node.props.testID === 'confirm-dialog');
  return dialog.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label);
}

function style(node, pressed = false) {
  return StyleSheet.flatten(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style);
}

function deferred() {
  let resolve;
  const promise = new Promise((onResolve) => { resolve = onResolve; });
  return { promise, resolve };
}

async function emitKeyboard(eventName, metrics = null) {
  mockKeyboardMetrics = metrics;
  await act(async () => {
    for (const listener of mockKeyboardListeners[eventName]) {
      listener(metrics == null ? undefined : { endCoordinates: metrics, duration: 0, easing: 'keyboard' });
    }
  });
}

beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  resetAllFormDraftsForTest();
  mockAiRemaining = 100;
  setTheme();
  mockOnChange.mockReset();
  mockDismiss.mockReset();
  mockCreateTask.mockReset();
  mockProposeSplit.mockReset();
  mockConfirmSplit.mockReset();
  mockDeleteTask.mockReset();
  mockSetSticker.mockReset();
  mockRouterPush.mockReset();
  mockPatchTask.mockReset();
  mockToastError.mockReset();
  mockToastShow.mockReset();
  mockSaveSettings.mockReset();
  mockStartSession.mockReset();
  mockPauseSession.mockReset();
  mockResumeSession.mockReset();
  mockWindowWidth = 320;
  mockWindowHeight = 800;
  mockQueryData = ['sticker.star'];
  mockKeyboardMetrics = null;
  mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 700 };
  mockDeferViewportMeasurement = false;
  mockPendingViewportMeasurements = [];
  mockKeyboardListeners.keyboardDidShow.clear();
  mockKeyboardListeners.keyboardDidHide.clear();
  Keyboard.metrics = jest.fn(() => mockKeyboardMetrics);
  Keyboard.addListener = jest.fn((eventName, listener) => {
    mockKeyboardListeners[eventName].add(listener);
    return { remove: jest.fn(() => mockKeyboardListeners[eventName].delete(listener)) };
  });
  mockCreateTask.mockResolvedValue({});
  mockProposeSplit.mockResolvedValue({ subtasks: [] });
  mockConfirmSplit.mockResolvedValue({});
  mockSetSticker.mockResolvedValue({ taskId: 'task-1' });
  mockPatchTask.mockResolvedValue({ taskId: 'task-1' });
  mockStartSession.mockResolvedValue();
  Alert.alert = jest.fn();
});

describe('일시 필드의 독립 조작과 취소', () => {
  it('지우기는 48dp 별도 조작이며 picker를 열지 않고, 날짜 취소는 값을 보존한다', async () => {
    const tree = await render(<DateTimeField value="2026-09-13T09:30" onChange={mockOnChange} />);
    const clear = control(tree, '일시 지우기');

    expect(style(clear).minHeight).toBeGreaterThanOrEqual(48);
    expect(style(clear).minWidth).toBeGreaterThanOrEqual(48);
    await act(async () => clear.props.onPress());
    expect(mockOnChange).toHaveBeenCalledWith(null);
    expect(tree.root.findAllByType('DateTimePicker')).toHaveLength(0);

    const chooseDate = control(tree, '날짜 선택, 현재 9/13 (일)');
    expect(control(tree, '시각 선택, 현재 09:30')).toBeTruthy();
    await act(async () => chooseDate.props.onPress());
    const picker = tree.root.findByType('DateTimePicker');
    await act(async () => picker.props.onChange({ type: 'dismissed' }));
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('날짜를 고른 뒤 시간 취소는 값 변경 없이 닫고, 시간 단독 필드도 48dp다', async () => {
    const tree = await render(<DateTimeField value={null} onChange={mockOnChange} />);
    await act(async () => control(tree, '날짜 선택, 현재 선택 안 함').props.onPress());
    await act(async () => tree.root.findByType('DateTimePicker').props.onChange({ type: 'set' }, new Date(2026, 8, 13, 0, 0)));
    await act(async () => tree.root.findByType('DateTimePicker').props.onChange({ type: 'dismissed' }));
    expect(mockOnChange).not.toHaveBeenCalled();
    await act(async () => tree.unmount());

    const time = await render(<TimeField value="09:30" onChange={mockOnChange} />);
    expect(style(control(time, '시간 선택, 현재 09:30')).minHeight).toBeGreaterThanOrEqual(48);
    await act(async () => control(time, '시간 선택, 현재 09:30').props.onPress());
    await act(async () => time.root.findByType('DateTimePicker').props.onChange({ type: 'dismissed' }));
    expect(mockOnChange).not.toHaveBeenCalled();
    await act(async () => time.unmount());
  });
});

describe('sheet의 제목·닫기·보조 조작', () => {
  it('태스크 추가 시트는 uncontrolled 제목 입력을 유지하고 닫기 확인 후 선택 상태를 초기화한다', async () => {
    const ref = React.createRef();
    const tree = await render(<AddTaskSheet ref={ref} />);
    await act(async () => ref.current.present());
    const title = input(tree, '할 일 제목');
    expect(title.props.value).toBeUndefined();
    expect(title.props.defaultValue).toBe('');
    await act(async () => title.props.onChangeText('한글 조합 중인 태스크'));
    await act(async () => tab(tree, '오늘까지').props.onPress());
    expect(tab(tree, '오늘까지').props.accessibilityState.selected).toBe(true);
    expect(style(tab(tree, '오늘까지')).minHeight).toBeGreaterThanOrEqual(48);
    const more = control(tree, '옵션 더보기 ▼');
    expect(style(more).borderWidth).toBeUndefined();
    await act(async () => control(tree, '태스크 추가 닫기').props.onPress());
    expect(tree.root.find((node) => node.type === Text && node.props.children === '저장하지 않은 내용')).toBeTruthy();
    await act(async () => dialogButton(tree, '닫기').props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(tab(tree, 'AI가 알아서').props.accessibilityState.selected).toBe(true);
    expect(tab(tree, '오늘까지').props.accessibilityState.selected).toBe(false);
    const modal = tree.root.find((node) => node.props.testID === 'bottom-sheet-modal');
    const scroll = tree.root.find((node) => node.props.testID === 'bottom-sheet-scroll-content');
    expect(modal.props.keyboardBehavior).toBe('interactive');
    expect(modal.props.keyboardBlurBehavior).toBe('restore');
    expect(modal.props.android_keyboardInputMode).toBe('adjustResize');
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.maxDynamicContentSize).toBe(744);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    expect(style(scroll).paddingBottom).toBeGreaterThanOrEqual(24);
    await act(async () => tree.unmount());
  });

  it('태스크 추가 시트는 폭·높이 변경에도 비제어 제목과 단일 생성 payload를 보존한다', async () => {
    const ref = React.createRef();
    const screen = () => <AddTaskSheet ref={ref} />;
    const tree = await render(screen());
    await act(async () => ref.current.present());
    const title = input(tree, '할 일 제목');
    await act(async () => title.props.onChangeText('  회전해도 남을 제목  '));

    mockWindowWidth = 1200;
    mockWindowHeight = 400;
    await act(async () => tree.update(wrap(screen())));
    const resizedTitle = input(tree, '할 일 제목');
    const modal = tree.root.findByProps({ testID: 'bottom-sheet-modal' });
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(resizedTitle).toBe(title);
    expect(mockCreateTask).not.toHaveBeenCalled();
    expect(modal.props.maxDynamicContentSize).toBe(344);
    expect(style(scroll).paddingLeft).toBeGreaterThan(16);
    expect(style(scroll).paddingRight).toBeGreaterThan(16);

    await act(async () => control(tree, '추가').props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask).toHaveBeenCalledWith(expect.objectContaining({ title: '회전해도 남을 제목' }));
    // ＋ → 태스크 추가는 브레인덤프가 아니다 — "덤프"·느낌표 없이
    expect(mockToastShow.mock.calls).toEqual([['할 일에 추가했어요']]);
    await act(async () => tree.unmount());
  });

  it('태스크 추가 예상시간은 전체 삭제와 재입력 중 같은 입력을 유지해 제목과 60분을 저장한다', async () => {
    const ref = React.createRef();
    const tree = await render(<AddTaskSheet ref={ref} />);
    await act(async () => ref.current.present());
    const title = input(tree, '할 일 제목');
    await act(async () => title.props.onChangeText('추가 원본'));
    await act(async () => control(tree, '옵션 더보기 ▼').props.onPress());
    await act(async () => checkbox(tree, '예상 시간(분)').props.onPress());

    const estimate = input(tree, '예상 시간(분)');
    expect(estimate.props.keyboardType).toBe('number-pad');
    expect(estimate.props.maxLength).toBe(4);
    await act(async () => estimate.props.onChangeText('45'));
    await act(async () => estimate.props.onChangeText(''));

    const emptyEstimate = input(tree, '예상 시간(분)');
    expect(emptyEstimate).toBe(estimate);
    expect(emptyEstimate.props.value).toBe('');
    await act(async () => emptyEstimate.props.onChangeText('60'));
    await act(async () => control(tree, '추가').props.onPress());

    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask).toHaveBeenCalledWith(expect.objectContaining({
      title: '추가 원본',
      estimatedMinutes: 60,
    }));
    await act(async () => tree.unmount());
  });

  it('태스크 추가 예상시간은 명시적 OFF/ON과 빈 값 저장 후 재열기 초기화를 지킨다', async () => {
    const ref = React.createRef();
    const tree = await render(<AddTaskSheet ref={ref} />);
    await act(async () => ref.current.present());
    await act(async () => input(tree, '할 일 제목').props.onChangeText('빈 예상시간'));
    await act(async () => control(tree, '옵션 더보기 ▼').props.onPress());
    const estimateCheck = () => checkbox(tree, '예상 시간(분)');

    await act(async () => estimateCheck().props.onPress());
    expect(input(tree, '예상 시간(분)').props.value).toBe('30');
    await act(async () => estimateCheck().props.onPress());
    expect(inputs(tree, '예상 시간(분)')).toHaveLength(0);
    expect(estimateCheck().props.accessibilityState.checked).toBe(false);
    await act(async () => estimateCheck().props.onPress());
    const estimate = input(tree, '예상 시간(분)');
    expect(estimate.props.value).toBe('30');
    await act(async () => estimate.props.onChangeText(''));
    expect(estimateCheck().props.accessibilityState.checked).toBe(true);
    await act(async () => control(tree, '추가').props.onPress());

    expect(mockCreateTask).toHaveBeenCalledWith(expect.objectContaining({ estimatedMinutes: null }));
    await act(async () => ref.current.present());
    expect(control(tree, '옵션 더보기 ▼').props.accessibilityState.expanded).toBe(false);
    await act(async () => control(tree, '옵션 더보기 ▼').props.onPress());
    expect(checkbox(tree, '예상 시간(분)').props.accessibilityState.checked).toBe(false);
    expect(inputs(tree, '예상 시간(분)')).toHaveLength(0);
    await act(async () => checkbox(tree, '예상 시간(분)').props.onPress());
    await act(async () => control(tree, '태스크 추가 닫기').props.onPress());
    await act(async () => ref.current.present());
    expect(control(tree, '옵션 더보기 ▼').props.accessibilityState.expanded).toBe(false);
    await act(async () => control(tree, '옵션 더보기 ▼').props.onPress());
    expect(checkbox(tree, '예상 시간(분)').props.accessibilityState.checked).toBe(false);
    expect(inputs(tree, '예상 시간(분)')).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  it('태스크 추가 시트는 실제 viewport-keyboard 겹침만 스크롤 여백으로 반영하고 수명주기를 정리한다', async () => {
    const ref = React.createRef();
    const screen = () => <AddTaskSheet ref={ref} />;
    const tree = await render(screen());
    await act(async () => ref.current.present());
    const title = input(tree, '할 일 제목');
    await act(async () => title.props.onChangeText('  키보드 회전 제목  '));
    const basePadding = style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom;

    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 500, width: 320, height: 300 });
    let scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(style(scroll).paddingBottom).toBe(basePadding + 300);
    expect(input(tree, '할 일 제목')).toBe(title);
    expect(mockCreateTask).not.toHaveBeenCalled();

    // Native adjustResize가 viewport를 이미 IME 위로 줄이면 실제 겹침은 0이다.
    mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 400 };
    await act(async () => scroll.props.onLayout?.({ nativeEvent: { layout: mockSheetViewportFrame } }));
    scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(style(scroll).paddingBottom).toBe(basePadding);

    // 새 native event보다 Dimensions가 먼저 바뀌어도 frame bottom으로 window-local top을 복원한다.
    mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 700 };
    await act(async () => scroll.props.onLayout?.({ nativeEvent: { layout: mockSheetViewportFrame } }));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 300);
    mockSheetViewportFrame = { x: 0, y: 0, width: 800, height: 600 };
    mockWindowWidth = 800;
    mockWindowHeight = 600;
    await act(async () => tree.update(wrap(screen())));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 300);

    // 반대 순서에서는 새 폭의 event 좌표를 그대로 쓰고 이중 이동하지 않는다.
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 340, width: 600, height: 260 });
    mockSheetViewportFrame = { x: 0, y: 20, width: 600, height: 420 };
    mockWindowWidth = 600;
    await act(async () => tree.update(wrap(screen())));
    await act(async () => scroll.props.onLayout?.({ nativeEvent: { layout: mockSheetViewportFrame } }));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 100);

    // Bottom split의 display-space keyboard frame은 window-local 좌표로 정규화한다.
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 565, width: 600, height: 62.5 });
    mockSheetViewportFrame = { x: 0, y: 48.25, width: 600, height: 426.75 };
    mockWindowHeight = 475;
    await act(async () => tree.update(wrap(screen())));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 62.5);

    // Native viewport가 local keyboard top까지 이미 줄어든 경우에는 이중 보정하지 않는다.
    mockSheetViewportFrame = { x: 0, y: 48.25, width: 600, height: 364.25 };
    await act(async () => scroll.props.onLayout?.({ nativeEvent: { layout: mockSheetViewportFrame } }));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    // 같은 폭의 height-only resize도 새 window height로 원점을 다시 계산한다.
    mockSheetViewportFrame = { x: 0, y: 0, width: 600, height: 400 };
    mockWindowHeight = 400;
    await act(async () => tree.update(wrap(screen())));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 62.5);

    // IME 전환 중 음수 height는 겹침으로 사용하지 않는다.
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 565, width: 600, height: -56 });
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    mockDeferViewportMeasurement = true;
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 200, width: 600, height: 400 });
    const staleMeasurements = mockPendingViewportMeasurements.splice(0);
    await emitKeyboard('keyboardDidHide');
    await act(async () => staleMeasurements.forEach((measure) => measure()));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);
    await act(async () => control(tree, '추가').props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask).toHaveBeenCalledWith(expect.objectContaining({ title: '키보드 회전 제목' }));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);
    await act(async () => tree.unmount());
    expect(mockKeyboardListeners.keyboardDidShow.size).toBe(0);
    expect(mockKeyboardListeners.keyboardDidHide.size).toBe(0);
  });

  it('키보드 겹침 보완은 Android에만 적용해 iOS의 기존 sheet keyboard 처리를 유지한다', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    mockKeyboardMetrics = { screenX: 0, screenY: 500, width: 320, height: 300 };
    const tree = await render(<AddTaskSheet ref={React.createRef()} />);
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(style(scroll).paddingBottom).toBe(32);
    expect(Keyboard.addListener).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  it.each(['light', 'dark'])('%s 기본·고대비와 기존 스킨에서 옵션 라벨·화살표는 resting·pressed 표면 모두 4.5:1을 지킨다', async (scheme) => {
    // 옵션 펼침은 글자 링크(TextLink)다 — 누르는 동안 글자 뒤 표면이 chip으로 바뀐다
    const surface = (link, pressed) => {
      let shown;
      act(() => { shown = create(link.props.children({ pressed })); });
      const bg = StyleSheet.flatten(shown.root.findAll((node) => typeof node.type === 'string')[0].props.style).backgroundColor;
      act(() => shown.unmount());
      return bg;
    };
    for (const skin of [null, ...Object.keys(BG_SKINS)]) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, skin ? { BACKGROUND: `bg.${skin}` } : null, highContrast);
        const ref = React.createRef();
        const tree = await render(<AddTaskSheet ref={ref} />);
        await act(async () => ref.current.present());
        const more = control(tree, '옵션 더보기 ▼');
        const text = more.find((node) => node.type === Text && node.props.children === '옵션 더보기 ▼');

        expect(surface(more, false)).toBe('transparent');
        expect(surface(more, true)).toBe(mockTheme.colors.chip);
        const ink = StyleSheet.flatten(text.props.style).color;
        expect(contrastRatio(ink, mockTheme.colors.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink, mockTheme.colors.chip)).toBeGreaterThanOrEqual(4.5);

        await act(async () => more.props.onPress());
        const close = control(tree, '옵션 접기 ▲');
        const closeText = close.find((node) => node.type === Text && node.props.children === '옵션 접기 ▲');
        const closeInk = StyleSheet.flatten(closeText.props.style).color;
        expect(contrastRatio(closeInk, mockTheme.colors.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(closeInk, surface(close, true))).toBeGreaterThanOrEqual(4.5);
        await act(async () => tree.unmount());
      }
    }
  });

  it('AI 점수가 모자라 재분석 링크가 꺼지면 옆 점수 글자도 같은 만큼 흐려진다', async () => {
    mockAiRemaining = 0;
    const ref = React.createRef();
    const tree = await render(<TaskDetailSheet ref={ref} />);
    await act(async () => ref.current.present({
      taskId: 'task-1', title: '태스크', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null,
    }));
    const link = control(tree, `AI 재분석 (${AI_COSTS.TASK_REANALYZE}점)`);
    expect(link.props.accessibilityState.disabled).toBe(true);
    const cost = tree.root.find((node) => node.type === Text && node.props.testID === 'reanalyze-cost');
    expect(StyleSheet.flatten(cost.props.style).opacity).toBe(TEXT_LINK_DISABLED_OPACITY);
    expect(StyleSheet.flatten(link.props.style).opacity).toBe(TEXT_LINK_DISABLED_OPACITY);
    await act(async () => tree.unmount());
  });

  it('태스크 상세 저장 실패는 실제 오류 경로를 보이고, 닫기는 저장하지 않는다', async () => {
    mockPatchTask.mockRejectedValue(new Error('저장 실패'));
    const ref = React.createRef();
    const tree = await render(<TaskDetailSheet ref={ref} />);
    await act(async () => ref.current.present({
      taskId: 'task-1', title: '수정할 태스크', description: '메모', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null,
    }));
    const title = input(tree, '제목');
    expect(title.props.value).toBeUndefined();
    expect(title.props.defaultValue).toBe('수정할 태스크');
    expect(tree.root.findAllByType(Text).some(n =>
      [].concat(n.props.children).join('') === '상위 아이디어 · 정리할 아이디어',
    )).toBe(true);
    expect(tree.root.findByProps({ testID: 'pixel-meter-bar' }).props.accessibilityRole).toBe('adjustable');
    const modal = tree.root.find((node) => node.props.testID === 'bottom-sheet-modal'
      && node.props.snapPoints?.[0] === '72%');
    const scroll = modal.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.snapPoints).toEqual(['72%', '95%']);
    expect(modal.props.android_keyboardInputMode).toBe('adjustResize');
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    await act(async () => control(tree, '저장').props.onPress());
    expect(mockPatchTask).toHaveBeenCalledWith('task-1', expect.objectContaining({ title: '수정할 태스크' }));
    expect(mockToastError).toHaveBeenCalledWith(expect.stringContaining('저장에 실패했어요.'));
    // 확인창으로 이어지는 삭제는 위험 버튼(보조 모양 + 위험색 글자)
    const del = tree.root.find((node) => node.type === PixelButton && node.props.label === '삭제');
    expect(del.props.dangerText).toBe(true);
    expect(del.props.danger).toBeFalsy();
    // AI 동작 옆 점수는 링크 이름에 이미 있어 읽기에서 숨긴다
    for (const id of ['reanalyze-cost', 'split-cost']) {
      const cost = tree.root.find((node) => node.type === Text && node.props.testID === id);
      expect(cost.props.accessibilityElementsHidden).toBe(true);
      expect(cost.props.importantForAccessibility).toBe('no-hide-descendants');
    }
    await act(async () => control(tree, '삭제').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(tree.root.find((node) => node.type === Text && node.props.children === '할 일 삭제')).toBeTruthy();
    expect(tree.root.find((node) => node.type === Text && node.props.children === '이 할 일을 삭제할까요?')).toBeTruthy();
    await act(async () => dialogButton(tree, '삭제').props.onPress());
    expect(mockDeleteTask).toHaveBeenCalledWith('task-1');
    const savedBeforeClose = mockPatchTask.mock.calls.length;
    await act(async () => control(tree, '태스크 상세 닫기').props.onPress());
    expect(mockDismiss).toHaveBeenCalled();
    expect(mockPatchTask).toHaveBeenCalledTimes(savedBeforeClose);
    await act(async () => tree.unmount());
  });

  it('태스크 상세는 IME 회전 중 제목 identity와 draft를 유지하고 실제 겹침만 보정해 한 번 저장한다', async () => {
    const ref = React.createRef();
    const screen = () => <TaskDetailSheet ref={ref} />;
    const tree = await render(screen());
    await act(async () => ref.current.present({
      taskId: 'task-keyboard', title: '상세 원본', description: '메모', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: 'parent-1',
    }));
    const title = input(tree, '제목');
    await act(async () => title.props.onChangeText('상세 회전 제목'));
    const detailScroll = () => tree.root.find(
      (node) => node.props.testID === 'bottom-sheet-modal' && node.props.snapPoints?.[0] === '72%',
    ).findByProps({ testID: 'bottom-sheet-scroll-content' });
    const basePadding = style(detailScroll()).paddingBottom;

    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 500, width: 320, height: 300 });
    expect(style(detailScroll()).paddingBottom).toBe(basePadding + 300);
    expect(mockPatchTask).not.toHaveBeenCalled();

    mockSheetViewportFrame = { x: 0, y: 40, width: 800, height: 560 };
    mockWindowWidth = 800;
    mockWindowHeight = 600;
    await act(async () => tree.update(wrap(screen())));
    expect(input(tree, '제목')).toBe(title);
    expect(style(detailScroll()).paddingBottom).toBe(basePadding + 300);
    expect(mockPatchTask).not.toHaveBeenCalled();

    await act(async () => control(tree, '저장').props.onPress());
    expect(mockPatchTask).toHaveBeenCalledTimes(1);
    expect(mockPatchTask).toHaveBeenCalledWith('task-keyboard', expect.objectContaining({ title: '상세 회전 제목' }));
    expect(style(detailScroll()).paddingBottom).toBe(basePadding);
    await act(async () => tree.unmount());
  });

  it('태스크 상세 예상시간은 45를 지우고 60을 재입력할 때 같은 입력과 원래 제목을 유지한다', async () => {
    const ref = React.createRef();
    const tree = await render(<TaskDetailSheet ref={ref} />);
    await act(async () => ref.current.present({
      taskId: 'task-estimate', title: '상세 원본', description: '메모', deadline: null, startTime: null,
      estimatedMinutes: 45, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null,
    }));
    const title = input(tree, '제목');
    const estimate = input(tree, '예상 시간(분)');
    expect(title.props.value).toBeUndefined();
    expect(title.props.defaultValue).toBe('상세 원본');
    expect(estimate.props.keyboardType).toBe('number-pad');
    expect(estimate.props.maxLength).toBe(4);
    await act(async () => estimate.props.onChangeText(''));

    const emptyEstimate = input(tree, '예상 시간(분)');
    expect(emptyEstimate).toBe(estimate);
    expect(emptyEstimate.props.value).toBe('');
    await act(async () => emptyEstimate.props.onChangeText('60'));
    await act(async () => control(tree, '저장').props.onPress());

    expect(mockPatchTask).toHaveBeenCalledTimes(1);
    expect(mockPatchTask).toHaveBeenCalledWith('task-estimate', expect.objectContaining({
      title: '상세 원본',
      estimatedMinutes: 60,
    }));
    await act(async () => tree.unmount());
  });

  it('태스크 상세 예상시간은 명시적 OFF/ON, 빈 값 저장, 다른 태스크 초기화를 지킨다', async () => {
    const ref = React.createRef();
    const tree = await render(<TaskDetailSheet ref={ref} />);
    const target = (taskId, estimatedMinutes) => ({
      taskId, title: `${taskId} 제목`, description: null, deadline: null, startTime: null,
      estimatedMinutes, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null,
    });
    await act(async () => ref.current.present(target('first', 45)));
    const estimateCheck = () => checkbox(tree, '예상(분)');

    await act(async () => estimateCheck().props.onPress());
    expect(estimateCheck().props.accessibilityState.checked).toBe(false);
    expect(inputs(tree, '예상 시간(분)')).toHaveLength(0);
    await act(async () => estimateCheck().props.onPress());
    const estimate = input(tree, '예상 시간(분)');
    expect(estimate.props.value).toBe('30');
    await act(async () => estimate.props.onChangeText(''));
    expect(estimateCheck().props.accessibilityState.checked).toBe(true);
    await act(async () => control(tree, '저장').props.onPress());
    expect(mockPatchTask).toHaveBeenCalledWith('first', expect.objectContaining({ estimatedMinutes: null }));

    await act(async () => ref.current.present(target('second', null)));
    expect(estimateCheck().props.accessibilityState.checked).toBe(false);
    expect(inputs(tree, '예상 시간(분)')).toHaveLength(0);
    await act(async () => ref.current.present(target('third', 25)));
    expect(estimateCheck().props.accessibilityState.checked).toBe(true);
    expect(input(tree, '예상 시간(분)').props.value).toBe('25');
    await act(async () => tree.unmount());
  });

  it('서브태스크 제안은 IME 회전 중 비제어 제목과 선택을 유지해 수정한 항목만 확정한다', async () => {
    const pending = deferred();
    mockProposeSplit.mockReturnValue(pending.promise);
    const proposed = { subtasks: [
      { title: '첫 단계', description: '설명', estimatedMinutes: 10 },
      { title: '둘째 단계', description: null, estimatedMinutes: 20 },
    ] };
    const ref = React.createRef();
    const onCreated = jest.fn();
    const screen = () => <SubtaskProposalSheet ref={ref} onCreated={onCreated} />;
    mockWindowWidth = 600;
    mockWindowHeight = 960;
    const tree = await render(screen());
    await act(async () => ref.current.present({ taskId: 'task-1', title: '긴 태스크', status: 'TODO' }));
    expect(tree.root.find((node) => node.type === Text && node.props.children === 'AI가 잘게 쪼개는 중…')).toBeTruthy();
    await act(async () => pending.resolve(proposed));
    const modal = tree.root.findByProps({ testID: 'bottom-sheet-modal' });
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.snapPoints).toEqual(['65%']);
    expect(modal.props.android_keyboardInputMode).toBe('adjustResize');
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    const firstTitle = inputs(tree, '서브태스크 제목')[0];
    expect(firstTitle.props.value).toBeUndefined();
    expect(firstTitle.props.defaultValue).toBe('첫 단계');
    await act(async () => firstTitle.props.onChangeText('첫 단계 한글'));
    const second = checkbox(tree, '둘째 단계 포함');
    await act(async () => second.props.onPress());
    expect(second.props.accessibilityState.checked).toBe(false);
    expect(control(tree, '1개 만들기')).toBeTruthy();
    expect(mockProposeSplit).toHaveBeenCalledTimes(1);
    expect(mockConfirmSplit).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();

    mockWindowWidth = 960;
    mockWindowHeight = 600;
    await act(async () => tree.update(wrap(screen())));
    expect(inputs(tree, '서브태스크 제목')[0]).toBe(firstTitle);
    expect(firstTitle.props.value).toBeUndefined();

    mockWindowWidth = 600;
    mockWindowHeight = 960;
    await act(async () => tree.update(wrap(screen())));
    expect(inputs(tree, '서브태스크 제목')[0]).toBe(firstTitle);
    expect(firstTitle.props.value).toBeUndefined();
    expect(second.props.accessibilityState.checked).toBe(false);
    expect(control(tree, '1개 만들기')).toBeTruthy();
    expect(mockProposeSplit).toHaveBeenCalledTimes(1);
    expect(mockConfirmSplit).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();

    await act(async () => control(tree, '1개 만들기').props.onPress());
    expect(mockConfirmSplit).toHaveBeenCalledTimes(1);
    expect(mockConfirmSplit).toHaveBeenCalledWith('task-1', [{
      title: '첫 단계 한글', description: '설명', estimatedMinutes: 10,
    }]);
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(mockToastShow.mock.calls).toEqual([['하위 할 일 1개를 추가했어요']]);
    await act(async () => tree.unmount());
  });

  it('서브태스크 제안은 실제 viewport-keyboard 겹침만 여백으로 반영하고 해제한다', async () => {
    const pending = deferred();
    mockProposeSplit.mockReturnValue(pending.promise);
    const ref = React.createRef();
    const tree = await render(<SubtaskProposalSheet ref={ref} onCreated={jest.fn()} />);
    await act(async () => ref.current.present({ taskId: 'task-keyboard', title: '긴 태스크', status: 'TODO' }));
    await act(async () => pending.resolve({ subtasks: [{ title: '첫 단계', description: '설명', estimatedMinutes: 10 }] }));

    let scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    const basePadding = style(scroll).paddingBottom;
    expect(scroll.props.onLayout).toEqual(expect.any(Function));
    expect(Keyboard.addListener).toHaveBeenCalledTimes(2);

    // adjustResize가 viewport를 이미 IME 위로 줄이면 추가 겹침은 없다.
    mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 400 };
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 500, width: 320, height: 300 });
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    // 실제로 시트가 가려졌을 때만 보이는 viewport와 keyboard top의 차이를 더한다.
    mockSheetViewportFrame = { x: 0, y: 100, width: 320, height: 700 };
    await act(async () => scroll.props.onLayout({ nativeEvent: { layout: mockSheetViewportFrame } }));
    scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(style(scroll).paddingBottom).toBe(basePadding + 300);

    await emitKeyboard('keyboardDidHide');
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 500, width: 320, height: 300 });
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding + 300);
    await act(async () => control(tree, '서브태스크 제안 닫기').props.onPress());
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    mockDeferViewportMeasurement = true;
    await emitKeyboard('keyboardDidShow', { screenX: 0, screenY: 200, width: 320, height: 600 });
    const staleMeasurements = mockPendingViewportMeasurements.splice(0);
    await emitKeyboard('keyboardDidHide');
    await act(async () => staleMeasurements.forEach((measure) => measure()));
    expect(style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' })).paddingBottom).toBe(basePadding);

    await act(async () => tree.unmount());
    expect(mockKeyboardListeners.keyboardDidShow.size).toBe(0);
    expect(mockKeyboardListeners.keyboardDidHide.size).toBe(0);
  });

  it('서브태스크 제안은 Android에서만 fillParent와 restore keyboard 동작을 사용한다', async () => {
    const androidTree = await render(<SubtaskProposalSheet ref={React.createRef()} onCreated={jest.fn()} />);
    const androidModal = androidTree.root.findByProps({ testID: 'bottom-sheet-modal' });
    expect(androidModal.props.keyboardBehavior).toBe('fillParent');
    expect(androidModal.props.keyboardBlurBehavior).toBe('restore');
    await act(async () => androidTree.unmount());

    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const iosTree = await render(<SubtaskProposalSheet ref={React.createRef()} onCreated={jest.fn()} />);
    const iosModal = iosTree.root.findByProps({ testID: 'bottom-sheet-modal' });
    expect(iosModal.props.keyboardBehavior).toBeUndefined();
    expect(iosModal.props.keyboardBlurBehavior).toBeUndefined();
    await act(async () => iosTree.unmount());
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  describe('스티커 슬롯과 펼침 목록(스펙 §5.3)', () => {
    const texts = (tree) => tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
    const hostByTestId = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
    const DETAIL_TASK = {
      taskId: 'task-1', title: '스티커 붙일 일', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null,
    };

    it("빈 슬롯은 도트 점선 원 + '+'의 '스티커 붙이기' 버튼이고 누르는 영역 48, 누르면 onToggle", async () => {
      const onToggle = jest.fn();
      const tree = await render(<StickerSlot current={null} open={false} onToggle={onToggle} />);
      const slot = control(tree, '스티커 붙이기');
      expect(style(slot).minWidth).toBeGreaterThanOrEqual(48);
      expect(style(slot).minHeight).toBeGreaterThanOrEqual(48);
      // 보이는 44 상자가 줄 끝·제목 간격 선에 오도록 누르는 48의 남는 폭을 겹친다
      expect(style(slot).marginHorizontal).toBe(-2);
      expect(slot.props.accessibilityState).toMatchObject({ expanded: false });
      const rings = slot.findAll((n) => n.type === 'Svg');
      expect(rings).toHaveLength(1);
      expect(rings[0].props.importantForAccessibility).toBe('no-hide-descendants');
      // 둥근 선 없이 정수 좌표 사각형 도트만
      const d = rings[0].findAll((n) => n.type === 'Path').map((n) => n.props.d).join('');
      expect(d).toMatch(/^(M\d+ \d+h\d+v\d+h-\d+z)+$/);
      expect(slot.findAllByType(Image)).toHaveLength(0);
      const box = StyleSheet.flatten(hostByTestId(tree, 'sticker-slot-box').props.style);
      expect(box).toMatchObject({ width: 44, height: 44 });
      expect(box.borderRadius ?? 0).toBe(0);
      await act(async () => slot.props.onPress());
      expect(onToggle).toHaveBeenCalledTimes(1);
      await act(async () => tree.unmount());
    });

    it('붙은 스티커는 32 그림과 부착된 스티커 이름, 열리면 expanded와 옅은 대표색 바탕', async () => {
      const tree = await render(<StickerSlot current="sticker.star" open onToggle={jest.fn()} />);
      const slot = control(tree, '부착된 스티커: 별');
      expect(slot.props.accessibilityState).toMatchObject({ expanded: true });
      expect(slot.findAll((n) => n.type === 'Svg')).toHaveLength(0);
      expect(StyleSheet.flatten(slot.findByType(Image).props.style)).toMatchObject({ width: 32, height: 32 });
      expect(StyleSheet.flatten(hostByTestId(tree, 'sticker-slot-box').props.style).backgroundColor)
        .toBe(mockTheme.colors.accentSoft);
      await act(async () => tree.unmount());
    });

    it('disabled 슬롯은 눌러도 onToggle이 불리지 않는다', async () => {
      const onToggle = jest.fn();
      const tree = await render(<StickerSlot current={null} open={false} onToggle={onToggle} disabled />);
      const slot = control(tree, '스티커 붙이기');
      expect(slot.props.accessibilityState).toMatchObject({ disabled: true });
      await act(async () => slot.props.onPress?.());
      expect(onToggle).not.toHaveBeenCalled();
      await act(async () => tree.unmount());
    });

    it("트레이 머리에 '스티커'가 있고, 떼기는 붙어 있을 때만 보이며 onSelect(null), 상점에서 더 보기는 상점으로", async () => {
      const onSelect = jest.fn();
      const bare = await render(<StickerTray current={null} onSelect={onSelect} />);
      expect(texts(bare)).toContain('스티커');
      expect(bare.root.findAll((n) => n.props.accessibilityLabel === '스티커 떼기')).toHaveLength(0);
      await act(async () => bare.unmount());

      const tree = await render(<StickerTray current="sticker.star" onSelect={onSelect} />);
      const tray = StyleSheet.flatten(hostByTestId(tree, 'sticker-tray').props.style);
      expect(tray).toMatchObject({ backgroundColor: mockTheme.colors.chip, padding: 8 });
      const head = tree.root.find((n) => n.type === Text && n.props.children === '스티커');
      expect(head.props.accessibilityRole).toBe('header');
      expect(StyleSheet.flatten(head.props.style).fontFamily).toBe(mockTheme.fonts.displayBold);
      const remove = tree.root.find((n) => n.type === TextLink && n.props.label === '떼기');
      expect(remove.props.danger).toBe(true);
      await act(async () => control(tree, '스티커 떼기').props.onPress());
      expect(onSelect).toHaveBeenCalledWith(null);
      await act(async () => control(tree, '상점에서 더 보기').props.onPress());
      expect(mockRouterPush).toHaveBeenCalledWith('/shop');
      await act(async () => tree.unmount());
    });

    it('고르면 onSelect(code), 칸은 보이는 44에 32 스티커·누르는 48, 고른 칸은 옅은 대표색 + 안쪽 2 테두리', async () => {
      mockQueryData = ['sticker.star', 'sticker.heart'];
      const onSelect = jest.fn();
      const tree = await render(<StickerTray current="sticker.star" onSelect={onSelect} />);
      const heart = control(tree, '스티커 하트');
      expect(style(heart)).toMatchObject({ width: 48, height: 48 });
      const cell = (code) => StyleSheet.flatten(hostByTestId(tree, `sticker-cell-${code}`).props.style);
      expect(cell('sticker.star')).toMatchObject({
        width: 44, height: 44, backgroundColor: mockTheme.colors.accentSoft, borderWidth: 2, borderColor: mockTheme.colors.onAccentSoft,
      });
      expect(cell('sticker.heart')).toMatchObject({ width: 44, height: 44, backgroundColor: mockTheme.colors.card });
      expect(cell('sticker.heart').borderWidth ?? 0).toBe(0);
      expect(control(tree, '스티커 별').props.accessibilityState.selected).toBe(true);
      for (const img of tree.root.findAllByType(Image)) {
        expect(StyleSheet.flatten(img.props.style)).toMatchObject({ width: 32, height: 32 });
      }
      await act(async () => heart.props.onPress());
      expect(onSelect).toHaveBeenCalledWith('sticker.heart');
      await act(async () => tree.unmount());
    });

    it('disabled면 칸과 떼기를 눌러도 onSelect가 불리지 않는다', async () => {
      const onSelect = jest.fn();
      const tree = await render(<StickerTray current="sticker.star" onSelect={onSelect} disabled />);
      const star = control(tree, '스티커 별');
      expect(star.props.accessibilityState.disabled).toBe(true);
      await act(async () => star.props.onPress?.());
      const remove = control(tree, '스티커 떼기');
      expect(remove.props.accessibilityState.disabled).toBe(true);
      await act(async () => remove.props.onPress?.());
      expect(onSelect).not.toHaveBeenCalled();
      await act(async () => tree.unmount());
    });

    it('가진 스티커가 없으면 웹과 같은 빈 안내 한 줄 + 상점으로 가는 글자 링크', async () => {
      mockQueryData = [];
      const tree = await render(<StickerTray current={null} onSelect={jest.fn()} />);
      expect(tree.root.findAll((n) => n.props.accessibilityLabel === '상점에서 더 보기')).toHaveLength(0);
      expect(texts(tree)).toContain('보유한 스티커가 없어요');
      const empty = tree.root.find((n) => n.type === TextLink && n.props.label === '상점에서 스티커를 살 수 있어요');
      expect(empty).toBeTruthy();
      await act(async () => control(tree, '상점에서 스티커를 살 수 있어요').props.onPress());
      expect(mockRouterPush).toHaveBeenCalledWith('/shop');
      await act(async () => tree.unmount());
    });

    it('목록을 불러오는 동안 웹과 같이 "불러오는 중..."을 보인다', async () => {
      mockQueryData = undefined;
      const tree = await render(<StickerTray current={null} onSelect={jest.fn()} />);
      expect(texts(tree)).toContain('불러오는 중...');
      expect(texts(tree)).not.toContain('보유한 스티커가 없어요');
      await act(async () => tree.unmount());
    });

    it("TaskDetailSheet에 '스티커' 이름표가 없고 제목 칸 옆 슬롯이 있으며, 고르거나 시트가 닫히면 목록이 접힌다", async () => {
      mockSetSticker.mockResolvedValue({ ...DETAIL_TASK, stickerCode: 'sticker.star' });
      const ref = React.createRef();
      const tree = await render(<TaskDetailSheet ref={ref} />);
      await act(async () => ref.current.present(DETAIL_TASK));
      expect(texts(tree)).not.toContain('스티커');

      const row = hostByTestId(tree, 'task-title-row');
      expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('row');
      expect(row.findAll((n) => n.type === TextInput && n.props.accessibilityLabel === '제목')).toHaveLength(1);
      expect(row.findAll((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '스티커 붙이기').length)
        .toBeGreaterThan(0);

      await act(async () => control(tree, '스티커 붙이기').props.onPress());
      expect(control(tree, '스티커 붙이기').props.accessibilityState.expanded).toBe(true);
      expect(texts(tree)).toContain('스티커');
      await act(async () => control(tree, '스티커 별').props.onPress());
      expect(mockSetSticker).toHaveBeenCalledWith('task-1', 'sticker.star');
      expect(texts(tree)).not.toContain('스티커');
      expect(control(tree, '부착된 스티커: 별').props.accessibilityState.expanded).toBe(false);

      await act(async () => control(tree, '부착된 스티커: 별').props.onPress());
      expect(texts(tree)).toContain('스티커');
      await act(async () => control(tree, '태스크 상세 닫기').props.onPress());
      expect(mockDismiss).toHaveBeenCalled();
      expect(texts(tree)).not.toContain('스티커');
      await act(async () => tree.unmount());
    });

    it('고르면 목록이 빠진 뒤 TalkBack 초점이 슬롯으로 돌아온다', async () => {
      const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {});
      // jest의 View는 mock 클래스라 createNodeMock이 닿지 않는다. 받은 ref가 슬롯인지로 태그를 정한다.
      const handle = jest.spyOn(ReactNative, 'findNodeHandle', 'get').mockReturnValue(
        (inst) => (/^(부착된 스티커|스티커 붙이기)/.test(String(inst?.props?.accessibilityLabel ?? '')) ? 101 : 999),
      );
      mockSetSticker.mockResolvedValue({ ...DETAIL_TASK, stickerCode: 'sticker.star' });
      const ref = React.createRef();
      const tree = await render(<TaskDetailSheet ref={ref} />);
      await act(async () => ref.current.present(DETAIL_TASK));
      await act(async () => control(tree, '스티커 붙이기').props.onPress());
      focus.mockClear();
      await act(async () => control(tree, '스티커 별').props.onPress());
      expect(focus).not.toHaveBeenCalled();
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
      expect(focus).toHaveBeenLastCalledWith(101);
      await act(async () => tree.unmount());
      handle.mockRestore();
      focus.mockRestore();
    });

    it('시트 안의 상점에서 더 보기는 시트를 닫고 상점으로 간다(시트가 화면 위에 남지 않게)', async () => {
      const ref = React.createRef();
      const tree = await render(<TaskDetailSheet ref={ref} />);
      await act(async () => ref.current.present(DETAIL_TASK));
      await act(async () => control(tree, '스티커 붙이기').props.onPress());
      await act(async () => control(tree, '상점에서 더 보기').props.onPress());
      expect(mockDismiss).toHaveBeenCalled();
      expect(mockRouterPush).toHaveBeenCalledWith('/shop');
      await act(async () => tree.unmount());
    });
  });

  it('태스크 선택 시트의 닫기와 빈 선택은 각각 실제 dismiss와 pick 핸들러를 호출한다', async () => {
    const onPick = jest.fn();
    const ref = React.createRef();
    const tree = await render(<TaskPickerSheet ref={ref} onPick={onPick} />);
    expect(tree.root.find((node) => node.type === Text && node.props.accessibilityRole === 'header' && [].concat(node.props.children).join('') === '무엇에 집중할까요?')).toBeTruthy();
    await act(async () => control(tree, '태스크 선택 닫기').props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    await act(async () => control(tree, '태스크 없이 집중').props.onPress());
    expect(onPick).toHaveBeenCalledWith(null);
    expect(style(control(tree, '태스크 없이 집중')).minHeight).toBeGreaterThanOrEqual(48);
    const modal = tree.root.findByProps({ testID: 'bottom-sheet-modal' });
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.maxDynamicContentSize).toBe(Math.round(mockWindowHeight * 0.62));
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    mockWindowHeight = 100;
    await act(async () => tree.update(wrap(<TaskPickerSheet ref={ref} onPick={onPick} />)));
    expect(tree.root.findByProps({ testID: 'bottom-sheet-modal' }).props.maxDynamicContentSize).toBe(44);
    await act(async () => tree.unmount());
  });

  it('타이머 설정의 증감·닫기·적용은 실제 draft와 핸들러를 사용한다', async () => {
    const onApply = jest.fn();
    const ref = React.createRef();
    const tree = await render(<PomodoroSettingsSheet ref={ref} initial={{ focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 }} onApply={onApply} />);
    await act(async () => control(tree, '집중 (분) 늘리기').props.onPress());
    expect(tree.root.find((node) => node.type === Text && node.props.children === 30)).toBeTruthy();
    await act(async () => control(tree, '타이머 설정 닫기').props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    await act(async () => ref.current.present());
    await act(async () => control(tree, '적용').props.onPress());
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ focusMin: 25 }));
    const modal = tree.root.findByProps({ testID: 'bottom-sheet-modal' });
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.maxDynamicContentSize).toBe(744);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    await act(async () => tree.unmount());
  });

  it.each([
    ['타이머 설정', (ref) => <PomodoroSettingsSheet ref={ref} initial={{ focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 }} onApply={jest.fn()} />],
    ['집중할 일 고르기', (ref) => <TaskPickerSheet ref={ref} onPick={jest.fn()} />],
  ])('%s 시트의 실제 안쪽은 위 16·좌우 16(safe-area 왼쪽 12 더함)', async (_name, make) => {
    const ref = React.createRef();
    const tree = await render(make(ref));
    await act(async () => ref.current.present());
    const s = style(tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' }));
    expect([s.paddingTop ?? s.paddingVertical ?? s.padding, s.paddingLeft, s.paddingRight]).toEqual([16, 12 + 16, 16]);
    await act(async () => tree.unmount());
  });

  it('타이머 draft는 폭·높이 변경에 유지되고 적용 뒤 닫기·재진입은 저장 baseline을 복원한다', async () => {
    const initial = { focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 };
    const onApply = jest.fn();
    const ref = React.createRef();
    const screen = () => <PomodoroSettingsSheet ref={ref} initial={{ ...initial }} onApply={onApply} />;
    const tree = await render(screen());
    await act(async () => ref.current.present());
    await act(async () => control(tree, '집중 (분) 늘리기').props.onPress());

    mockWindowWidth = 1200;
    mockWindowHeight = 400;
    await act(async () => tree.update(wrap(screen())));
    expect(tree.root.find((node) => node.type === Text && node.props.children === 30)).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'bottom-sheet-modal' }).props.maxDynamicContentSize).toBe(344);
    await act(async () => control(tree, '적용').props.onPress());
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ focusMin: 30 }));

    await act(async () => control(tree, '타이머 설정 닫기').props.onPress());
    await act(async () => ref.current.present());
    await act(async () => control(tree, '적용').props.onPress());
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ focusMin: 25 }));
    await act(async () => tree.unmount());
  });

  it('상위 아이디어 선택 시트는 62% 상한·safe-area·읽기 폭과 탭 유지 정책을 함께 적용한다', async () => {
    mockQueryData = [];
    mockWindowWidth = 1200;
    mockWindowHeight = 400;
    const tree = await render(<IdeaEditScreen />);
    const parent = tree.root.find((node) => node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel?.startsWith('상위:'));
    await act(async () => parent.props.onPress());

    const modal = tree.root.findByProps({ testID: 'bottom-sheet-modal' });
    const scroll = tree.root.findByProps({ testID: 'bottom-sheet-scroll-content' });
    expect(modal.props.topInset).toBe(36);
    expect(modal.props.maxDynamicContentSize).toBe(248);
    expect(style(scroll).paddingLeft).toBeGreaterThan(20);
    expect(style(scroll).paddingRight).toBeGreaterThan(20);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(Array.isArray(scroll.props.contentContainerStyle)).toBe(false);
    await act(async () => tree.unmount());
  });

  it('늦게 로드된 initial과 값이 바뀐 initial을 반영하되 동일한 새 객체로는 draft를 지우지 않는다', async () => {
    const onApply = jest.fn();
    const initial = { focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 };
    const loaded = { ...initial, focusMin: 45 };
    const ref = React.createRef();
    const tree = await render(<PomodoroSettingsSheet ref={ref} initial={initial} onApply={onApply} />);

    await act(async () => {
      tree.update(wrap(<PomodoroSettingsSheet ref={ref} initial={loaded} onApply={onApply} />));
    });
    expect(tree.root.find((node) => node.type === Text && node.props.children === 45)).toBeTruthy();

    await act(async () => control(tree, '집중 (분) 늘리기').props.onPress());
    expect(tree.root.find((node) => node.type === Text && node.props.children === 50)).toBeTruthy();
    await act(async () => {
      tree.update(wrap(<PomodoroSettingsSheet ref={ref} initial={{ ...loaded }} onApply={onApply} />));
    });
    expect(tree.root.find((node) => node.type === Text && node.props.children === 50)).toBeTruthy();

    await act(async () => tree.unmount());
  });
});

describe('활동·알림 묶음의 도트 시각 조작', () => {
  it('서버 저장 의미는 바꾸지 않고 도트 48dp·0px 체크 조작으로 표시하며 실제 저장 핸들러를 호출한다', async () => {
    const tree = await render(<View><ActiveHoursCard /><NotificationSettingsCard /></View>);
    const change = control(tree, '변경');
    const threshold = checkbox(tree, '1시간 전');

    expect(style(change).minHeight).toBeGreaterThanOrEqual(48);
    expect(style(threshold).minHeight).toBeGreaterThanOrEqual(48);
    expect(style(change).borderRadius ?? 0).toBe(0);
    const activeModal = tree.root.find((node) => node.props.testID === 'bottom-sheet-modal' && node.props.keyboardBehavior === 'interactive');
    expect(activeModal.props.keyboardBlurBehavior).toBe('restore');
    expect(activeModal.props.topInset).toBe(36);
    expect(activeModal.props.maxDynamicContentSize).toBe(744);
    expect(Array.isArray(activeModal.findByProps({ testID: 'bottom-sheet-scroll-content' }).props.contentContainerStyle)).toBe(false);
    expect(tree.root.findAll((node) => node.props.testID === 'bottom-sheet-scroll-content')
      .some((node) => style(node).paddingBottom >= 24 && node.props.keyboardShouldPersistTaps === 'handled')).toBe(true);
    await act(async () => change.props.onPress());
    await act(async () => control(tree, '시작 10시').props.onPress());
    await act(async () => control(tree, '활동 시간 저장').props.onPress());
    expect(mockSaveSettings).toHaveBeenCalledWith(
      { routineStartHour: 10, routineEndHour: 22 }, expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    await act(async () => threshold.props.onPress());
    expect(mockSaveSettings).toHaveBeenCalledWith(
      { notificationThresholds: [] }, expect.objectContaining({ onSettled: expect.any(Function) }),
    );
    await act(async () => tree.unmount());
  });
});

describe('뽀모도로 일반 조작', () => {
  it('실제 화면에서 집중할 일 고르기와 시작이 48dp 조작으로 동작한다', async () => {
    const tree = await render(<PomodoroScreen />);
    const picker = control(tree, '집중할 일 선택 안 함');
    const start = control(tree, '시작');

    expect(tree.root.find((node) => node.type === Text && node.props.accessibilityRole === 'header' && node.props.children === '뽀모도로')).toBeTruthy();
    expect(style(picker).minHeight).toBeGreaterThanOrEqual(48);
    expect(style(start).minHeight).toBeGreaterThanOrEqual(48);
    await act(async () => picker.props.onPress());
    const pickerSheet = tree.root.find((node) => node.props.testID === 'bottom-sheet-modal'
      && node.props.maxDynamicContentSize === Math.round(mockWindowHeight * 0.62));
    expect(pickerSheet.props.accessibilityState.expanded).toBe(true);
    await act(async () => start.props.onPress());
    expect(mockStartSession).toHaveBeenCalledWith(expect.objectContaining({ focusMin: 25 }), null);
    await act(async () => tree.unmount());
  });

  describe('태스크 상세 카테고리 잠금', () => {
    const base = {
      taskId: 'task-cat', title: '카테고리', description: '', deadline: null, startTime: null,
      estimatedMinutes: null, category: 'OTHER', userPriorityScore: null, aiPriorityScore: 0.5,
      isLocked: false, stickerCode: null, parentTaskId: null, routineId: null,
    };
    const open = async (overrides) => {
      const ref = React.createRef();
      const tree = await render(<TaskDetailSheet ref={ref} />);
      await act(async () => ref.current.present({ ...base, ...overrides }));
      return tree;
    };
    const allText = (tree) => tree.root.findAll((n) => n.type === Text).map((n) => [].concat(n.props.children).join(''));

    it('루틴 태스크는 카테고리 칩 없이 읽기 전용으로 보이고 category를 보내지 않는다', async () => {
      const tree = await open({ routineId: 'r1', category: 'HEALTH' });
      const texts = allText(tree);
      expect(texts).toContain('루틴 태스크의 카테고리는 루틴에서 바꿀 수 있어요.');
      expect(texts.some((t) => t.includes('건강'))).toBe(true);
      expect(tree.root.findAll((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '업무')).toHaveLength(0);
      await act(async () => control(tree, '저장').props.onPress());
      expect(mockPatchTask.mock.calls[0][1]).not.toHaveProperty('category');
      await act(async () => tree.unmount());
    });

    it('일반 태스크는 category를 보낸다', async () => {
      const tree = await open({ category: 'STUDY' });
      await act(async () => control(tree, '저장').props.onPress());
      expect(mockPatchTask.mock.calls[0][1].category).toBe('STUDY');
      await act(async () => tree.unmount());
    });

    it('레거시 ROUTINE 일반 태스크는 OTHER로 바꿔 보내지 않는다', async () => {
      const tree = await open({ category: 'ROUTINE' });
      await act(async () => control(tree, '저장').props.onPress());
      expect(mockPatchTask.mock.calls[0][1]).not.toHaveProperty('category');
      await act(async () => tree.unmount());
    });
  });
});

// 홈·탭바·＋에서 닿는 시트 — 열린 동안 하드웨어 뒤로가기는 화면(앱)을 떠나지 않고 시트를 닫는다(Task 14 이월 g)
describe('하드웨어 뒤로가기는 열린 시트를 먼저 닫는다', () => {
  const settings = { focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, setsTarget: 4 };
  it.each([
    ['태스크 추가(＋)', (ref) => <AddTaskSheet ref={ref} />],
    ['집중할 태스크 선택(뽀모도로)', (ref) => <TaskPickerSheet ref={ref} onPick={jest.fn()} />],
    ['타이머 설정(뽀모도로)', (ref) => <PomodoroSettingsSheet ref={ref} initial={settings} onApply={jest.fn()} />],
  ])('%s — 콜백 ref로 열고, 열린 동안만 뒤로가기를 가로채 dismiss한다', async (_name, element) => {
    const { BackHandler } = require('react-native');
    const handlers = [];
    const remove = jest.fn();
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      handlers.push({ event, handler });
      return { remove };
    });
    let handle = null;
    const tree = await render(element((instance) => { handle = instance; }));
    expect(handlers).toHaveLength(0);

    await act(async () => handle.present());
    expect(handlers.map((h) => h.event)).toEqual(['hardwareBackPress']);
    let consumed;
    await act(async () => { consumed = handlers[0].handler(); });
    expect(consumed).toBe(true);
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ testID: 'bottom-sheet-modal' }).props.accessibilityState.expanded).toBe(false);
    await act(async () => tree.unmount());
    spy.mockRestore();
  });

  it.each([
    ['활동 시간(루틴)', async (tree) => { await act(async () => control(tree, '변경').props.onPress()); }, () => <ActiveHoursCard />],
    ['상위 아이디어 선택(아이디어 편집)', async (tree) => {
      mockQueryData = [];
      const parent = tree.root.find((node) => node.props.accessibilityRole === 'button'
        && node.props.accessibilityLabel?.startsWith('상위:'));
      await act(async () => parent.props.onPress());
    }, () => <IdeaEditScreen />],
  ])('%s — 버튼으로 열고, 열린 동안만 뒤로가기를 가로채 dismiss한다', async (_name, open, element) => {
    const { BackHandler } = require('react-native');
    const handlers = [];
    const remove = jest.fn();
    mockDismiss.mockClear();
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      handlers.push({ event, handler });
      return { remove };
    });
    const tree = await render(element());
    expect(handlers).toHaveLength(0);

    await open(tree);
    expect(handlers.map((h) => h.event)).toEqual(['hardwareBackPress']);
    let consumed;
    await act(async () => { consumed = handlers[0].handler(); });
    expect(consumed).toBe(true);
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
    spy.mockRestore();
  });
});
