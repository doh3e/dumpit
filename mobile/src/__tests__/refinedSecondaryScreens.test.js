const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text } = require('react-native');

let mockTheme;
let mockRoutineResult;
const mockMutate = jest.fn();
const mockPush = jest.fn();
const mockToastError = jest.fn();
const mockExtractIdeas = jest.fn();
const mockConfirmExtract = jest.fn();
const mockInvalidateAfterAi = jest.fn();
const mockInvalidateQueries = jest.fn();

jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../query/routineHooks', () => ({
  useRoutines: () => mockRoutineResult,
  useToggleRoutine: () => ({ mutate: mockMutate }),
}));
jest.mock('../api/client', () => ({ getApiErrorMessage: (error) => error.message }));
jest.mock('../components/retro/ToastProvider', () => ({ useToast: () => ({ error: mockToastError, show: jest.fn() }) }));
jest.mock('expo-router', () => {
  const React = require('react');
  return { router: { push: mockPush }, Redirect: (props) => React.createElement('Redirect', props) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(),
}));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
  useQuery: () => ({ data: [], refetch: jest.fn(() => Promise.resolve()) }),
}));
jest.mock('../api/ideas', () => ({
  fetchIdeas: jest.fn(),
  extractIdeas: (...args) => mockExtractIdeas(...args),
  confirmExtract: (...args) => mockConfirmExtract(...args),
}));
jest.mock('../query/hooks', () => ({
  useAiUsage: () => ({ data: { used: 0, limit: 100, remaining: 100, resetAt: '2026-09-13T00:00:00' } }),
  invalidateAfterAi: (...args) => mockInvalidateAfterAi(...args),
}));

const { composeTheme } = require('../theme/compose');
const { resolveFonts } = require('../theme/typography');
const { RetroButton } = require('../components/retro/RetroButton');
const { RetroCard } = require('../components/retro/RetroCard');
const AsyncStorage = require('@react-native-async-storage/async-storage');
const RoutineScreen = require('../../app/(tabs)/routine').default;
const { Redirect } = require('expo-router');
const IdeasScreen = require('../../app/(tabs)/ideas').default;
const IdeaDumpScreen = require('../../app/idea-dump').default;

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

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
  return { promise, resolve, reject };
}

function control(tree, label) {
  return tree.root.find(
    (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label,
  );
}

beforeEach(() => {
  setTheme();
  mockRoutineResult = { data: [{
    routineId: 'routine-1', name: '아주 길어진 한국어 루틴 이름도 한 줄에서 안전하게 잘려야 해요',
    enabled: true, repeatType: 'WEEKLY', daysOfWeek: [1], daysOfMonth: [], monthlyWeekOrdinal: null,
    monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null, routineStartTime: null,
    routineEndTime: null, startDate: '2026-09-12', endDate: null, lastGeneratedDate: null,
    nextRunAt: null, createdAt: '2026-09-12T00:00:00', updatedAt: '2026-09-12T00:00:00', description: null, category: 'HEALTH',
  }], refetch: jest.fn(() => Promise.resolve()) };
  mockMutate.mockReset();
  mockPush.mockReset();
  mockToastError.mockReset();
  mockExtractIdeas.mockReset();
  mockConfirmExtract.mockReset();
  mockInvalidateAfterAi.mockReset();
  mockInvalidateQueries.mockReset();
  AsyncStorage.getItem.mockResolvedValue('');
  AsyncStorage.setItem.mockResolvedValue();
  AsyncStorage.removeItem.mockResolvedValue();
});

describe('루틴 화면의 refined 목록 표면', () => {
  it('실제 화면 renderer가 빈 목록을 안내하고 긴 한국어 행의 refined 탐색을 전달한다', async () => {
    mockRoutineResult.data = [];
    let tree = await render(<RoutineScreen />);
    expect(tree.root.find((node) => node.type === Text && String(node.props.children).includes('반복되는 일을 루틴으로'))).toBeTruthy();
    await act(async () => tree.unmount());

    mockRoutineResult.data[0] = {
      routineId: 'routine-1', name: '아주 길어진 한국어 루틴 이름도 한 줄에서 안전하게 잘려야 해요',
      enabled: true, repeatType: 'WEEKLY', daysOfWeek: [1], daysOfMonth: [], monthlyWeekOrdinal: null,
      monthlyWeekDay: null, runOnLastDayIfMissing: false, createTime: null, routineStartTime: null,
      routineEndTime: null, startDate: '2026-09-12', endDate: null, lastGeneratedDate: null,
      nextRunAt: null, createdAt: '2026-09-12T00:00:00', updatedAt: '2026-09-12T00:00:00', description: null, category: 'HEALTH',
    };
    tree = await render(<RoutineScreen />);
    const card = tree.root.findByType(RetroCard);
    const createButton = tree.root.findByType(RetroButton);
    const row = tree.root.find((node) => node.props.accessibilityLabel?.endsWith('편집'));
    const name = row.find((node) => node.props.numberOfLines === 1 && typeof node.props.children === 'string');

    expect(card.props.appearance).toBe('refined');
    expect(createButton.props.appearance).toBe('refined');
    expect(pressableStyle(row).minHeight).toBeGreaterThanOrEqual(48);
    expect(pressableStyle(row, true).opacity ?? 1).toBe(1);
    expect(pressableStyle(row, true).backgroundColor).toBe(mockTheme.colors.chip);
    expect(name.props.numberOfLines).toBe(1);
    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/routine-edit' }));
    await act(async () => tree.unmount());
  });

  it('실제 화면의 루틴 토글 실패는 오류를 알리고 편집 탐색은 유지한다', async () => {
    mockMutate.mockImplementation((_vars, options) => options.onError(new Error('루틴 상태를 바꾸지 못했어요.')));
    const tree = await render(<RoutineScreen />);
    const toggle = tree.root.find((node) => node.props.accessibilityLabel?.endsWith('활성 스위치'));
    const row = tree.root.find((node) => node.props.accessibilityLabel?.endsWith('편집'));

    await act(async () => toggle.props.onValueChange(false));
    expect(mockMutate).toHaveBeenCalledWith(
      { routineId: 'routine-1', enabled: false }, expect.objectContaining({ onError: expect.any(Function) }),
    );
    expect(mockToastError).toHaveBeenCalledWith('루틴 상태를 바꾸지 못했어요.');
    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/routine-edit' }));
    await act(async () => tree.unmount());
  });
});

describe('아이디어 탭의 브레인덤프 입구', () => {
  it('아이디어_탭에_덤프하기가_없고_쏟아내기_줄이_brain-dump로', async () => {
    const tree = await render(<IdeasScreen />);
    expect(tree.root.findAll((n) => n.props.label === '덤프하기')).toHaveLength(0);
    const row = tree.root.find((n) => n.props.accessibilityRole === 'button' && n.findAllByType(Text).some((t) => t.props.children === '브레인덤프에서 쏟아내기') && typeof n.props.style === 'function');
    const style = pressableStyle(row);
    expect(style).toEqual(expect.objectContaining({
      height: 48, paddingLeft: 10, paddingRight: 8, marginTop: 4, marginBottom: 12, backgroundColor: mockTheme.colors.chip,
    }));
    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith('/brain-dump');
    await act(async () => tree.unmount());
  });

  it('idea-dump는_brain-dump로_넘긴다', async () => {
    const tree = await render(<IdeaDumpScreen />);
    expect(tree.root.findByType(Redirect).props.href).toBe('/brain-dump');
    await act(async () => tree.unmount());
  });
});
