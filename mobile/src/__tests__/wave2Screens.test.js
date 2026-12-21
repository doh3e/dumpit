const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ReactNative = require('react-native');
const { AccessibilityInfo, Alert, BackHandler, StyleSheet, Text, TextInput } = ReactNative;

let mockTheme;
let mockParams = {};
let mockRoutinesData = [];
let mockIdeasData = [];
let mockSettingsResult = {
  data: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60], briefingEnabled: true },
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
};
const mockSaveRoutine = jest.fn();
const mockDeleteRoutine = jest.fn();
const mockCreateIdea = jest.fn();
const mockPatchIdea = jest.fn();
const mockDeleteIdea = jest.fn();
const mockConvertIdea = jest.fn();
const mockSetIdeaSticker = jest.fn();
const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();
const mockToast = { show: jest.fn(), error: jest.fn() };
const mockSignOut = jest.fn();

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Modal = React.forwardRef(function Modal({ children, onChange, onDismiss, ...props }, ref) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({
      present: () => { setOpen(true); onChange?.(0); },
      dismiss: () => { setOpen(false); onChange?.(-1); onDismiss?.(); },
    }));
    return <View testID="bottom-sheet-modal" accessibilityState={{ expanded: open }} {...props}>{children}</View>;
  });
  const Scroll = ({ children, ...props }) => <View {...props}>{children}</View>;
  return { BottomSheetModal: Modal, BottomSheetScrollView: Scroll };
});
jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../theme/ThemeProvider', () => ({
  useThemeMode: () => ({ preferencesReady: true, mode: 'system', setMode: jest.fn(async () => {}) }),
  useA11yPrefs: () => ({
    preferencesReady: true,
    contrastMode: 'system',
    setContrastMode: jest.fn(async () => {}),
    boldText: false,
    setBoldText: jest.fn(async () => {}),
  }),
}));
jest.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ me: { email: 'user@example.com' }, signOut: mockSignOut }),
}));
jest.mock('../auth/accountKey', () => ({
  useOptionalAccountKey: () => 'user@example.com',
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-router', () => ({
  router: {
    back: (...args) => mockRouterBack(...args),
    push: (...args) => mockRouterPush(...args),
    replace: (...args) => mockRouterReplace(...args),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }) => {
    if (Array.isArray(queryKey) && String(queryKey[0]).includes('catalog')) {
      return { data: ['sticker.star'], isLoading: false, isError: false, refetch: jest.fn() };
    }
    return { data: mockIdeasData, isLoading: false, isFetching: false, isError: false, refetch: jest.fn() };
  },
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('../query/hooks', () => ({
  useAiUsage: () => ({ data: { remaining: 20 } }),
  invalidateAfterAi: jest.fn(),
}));
jest.mock('../query/routineHooks', () => ({
  useRoutines: () => ({ data: mockRoutinesData, isLoading: false, isFetching: false, isError: false, refetch: jest.fn() }),
  useSaveRoutine: () => ({ mutate: mockSaveRoutine, isPending: false }),
  useDeleteRoutine: () => ({ mutate: mockDeleteRoutine, isPending: false }),
  useUserSettings: () => mockSettingsResult,
  useSaveSettings: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('../api/ideas', () => ({
  fetchIdeas: jest.fn(),
  createIdea: (...args) => mockCreateIdea(...args),
  patchIdea: (...args) => mockPatchIdea(...args),
  deleteIdea: (...args) => mockDeleteIdea(...args),
  convertIdeaToTask: (...args) => mockConvertIdea(...args),
  setIdeaSticker: (...args) => mockSetIdeaSticker(...args),
}));
jest.mock('../api/profile', () => ({ deleteAccount: jest.fn(async () => {}) }));
jest.mock('../components/common/ToastProvider', () => ({ useToast: () => mockToast }));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { ConfirmDialogProvider } = require('../components/common/ConfirmDialogProvider');
const { default: PixelButton } = require('../components/common/PixelButton');
const { resetAllFormDraftsForTest, writeFormDraft } = require('../draft/formDraft');
const RoutineEditScreen = require('../../app/routine-edit').default;
const IdeaViewScreen = require('../../app/idea-view').default;
const IdeaEditScreen = require('../../app/idea-edit').default;
const SettingsScreen = require('../../app/settings').default;
const { NotificationSettingsCard } = require('../components/settings/NotificationSettingsCard');
const { flowHeight, linesHeight } = require('../test/rowPitch');
const { buttonInset } = require('../test/frameGap');

global.IS_REACT_ACT_ENVIRONMENT = true;

async function render(element) {
  let tree;
  await act(async () => {
    tree = create(<ConfirmDialogProvider>{element}</ConfirmDialogProvider>);
  });
  return tree;
}

function button(tree, label) {
  return tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label);
}

function dialogButton(tree, label) {
  const dialog = tree.root.find((n) => typeof n.type === 'string' && n.props.testID === 'confirm-dialog');
  return dialog.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label);
}

function input(tree, label) {
  return tree.root.find((n) => n.type === TextInput && n.props.accessibilityLabel === label);
}

function allTexts(tree) {
  return tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
}

beforeEach(() => {
  mockTheme = { ...composeTheme('light', null, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
  resetAllFormDraftsForTest();
  mockParams = {};
  mockRoutinesData = [];
  mockIdeasData = [];
  mockSettingsResult = {
    data: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60], briefingEnabled: true },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  };
  mockSaveRoutine.mockReset();
  mockDeleteRoutine.mockReset();
  mockCreateIdea.mockReset().mockResolvedValue({ ideaId: 'new-1' });
  mockPatchIdea.mockReset().mockResolvedValue({ ideaId: 'i1' });
  mockDeleteIdea.mockReset().mockResolvedValue(undefined);
  mockConvertIdea.mockReset().mockResolvedValue({ taskId: 't-new' });
  mockSetIdeaSticker.mockReset().mockResolvedValue({ ideaId: 'i1', stickerCode: 'sticker.star' });
  mockRouterBack.mockReset();
  mockRouterPush.mockReset();
  mockRouterReplace.mockReset();
  mockToast.show.mockReset();
  mockToast.error.mockReset();
  mockSignOut.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('루틴 추가·편집(routine_v2) 도트 폼·임시저장·확인창', () => {
  it('임시저장을 복원하고 내용이 있을 때 뒤로가기 닫기 경고를 띄운다', async () => {
    writeFormDraft('user@example.com', 'routine:new', {
      name: '임시저장 루틴', description: '메모', enabled: true, repeatType: 'DAILY',
      daysOfWeek: [], daysOfMonth: [], monthlyWeekOrdinal: 1, monthlyWeekDay: 1,
      runOnLastDayIfMissing: false, hasStartTime: false, startTime: '06:00',
      hasEndTime: false, endTime: '07:00', startDate: '2026-12-14', endDate: '', category: 'WORK',
    });
    const handlers = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => {
      handlers.push(fn);
      return { remove: jest.fn() };
    });

    const tree = await render(<RoutineEditScreen />);
    expect(allTexts(tree)).toContain('임시저장한 내용을 불러왔어요.');
    expect(input(tree, '루틴 이름').props.defaultValue).toBe('임시저장 루틴');
    expect(input(tree, '루틴 이름').props.value).toBeUndefined();

    // 하드웨어 뒤로가기 → 닫기 경고 도트 확인창
    expect(handlers.length).toBeGreaterThan(0);
    await act(async () => { handlers[handlers.length - 1](); });
    expect(allTexts(tree)).toContain('저장하지 않은 내용');
    await act(async () => dialogButton(tree, '닫기').props.onPress());
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();

    await act(async () => tree.unmount());
    spy.mockRestore();
  });

  it('수정 화면의 삭제와 카테고리 변경은 Alert 대신 도트 확인창을 사용한다', async () => {
    mockParams = { routineId: 'r1' };
    mockRoutinesData = [{
      routineId: 'r1', name: '아침 운동', description: null, enabled: true,
      repeatType: 'DAILY', daysOfWeek: [], daysOfMonth: [], monthlyWeekOrdinal: null,
      monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null,
      routineStartTime: null, routineEndTime: null, startDate: '2026-12-01', endDate: null,
      lastGeneratedDate: null, nextRunAt: null, createdAt: '2026-12-01T00:00:00',
      updatedAt: '2026-12-01T00:00:00', category: 'HEALTH',
    }];

    const tree = await render(<RoutineEditScreen />);
    // 저장 → 삭제 세로 보이는 간격 16 = 저장 아래 안쪽 + footer gap + 삭제 위 안쪽(삭제의 받침은 삭제 아래)
    const saveBox = button(tree, '저장');
    const removeBox = button(tree, '삭제');
    const footer = saveBox.parent.parent;
    expect(removeBox.parent.parent).toBe(footer);
    expect(buttonInset(saveBox) + StyleSheet.flatten(footer.props.style).gap + buttonInset(removeBox)).toBe(16);
    await act(async () => button(tree, '업무').props.onPress());
    await act(async () => button(tree, '저장').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(allTexts(tree)).toContain('카테고리 변경');
    await act(async () => dialogButton(tree, '예').props.onPress());
    expect(mockSaveRoutine).toHaveBeenCalledWith(
      expect.objectContaining({
        routineId: 'r1',
        payload: expect.objectContaining({ category: 'WORK', applyCategoryToPast: true }),
      }),
      expect.any(Object),
    );

    // 확인창으로 이어지는 삭제는 글자 링크가 아니라 위험 버튼(스펙 §6.1)
    const remove = tree.root.find((n) => n.type === PixelButton && n.props.label === '삭제');
    expect(remove.props.dangerText).toBe(true);
    expect(remove.props.danger).toBeFalsy();
    await act(async () => button(tree, '삭제').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(allTexts(tree)).toContain('루틴 삭제');
    await act(async () => dialogButton(tree, '삭제').props.onPress());
    expect(mockDeleteRoutine).toHaveBeenCalledWith('r1', expect.any(Object));
    await act(async () => tree.unmount());
  });
});

describe('아이디어 보기·수정(idea_v2) 결정 1 및 임시저장', () => {
  it('보기 화면은 카드 없이 단일 편집·하단 한 줄 동작을 제공하고 Alert 없이 도트 확인창을 쓴다', async () => {
    mockParams = { ideaId: 'i1' };
    mockIdeasData = [
      {
        ideaId: 'i1', parentIdeaId: null, convertedTaskId: null, title: '도트 리디자인',
        content: '메모 본문', category: 'WORK', pinned: true, convertedAt: null,
        createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-14T10:00:00', stickerCode: 'sticker.star',
      },
      {
        ideaId: 'i2', parentIdeaId: 'i1', convertedTaskId: null, title: '하위 항목',
        content: null, category: 'WORK', pinned: false, convertedAt: null,
        createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-14T10:00:00', stickerCode: null,
      },
    ];

    const tree = await render(<IdeaViewScreen />);
    // 편집 버튼은 머리 1개뿐, '아이디어 목록' 버튼 없음
    expect(tree.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '편집')).toHaveLength(1);
    expect(allTexts(tree)).not.toContain('아이디어 목록');
    // 하위가 있으면 삭제 비활성 + 안내
    expect(button(tree, '삭제').props.accessibilityState.disabled).toBe(true);
    expect(tree.root.findAllByType(PixelButton).find((n) => n.props.label === '삭제').props.dangerText).toBe(true);
    const convertBtn = tree.root.findAllByType(PixelButton).find((n) => n.props.label === '태스크로 전환');
    expect(convertBtn.props.secondary).toBe(true);
    expect(convertBtn.props.accessibilityLabel).toBe('태스크로 전환, AI 1점 사용');
    // 번개 → 숫자 4(웹 태스크로 전환·정리하기와 같다)
    const costNum = convertBtn.findAll((n) => n.type === Text && n.props.children === 1)[0];
    expect(StyleSheet.flatten(costNum.parent.props.style).gap).toBe(4);
    expect(allTexts(tree)).toContain('하위 아이디어가 있으면 삭제할 수 없어요.');
    // 보이는 사유를 TalkBack도 삭제 버튼에서 읽는다
    expect(button(tree, '삭제').props.accessibilityHint).toBe('하위 아이디어가 있으면 삭제할 수 없어요.');

    // 태스크로 전환 확인창 → 토스트(느낌표 없음)
    let finish;
    mockConvertIdea.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await act(async () => button(tree, '태스크로 전환, AI 1점 사용').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    await act(async () => dialogButton(tree, '전환').props.onPress());
    expect(mockConvertIdea).toHaveBeenCalledWith('i1');
    expect(button(tree, '전환 중').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await act(async () => finish({}));
    expect(mockToast.show).toHaveBeenCalledWith('태스크로 전환했어요');

    // '스티커' 버튼 대신 제목 옆 슬롯: 누르면 제목 아래 목록이 펼쳐지고, 고르면 접힌다
    expect(tree.root.findAll((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '스티커')).toHaveLength(0);
    const slot = () => button(tree, '부착된 스티커: 별');
    expect(slot().props.accessibilityState.expanded).toBe(false);
    expect(allTexts(tree)).not.toContain('스티커');
    await act(async () => slot().props.onPress());
    expect(slot().props.accessibilityState.expanded).toBe(true);
    expect(allTexts(tree)).toContain('스티커');
    await act(async () => button(tree, '스티커 별').props.onPress());
    expect(mockSetIdeaSticker).toHaveBeenCalledWith('i1', 'sticker.star');
    expect(slot().props.accessibilityState.expanded).toBe(false);
    expect(allTexts(tree)).not.toContain('스티커');

    // 떼기도 고른 뒤처럼 접히고, 사라진 링크 대신 슬롯으로 TalkBack 초점이 돌아온다
    const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {});
    const handle = jest.spyOn(ReactNative, 'findNodeHandle', 'get').mockReturnValue(
      (inst) => (inst?.props?.accessibilityLabel === '부착된 스티커: 별' ? 101 : 999),
    );
    await act(async () => slot().props.onPress());
    await act(async () => button(tree, '스티커 떼기').props.onPress());
    expect(mockSetIdeaSticker).toHaveBeenLastCalledWith('i1', null);
    expect(slot().props.accessibilityState.expanded).toBe(false);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
    expect(focus).toHaveBeenLastCalledWith(101);
    handle.mockRestore();
    focus.mockRestore();

    // 다른 아이디어로 가면 접힌다
    await act(async () => slot().props.onPress());
    await act(async () => button(tree, '하위 항목 열기').props.onPress());
    expect(mockRouterPush).toHaveBeenCalledWith(expect.objectContaining({ params: { ideaId: 'i2' } }));
    expect(slot().props.accessibilityState.expanded).toBe(false);
    await act(async () => slot().props.onPress());
    mockParams = { ideaId: 'i2' };
    await act(async () => tree.update(<ConfirmDialogProvider><IdeaViewScreen /></ConfirmDialogProvider>));
    expect(button(tree, '스티커 붙이기').props.accessibilityState.expanded).toBe(false);
    expect(allTexts(tree)).not.toContain('스티커');
    await act(async () => tree.unmount());

    // 하위가 없는 아이디어는 도트 확인창으로 삭제
    mockParams = { ideaId: 'i2' };
    const leafTree = await render(<IdeaViewScreen />);
    await act(async () => button(leafTree, '삭제').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    await act(async () => dialogButton(leafTree, '삭제').props.onPress());
    expect(mockDeleteIdea).toHaveBeenCalledWith('i2');
    expect(mockRouterReplace).toHaveBeenCalledWith('/ideas');
    await act(async () => leafTree.unmount());
  });

  it('태스크 전환에 실패하면 진행 표시를 닫고 다시 전환할 수 있다', async () => {
    mockParams = { ideaId: 'i1' };
    mockIdeasData = [{ ideaId: 'i1', title: '다시 시도', category: 'WORK', updatedAt: '2026-12-01T00:00:00' }];
    mockConvertIdea.mockRejectedValueOnce(new Error('offline'));
    const tree = await render(<IdeaViewScreen />);
    await act(async () => button(tree, '태스크로 전환, AI 1점 사용').props.onPress());
    await act(async () => dialogButton(tree, '전환').props.onPress());
    expect(mockToast.error).toHaveBeenCalledTimes(1);
    expect(button(tree, '태스크로 전환, AI 1점 사용').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    await act(async () => button(tree, '태스크로 전환, AI 1점 사용').props.onPress());
    await act(async () => dialogButton(tree, '전환').props.onPress());
    expect(mockConvertIdea).toHaveBeenCalledTimes(2);
    expect(mockToast.show).toHaveBeenCalledWith('태스크로 전환했어요');
    await act(async () => tree.unmount());
  });

  it('나중에 고른 상위의 분류를 물려받고 직접 선택한 분류는 유지한다', async () => {
    mockParams = {};
    mockIdeasData = [{ ideaId: 'p', title: '기획', category: 'WORK' }];
    const tree = await render(<IdeaEditScreen />);
    await act(async () => button(tree, '기획').props.onPress());
    expect(button(tree, '업무').props.accessibilityState.selected).toBe(true);
    await act(async () => button(tree, '없음 (최상위)').props.onPress());
    expect(button(tree, '기타').props.accessibilityState.selected).toBe(true);
    await act(async () => button(tree, '학업').props.onPress());
    await act(async () => button(tree, '기획').props.onPress());
    expect(button(tree, '학업').props.accessibilityState.selected).toBe(true);
    await act(async () => tree.unmount());
  });

  it('R1: 하위 아이디어 행은 상자 + 구분선 2 = 48, 누르는 높이 48은 그대로', async () => {
    mockParams = { ideaId: 'i1' };
    const child = { parentIdeaId: 'i1', convertedTaskId: null, content: null, category: 'WORK', convertedAt: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-14T10:00:00', stickerCode: null };
    mockIdeasData = [
      { ideaId: 'i1', parentIdeaId: null, convertedTaskId: null, title: '상위', content: null, category: 'WORK', pinned: false, convertedAt: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-14T10:00:00', stickerCode: null },
      { ...child, ideaId: 'i2', title: '첫 하위', pinned: true },
      { ...child, ideaId: 'i3', title: '둘째 하위', pinned: false },
    ];
    const tree = await render(<IdeaViewScreen />);
    for (const label of ['첫 하위 열기', '둘째 하위 열기']) {
      const row = button(tree, label);
      const style = StyleSheet.flatten(row.props.style({ pressed: false }));
      const title = row.findAllByType(Text).find((n) => n.props.numberOfLines === 1);
      expect(flowHeight(style, linesHeight([title])) + 2).toBe(48);
      expect(style.minHeight).toBeGreaterThanOrEqual(48);
    }
    await act(async () => tree.unmount());
  });

  it('수정 화면은 미지정 칩·중복 전환/삭제/스티커를 빼고 하위 생성 시 상위 카테고리를 물려받는다', async () => {
    mockParams = { parentIdeaId: 'p1' };
    mockIdeasData = [{
      ideaId: 'p1', parentIdeaId: null, convertedTaskId: null, title: '상위 공부',
      content: null, category: 'STUDY', pinned: false, convertedAt: null,
      createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00', stickerCode: null,
    }];

    const tree = await render(<IdeaEditScreen />);
    expect(allTexts(tree)).not.toContain('미지정');
    expect(allTexts(tree)).not.toContain('스티커 (바로 저장돼요)');
    expect(button(tree, '학업').props.accessibilityState.selected).toBe(true);

    await act(async () => input(tree, '아이디어 제목').props.onChangeText('새 하위 제목'));
    await act(async () => button(tree, '뒤로').props.onPress());
    expect(allTexts(tree)).toContain('저장하지 않은 내용');
    await act(async () => dialogButton(tree, '계속 쓰기').props.onPress());
    await act(async () => button(tree, '아이디어 추가').props.onPress());
    expect(mockCreateIdea).toHaveBeenCalledWith(expect.objectContaining({
      title: '새 하위 제목',
      category: 'STUDY',
      parentIdeaId: 'p1',
    }));
    await act(async () => tree.unmount());
  });
});

describe('설정 화면(settings_v2) 도트 묶음·알림 상태·도트 로그아웃 확인창', () => {
  it('활동 시간이 없고 로그아웃이 Alert 없이 도트 확인창으로 동작한다', async () => {
    const tree = await render(<SettingsScreen />);
    expect(allTexts(tree).some((t) => t.includes('활동 시간'))).toBe(false);
    expect(allTexts(tree)).toContain('user@example.com');
    expect(allTexts(tree)).toContain('휴대폰 시스템 설정을 따라요');

    await act(async () => button(tree, '로그아웃').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(allTexts(tree)).toContain('정말 로그아웃할까요?');
    await act(async () => dialogButton(tree, '로그아웃').props.onPress());
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('알림 묶음은 불러오기 실패와 꺼짐 상태를 담백하게 보여준다', async () => {
    mockSettingsResult = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };
    const failTree = await render(<NotificationSettingsCard />);
    expect(allTexts(failTree)).toContain('알림 설정을 불러오지 못했어요.');
    await act(async () => button(failTree, '다시 시도').props.onPress());
    expect(mockSettingsResult.refetch).toHaveBeenCalledTimes(1);
    await act(async () => failTree.unmount());

    mockSettingsResult = {
      data: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: false, notificationThresholds: [], briefingEnabled: false },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    };
    const offTree = await render(<NotificationSettingsCard />);
    expect(allTexts(offTree).some((t) => t.includes('알림이 꺼져 있어요.'))).toBe(true);
    await act(async () => offTree.unmount());
  });
});
