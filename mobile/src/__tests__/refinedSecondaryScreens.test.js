const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text, View } = require('react-native');

let mockTheme;
let mockRoutineResult;
let mockSettingsResult;
let mockIdeasResult;
const mockMutate = jest.fn();
const mockSaveSettings = jest.fn();
const mockPush = jest.fn();
const mockToastError = jest.fn();
const mockInvalidateQueries = jest.fn();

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
jest.mock('../query/routineHooks', () => ({
  useRoutines: () => mockRoutineResult,
  useToggleRoutine: () => ({ mutate: mockMutate }),
  useUserSettings: () => mockSettingsResult,
  useSaveSettings: () => ({ mutate: mockSaveSettings, isPending: false }),
}));
jest.mock('../api/client', () => ({ getApiErrorMessage: (error) => error.message }));
jest.mock('../components/common/ToastProvider', () => ({ useToast: () => ({ error: mockToastError, show: jest.fn() }) }));
jest.mock('expo-router', () => {
  const React = require('react');
  return { router: { push: mockPush }, Redirect: (props) => React.createElement('Redirect', props) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
  useQuery: () => mockIdeasResult,
}));
jest.mock('../api/ideas', () => ({
  fetchIdeas: jest.fn(),
}));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const RoutineScreen = require('../../app/(tabs)/routine').default;
const { Redirect } = require('expo-router');
const IdeasScreen = require('../../app/(tabs)/ideas').default;
const IdeaDumpScreen = require('../../app/idea-dump').default;
const { flowHeight, linesHeight } = require('../test/rowPitch');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme() {
  mockTheme = { ...composeTheme('light', null, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
}

async function render(element) {
  let tree;
  await act(async () => { tree = create(element); });
  return tree;
}

function pressableStyle(node, pressed = false) {
  return StyleSheet.flatten(node.props.style({ pressed }));
}

function allTexts(tree) {
  return tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
}

beforeEach(() => {
  setTheme();
  mockSettingsResult = {
    data: { routineStartHour: 9, routineEndHour: 22, notificationsEnabled: true, notificationThresholds: [60], briefingEnabled: true },
    isLoading: false,
    isError: false,
    refetch: jest.fn(() => Promise.resolve()),
  };
  mockRoutineResult = {
    data: [{
      routineId: 'routine-1', name: '아주 길어진 한국어 루틴 이름도 한 줄에서 안전하게 잘려야 해요',
      enabled: true, repeatType: 'WEEKLY', daysOfWeek: [1], daysOfMonth: [], monthlyWeekOrdinal: null,
      monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null, routineStartTime: null,
      routineEndTime: null, startDate: '2026-09-12', endDate: null, lastGeneratedDate: null,
      nextRunAt: '2026-09-14T09:00:00', createdAt: '2026-09-12T00:00:00', updatedAt: '2026-09-12T00:00:00', description: null, category: 'HEALTH',
    }],
    isLoading: false,
    isError: false,
    refetch: jest.fn(() => Promise.resolve()),
  };
  mockIdeasResult = {
    data: [],
    isLoading: false,
    isError: false,
    refetch: jest.fn(() => Promise.resolve()),
  };
  mockMutate.mockReset();
  mockSaveSettings.mockReset();
  mockPush.mockReset();
  mockToastError.mockReset();
  mockInvalidateQueries.mockReset();
});

describe('루틴 화면(routine_v2) 도트 목록 표면', () => {
  it('활동 시간 한 줄(E1)과 담백한 빈·오류 상태, 점선 목록·꺼진 루틴 접기를 보여준다', async () => {
    mockRoutineResult.data = [];
    let tree = await render(<RoutineScreen />);
    expect(allTexts(tree).some((t) => t.includes('활동 시간'))).toBe(true);
    expect(allTexts(tree)).toContain('09:00 ~ 22:00');
    expect(allTexts(tree)).toContain('등록된 루틴이 없어요.');
    expect(allTexts(tree).some((t) => t.includes('반복되는 일을 루틴으로'))).toBe(false);
    await act(async () => tree.unmount());

    mockRoutineResult = {
      data: [
        {
          routineId: 'routine-1', name: '아주 길어진 한국어 루틴 이름도 한 줄에서 안전하게 잘려야 해요',
          enabled: true, repeatType: 'WEEKLY', daysOfWeek: [1], daysOfMonth: [], monthlyWeekOrdinal: null,
          monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null, routineStartTime: null,
          routineEndTime: null, startDate: '2026-09-12', endDate: '2026-12-31', lastGeneratedDate: null,
          nextRunAt: '2026-09-14T09:00:00', createdAt: '2026-09-12T00:00:00', updatedAt: '2026-09-12T00:00:00', description: null, category: 'HEALTH',
        },
        {
          routineId: 'routine-off', name: '꺼져 있는 루틴',
          enabled: false, repeatType: 'DAILY', daysOfWeek: [], daysOfMonth: [], monthlyWeekOrdinal: null,
          monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null, routineStartTime: null,
          routineEndTime: null, startDate: '2026-09-12', endDate: null, lastGeneratedDate: null,
          nextRunAt: null, createdAt: '2026-09-12T00:00:00', updatedAt: '2026-09-12T00:00:00', description: null, category: 'WORK',
        },
      ],
      isLoading: false,
      isError: false,
      refetch: jest.fn(() => Promise.resolve()),
    };
    tree = await render(<RoutineScreen />);
    const row = tree.root.find((node) => node.props.accessibilityLabel?.endsWith('편집'));
    const name = row.find((node) => node.props.numberOfLines === 1 && typeof node.props.children === 'string');
    const toggle = tree.root.find((node) => node.props.accessibilityRole === 'switch' && node.props.accessibilityLabel?.endsWith('활성 스위치'));
    const track = toggle.findByProps({ testID: 'pixel-switch-track' });
    expect(StyleSheet.flatten(track.props.style).backgroundColor).toBe(mockTheme.colors.fg);
    const rowStyle = pressableStyle(row);
    expect(rowStyle.paddingVertical).toBe(4);
    const lines = row.findAllByType(Text).map((t) => StyleSheet.flatten(t.props.style).lineHeight);
    expect(2 * rowStyle.paddingVertical + lines.reduce((a, b) => a + b, 0) + 4 * (lines.length - 1)).toBeGreaterThanOrEqual(48);
    expect(pressableStyle(row, true).backgroundColor).toBe(mockTheme.colors.chip);
    expect(name.props.numberOfLines).toBe(1);
    expect(allTexts(tree).some((t) => t.includes('~2026-12-31'))).toBe(true);
    // 꺼진 루틴은 접혀 있다가 누르면 펼쳐진다
    expect(allTexts(tree)).not.toContain('꺼져 있는 루틴');
    const collapse = tree.root.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === '꺼진 루틴 1개');
    await act(async () => collapse.props.onPress());
    expect(allTexts(tree)).toContain('꺼져 있는 루틴');

    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/routine-edit' }));
    await act(async () => tree.unmount());
  });

  it('실제 화면의 루틴 토글 실패는 오류를 알리고 편집 탐색은 유지한다', async () => {
    mockMutate.mockImplementation((_vars, options) => options.onError(new Error('루틴 상태를 바꾸지 못했어요.')));
    const tree = await render(<RoutineScreen />);
    const toggle = tree.root.find((node) => node.props.accessibilityRole === 'switch' && node.props.accessibilityLabel?.endsWith('활성 스위치'));
    const row = tree.root.find((node) => node.props.accessibilityLabel?.endsWith('편집'));

    await act(async () => toggle.props.onPress());
    expect(mockMutate).toHaveBeenCalledWith(
      { routineId: 'routine-1', enabled: false }, expect.objectContaining({ onError: expect.any(Function) }),
    );
    expect(mockToastError).toHaveBeenCalledWith('루틴 상태를 바꾸지 못했어요.');
    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/routine-edit' }));
    await act(async () => tree.unmount());
  });
});

describe('아이디어 탭(idea_v2) 도트 트리 목록과 브레인덤프 입구 제거', () => {
  it('결정 2: 아이디어 탭에 브레인덤프 입구가 없고 담백한 빈 상태와 + 새 아이디어가 있다', async () => {
    const tree = await render(<IdeasScreen />);
    const texts = allTexts(tree);
    expect(texts.some((t) => t.includes('브레인덤프에서 쏟아내기'))).toBe(false);
    expect(texts.some((t) => t.includes('덤프하기로 쏟아내면'))).toBe(false);
    expect(texts).toContain('아직 아이디어가 없어요.');
    const addBtn = tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '+ 새 아이디어');
    await act(async () => addBtn.props.onPress());
    expect(mockPush).toHaveBeenCalledWith('/idea-edit');
    await act(async () => tree.unmount());
  });

  it('깊이 0 행은 하위 유무와 상관없이 card 바탕, 깊이 1 행은 바탕 없음', async () => {
    const base = { content: null, category: 'WORK', pinned: false, convertedAt: null, convertedTaskId: null, stickerCode: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00' };
    mockIdeasResult = {
      data: [
        { ...base, ideaId: 'p1', parentIdeaId: null, title: '상위' },
        { ...base, ideaId: 'p2', parentIdeaId: null, title: '홀로' },
        { ...base, ideaId: 'c1', parentIdeaId: 'p1', title: '하위' },
      ],
      isLoading: false, isError: false, refetch: jest.fn(() => Promise.resolve()),
    };
    const tree = await render(<IdeasScreen />);
    await act(async () => tree.root.find((n) => n.props.accessibilityLabel === '하위 1개 펼치기').props.onPress());
    const bg = (label) => StyleSheet.flatten(tree.root.findByProps({ accessibilityLabel: label }).parent.props.style).backgroundColor;
    expect(bg('상위 열기')).toBe(mockTheme.colors.card);
    expect(bg('홀로 열기')).toBe(mockTheme.colors.card);
    expect(bg('하위 1단계, 하위 열기')).toBeUndefined();
    await act(async () => tree.unmount());
  });

  it('R1: 행 상자 + 자기 구분선 2 = 한 줄 48, 두 줄 56(누르는 48은 ±1 겹침으로 유지)', async () => {
    const base = { content: null, pinned: false, convertedAt: null, convertedTaskId: null, stickerCode: null, createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00' };
    mockIdeasResult = {
      data: [
        { ...base, ideaId: 'p1', parentIdeaId: null, title: '두 줄', category: 'WORK' },
        { ...base, ideaId: 'p2', parentIdeaId: null, title: '한 줄', category: null },
        { ...base, ideaId: 'c1', parentIdeaId: 'p1', title: '하위', category: null },
      ],
      isLoading: false, isError: false, refetch: jest.fn(() => Promise.resolve()),
    };
    const tree = await render(<IdeasScreen />);
    await act(async () => tree.root.find((n) => n.props.accessibilityLabel === '하위 1개 펼치기').props.onPress());
    const pitch = (label) => {
      const main = tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label);
      const style = pressableStyle(main);
      const texts = main.findAllByType(Text);
      const box = flowHeight(style, linesHeight(texts, style.gap));
      // 같은 줄의 펼침 단추·연결선도 행보다 높지 않아야 한다
      for (const sib of main.parent.children.filter((c) => c !== main && typeof c !== 'string')) {
        const sibStyle = typeof sib.props.style === 'function' ? pressableStyle(sib) : StyleSheet.flatten(sib.props.style);
        expect(flowHeight(sibStyle, 0)).toBeLessThanOrEqual(box);
      }
      expect(style.minHeight).toBeGreaterThanOrEqual(48);
      return box + 2;
    };
    expect(pitch('두 줄 열기')).toBe(56);
    expect(pitch('한 줄 열기')).toBe(48);
    expect(pitch('하위 1단계, 하위 열기')).toBe(48);
    await act(async () => tree.unmount());
  });

  it('트리 접기·펼치기와 하위 들여쓰기·연결선, 16px 스티커, 오류 다시 시도를 지원한다', async () => {
    mockIdeasResult = {
      data: [
        {
          ideaId: 'p1', parentIdeaId: null, convertedTaskId: 't1', title: '상위 아이디어',
          content: '첫 줄 설명', category: 'WORK', pinned: true, convertedAt: null,
          createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00', stickerCode: 'sticker.star',
        },
        {
          ideaId: 'c1', parentIdeaId: 'p1', convertedTaskId: null, title: '하위 아이디어',
          content: null, category: 'WORK', pinned: false, convertedAt: null,
          createdAt: '2026-12-01T00:00:00', updatedAt: '2026-12-01T00:00:00', stickerCode: null,
        },
      ],
      isLoading: false,
      isError: false,
      refetch: jest.fn(() => Promise.resolve()),
    };
    const tree = await render(<IdeasScreen />);
    expect(allTexts(tree)).toContain('고정');
    expect(allTexts(tree)).toContain('✓ 태스크');
    expect(allTexts(tree)).not.toContain('하위 아이디어');

    const expand = tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '하위 1개 펼치기');
    await act(async () => expand.props.onPress());
    const branch = tree.root.findAllByType(View).find((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return style?.borderLeftWidth === 2 && style?.borderBottomWidth === 2;
    });
    expect(StyleSheet.flatten(branch.parent.props.style).paddingLeft).toBeGreaterThan(0);
    expect(tree.root.findByProps({ accessibilityLabel: '하위 1단계, 하위 아이디어 열기' })).toBeDefined();
    expect(allTexts(tree)).toContain('하위 아이디어');
    await act(async () => tree.unmount());

    mockIdeasResult = { data: undefined, isLoading: false, isError: true, refetch: jest.fn(() => Promise.resolve()) };
    const errTree = await render(<IdeasScreen />);
    expect(allTexts(errTree)).toContain('아이디어를 불러오지 못했어요.');
    const retry = errTree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '다시 시도');
    await act(async () => retry.props.onPress());
    expect(mockIdeasResult.refetch).toHaveBeenCalledTimes(1);
    await act(async () => errTree.unmount());
  });

  it('idea-dump는_brain-dump로_넘긴다', async () => {
    const tree = await render(<IdeaDumpScreen />);
    expect(tree.root.findByType(Redirect).props.href).toBe('/brain-dump');
    await act(async () => tree.unmount());
  });
});
