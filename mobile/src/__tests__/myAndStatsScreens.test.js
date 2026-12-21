const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Image, Linking, StyleSheet, Text, TextInput } = require('react-native');

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockInvalidateQueries = jest.fn();
const mockToast = { show: jest.fn(), error: jest.fn() };
const mockPatchProfile = jest.fn();
const mockPatchTask = jest.fn();
const mockEquipItem = jest.fn();
const mockUnequipSlot = jest.fn();
const mockSaveSettingsMutate = jest.fn();

let mockAuthMe;
let mockProfileQuery;
let mockOverdueQuery;
let mockAchievementsQuery;
let mockStatsQuery;
let mockRoutineStatsQuery;
let mockOwnedStickersQuery;
let mockSettingsData;
let lastRoutinePeriod = '30d';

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

jest.mock('@gorhom/bottom-sheet', () => {
  const { TextInput } = require('react-native');
  return { BottomSheetTextInput: TextInput };
});

jest.mock('expo-router', () => ({
  router: {
    push: (...args) => mockPush(...args),
    back: (...args) => mockBack(...args),
  },
  useFocusEffect: () => {},
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 12, right: 0, bottom: 16, left: 0 }),
}));

jest.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ me: mockAuthMe, loading: false, refresh: mockRefresh }),
}));

jest.mock('../widget/mirror', () => ({ mirrorTheme: jest.fn() }));

jest.mock('../components/common/ToastProvider', () => ({
  useToast: () => mockToast,
}));

jest.mock('../api/profile', () => ({
  fetchProfile: jest.fn(),
  patchProfile: (...args) => mockPatchProfile(...args),
  fetchOverdueTasks: jest.fn(),
  fetchStats: jest.fn(),
  fetchRoutineStats: jest.fn(),
  fetchAchievements: jest.fn(),
}));

jest.mock('../api/tasks', () => ({
  patchTask: (...args) => mockPatchTask(...args),
}));

jest.mock('../api/shop', () => ({
  equipItem: (...args) => mockEquipItem(...args),
  unequipSlot: (...args) => mockUnequipSlot(...args),
  fetchOwnedStickers: jest.fn(),
}));

jest.mock('../api/client', () => ({
  getApiErrorMessage: (e, fallback) => e?.message ?? fallback,
}));

jest.mock('../query/hooks', () => ({
  useAiUsage: () => ({ data: { used: 15, limit: 100, remaining: 85, resetAt: '' } }),
  useMyAchievements: () => mockAchievementsQuery,
}));

jest.mock('../query/routineHooks', () => ({
  useUserSettings: () => ({ data: mockSettingsData }),
  useSaveSettings: () => ({ mutate: (...args) => mockSaveSettingsMutate(...args) }),
}));

jest.mock('@tanstack/react-query', () => ({
  keepPreviousData: Symbol('keepPreviousData'),
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
  useQuery: ({ queryKey }) => {
    const key0 = Array.isArray(queryKey) ? queryKey[0] : queryKey;
    const key1 = Array.isArray(queryKey) ? queryKey[1] : undefined;
    if (key0 === 'me-profile') return mockProfileQuery;
    if (key0 === 'tasks-overdue') return mockOverdueQuery;
    if (key0 === 'me-stats') return mockStatsQuery;
    if (key0 === 'me-routine-stats') {
      lastRoutinePeriod = key1;
      return mockRoutineStatsQuery;
    }
    if (key0 === 'shop-catalog' && key1 === 'owned-stickers') return mockOwnedStickersQuery;
    return { data: undefined, isLoading: false, isPending: false, isError: false, refetch: jest.fn() };
  },
}));

const { ThemeProvider } = require('../theme/ThemeProvider');
const { palettes } = require('../theme/tokens');
const { StickerTray } = require('../components/task/StickerTray');
const { STICKER_SPRITES } = require('../tasks/stickers');
const { STICKER_NAMES } = require('../tasks/constants');
const { PLANET_SPRITES, spriteFor } = require('../shop/spriteRegistry');
const PixelDots = require('../components/common/PixelDots').default;
const PixelTile = require('../components/common/PixelTile').default;
const { buttonInset, visibleInset, visibleRowGap } = require('../test/frameGap');
const { flowHeight } = require('../test/rowPitch');
const MyScreen = require('../../app/(tabs)/my').default;
const AchievementsScreen = require('../../app/achievements').default;
const StatsScreen = require('../../app/stats').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

async function renderWithTheme(element) {
  let tree;
  await act(async () => {
    tree = create(<ThemeProvider>{element}</ThemeProvider>);
    await Promise.resolve();
  });
  return tree;
}

function allText(tree) {
  return tree.root
    .findAllByType(Text)
    .map((n) => [n.props.children].flat(Infinity).filter((c) => typeof c === 'string' || typeof c === 'number').join(''));
}

function hasText(tree, needle) {
  return allText(tree).some((t) => t.includes(needle));
}

function findButton(tree, label) {
  return tree.root.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label);
}

// 오류 안내 줄 → [다시 시도] 보이는 간격 = 안내 아래 여백 + 오류 상자 gap + 버튼 안쪽
function retryGapBelowNote(tree) {
  const retry = findButton(tree, '다시 시도');
  const box = retry.parent.parent;
  const note = box.findAll((n) => n.type === Text && [].concat(n.props.children).join('') === '연결을 확인한 뒤 다시 시도해 주세요.')[0];
  return StyleSheet.flatten(note.props.style).marginBottom + StyleSheet.flatten(box.props.style).gap + buttonInset(retry);
}

const SAMPLE_ACHIEVEMENTS = {
  achievedCount: 2,
  totalCount: 12,
  newlyAchieved: [],
  items: [
    {
      code: 'task.done_500',
      title: '할 일 500개 완료',
      icon: 'target',
      current: 120,
      target: 500,
      unit: '',
      achieved: false,
      achievedAt: null,
      rewardItemCode: 'planet.ach.aurora',
      rewardItemName: '오로라 행성',
      rewardSlot: 'PLANET',
    },
    {
      code: 'task.first',
      title: '첫 할 일 완료',
      icon: 'sprout',
      current: 1,
      target: 1,
      unit: '',
      achieved: true,
      achievedAt: '2026-12-09T09:00:00',
      rewardItemCode: 'sticker.ach.sprout',
      rewardItemName: '새싹 배지',
      rewardSlot: 'STICKER',
    },
    {
      code: 'streak.30',
      title: '30일 연속 완료',
      icon: 'calendar',
      current: 30,
      target: 30,
      unit: '',
      achieved: true,
      achievedAt: '2026-12-10T10:00:00',
      rewardCode: 'planet.ach.comet',
      rewardName: '혜성 행성',
      rewardSlot: 'PLANET',
    },
  ],
};

const SAMPLE_OVERDUE = [
  {
    taskId: 't-1',
    title: '세금 납부',
    category: 'CHORE',
    deadline: '2026-12-10T18:00:00',
    estimatedMinutes: 15,
  },
];

const SAMPLE_STATS = {
  totalDone: 42,
  totalTodo: 5,
  totalInProgress: 1,
  categoryBreakdown: { WORK: 20, STUDY: 10, ROUTINE: 99, HEALTH: 12 },
  streak: 7,
  heatmap: {
    '2026-12-12': 1,
    '2026-12-13': 3,
    '2026-12-14': 2,
  },
  brainDumpCount: 8,
  ideaCount: 15,
  pomodoroTotalMinutes: 125,
  pomodoroTotalSessions: 5,
  coinBalance: 320,
};

const SAMPLE_ROUTINE_STATS = {
  totalCompleted: 30,
  periodSuccessRate: 0.75,
  routines: [
    { routineId: 'r-1', name: '아침 스트레칭', category: 'HEALTH', enabled: true, succeeded: 15, counted: 20, successRate: 0.75 },
    { routineId: 'r-2', name: '일기 쓰기', category: null, enabled: false, succeeded: 0, counted: 0, successRate: null },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  lastRoutinePeriod = '30d';
  mockAuthMe = {
    email: 'user@example.com',
    name: '민수',
    picture: null,
    coins: 320,
    isAdmin: false,
    equipments: {},
  };
  mockProfileQuery = {
    data: { email: 'user@example.com', nickname: '민수', picture: null, bio: null, coinBalance: 320 },
    isLoading: false,
    isError: false,
    refetch: jest.fn(async () => {}),
  };
  mockOverdueQuery = {
    data: SAMPLE_OVERDUE,
    isLoading: false,
    isError: false,
    refetch: jest.fn(async () => {}),
  };
  mockAchievementsQuery = {
    data: SAMPLE_ACHIEVEMENTS,
    isLoading: false,
    isError: false,
    refetch: jest.fn(async () => {}),
  };
  mockStatsQuery = {
    data: SAMPLE_STATS,
    isLoading: false,
    isError: false,
    refetch: jest.fn(async () => {}),
  };
  mockRoutineStatsQuery = {
    data: SAMPLE_ROUTINE_STATS,
    isLoading: false,
    isPending: false,
    isError: false,
    refetch: jest.fn(async () => {}),
  };
  mockOwnedStickersQuery = {
    data: ['sticker.star', 'sticker.ach.sprout', 'sticker.ach.trophy'],
    isLoading: false,
  };
  mockSettingsData = {
    routineStartHour: 9,
    routineEndHour: 22,
    notificationsEnabled: true,
    notificationThresholds: [60],
    briefingEnabled: true,
    aiMemory: '운동 관련 일이 중요해요',
  };
  mockPatchProfile.mockResolvedValue({ email: 'user@example.com', nickname: '민수', picture: null, bio: '새 소개', coinBalance: 320 });
  mockPatchTask.mockResolvedValue({ taskId: 't-1', status: 'DONE', coinsGranted: 5 });
  mockEquipItem.mockResolvedValue(undefined);
  mockUnequipSlot.mockResolvedValue(undefined);
});

describe('MyScreen (mypage_v2 D1·D2·E1)', () => {
  it('앱바 설정 톱니, 유일한 프로필 PixelFrame, 타일 줄, 메뉴 행, 약관 링크 2개를 렌더링하고 레거시 카드를 쓰지 않는다', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const tree = await renderWithTheme(<MyScreen />);


    // 설정 톱니 -> /settings
    act(() => { findButton(tree, '설정').props.onPress(); });
    expect(mockPush).toHaveBeenCalledWith('/settings');

    // 프로필 빈 소개 문구 (권유 문구 제거)
    expect(hasText(tree, '민수')).toBe(true);
    expect(hasText(tree, '자기소개가 없어요')).toBe(true);
    expect(hasText(tree, '한 줄 소개를 남겨보세요')).toBe(false);


    // 하단 약관 링크 2개
    const termsLink = tree.root.find((n) => n.props.accessibilityRole === 'link' && n.props.accessibilityLabel === '서비스 이용약관');
    const privacyLink = tree.root.find((n) => n.props.accessibilityRole === 'link' && n.props.accessibilityLabel === '개인정보처리방침');
    act(() => { termsLink.props.onPress(); });
    act(() => { privacyLink.props.onPress(); });
    expect(openSpy).toHaveBeenCalledTimes(2);
    openSpy.mockRestore();
  });

  it('순서: 내 정보 → AI 메모리 → 타일 → 기한 지난 할 일 → 메뉴 → 약관', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    const labels = allText(tree);
    const order = ['민수', 'AI 메모리', '통계', '업적', '상점', '기한 지난 할 일', '공지사항', '도움말', '문의하기', '서비스 이용약관'];
    const idx = order.map((l) => labels.indexOf(l));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((x, y) => x - y)).toEqual(idx);

    const ids = ['my-profile-card', 'my-tiles', 'overdue-row-t-1', 'my-menu'];
    const all = tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID);
    const pos = ids.map((id) => all.findIndex((n) => n.props.testID === id));
    expect(pos.every((i) => i >= 0)).toBe(true);
    expect([...pos].sort((x, y) => x - y)).toEqual(pos);
  });

  it('업적 타일 값은 3 / 12, 실패·로딩이면 —', async () => {
    mockAchievementsQuery = { ...mockAchievementsQuery, data: { ...SAMPLE_ACHIEVEMENTS, achievedCount: 3 } };
    const tree = await renderWithTheme(<MyScreen />);
    expect(hasText(tree, '3 / 12')).toBe(true);
    act(() => { findButton(tree, '업적, 3 / 12').props.onPress(); });
    expect(mockPush).toHaveBeenCalledWith('/achievements');

    mockAchievementsQuery = { ...mockAchievementsQuery, data: undefined, isError: true };
    const treeErr = await renderWithTheme(<MyScreen />);
    expect(findButton(treeErr, '업적, —')).toBeTruthy();
    mockAchievementsQuery = { ...mockAchievementsQuery, data: undefined, isError: false, isLoading: true };
    const treeLoading = await renderWithTheme(<MyScreen />);
    expect(findButton(treeLoading, '업적, —')).toBeTruthy();
  });

  it('통계·상점 타일이 값을 보이고 각 경로로 이동한다', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    expect(hasText(tree, '기록 보기')).toBe(true);
    expect(hasText(tree, '320 코인')).toBe(true);
    act(() => { findButton(tree, '통계, 기록 보기').props.onPress(); });
    expect(mockPush).toHaveBeenCalledWith('/stats');
    act(() => { findButton(tree, '상점, 320 코인').props.onPress(); });
    expect(mockPush).toHaveBeenCalledWith('/shop');
    // 시안 my-band-tap-e1: 말 값은 본문 글꼴, 숫자 값은 DungGeunMo
    const tiles = tree.root.findAllByType(PixelTile);
    expect(tiles.map((t) => !!t.props.numeric)).toEqual([false, true, true]);
    // 시안 .ta: 타일 사이 보이는 간격 8, 양 끝 보이는 가장자리는 본문 16 선
    const row = tree.root.findByProps({ testID: 'my-tiles' });
    const cells = row.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.type !== 'string'
      && !(n.parent && n.parent.props.accessibilityRole === 'button'));
    const gap = StyleSheet.flatten(row.props.style).gap;
    expect(visibleRowGap(cells[0], cells[1], gap)).toBe(8);
    expect(visibleRowGap(cells[1], cells[2], gap)).toBe(8);
    expect(visibleInset(cells[0], 'Left')).toBe(0);
    expect(visibleInset(cells[2], 'Right')).toBe(0);
    // 프로필 상자도 테두리 2를 여백 2 안에 들여 보이는 가장자리를 타일과 같은 16 선에 둔다
    const profile = tree.root.findByProps({ testID: 'my-profile-card' });
    expect(visibleInset(profile, 'Left')).toBe(0);
    expect(visibleInset(profile, 'Right')).toBe(0);
  });

  it('공지사항·도움말·문의하기 행이 각 경로로 이동하고 행 높이는 48이다', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    for (const [label, href] of [['공지사항', '/notices'], ['도움말', '/help'], ['문의하기', '/inquiry']]) {
      const row = findButton(tree, label);
      expect(StyleSheet.flatten(row.props.style({ pressed: false })).minHeight).toBe(48);
      act(() => { row.props.onPress(); });
      expect(mockPush).toHaveBeenCalledWith(href);
    }
  });

  it('타일 줄과 메뉴 안·사이에 PixelDots가 없다', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    for (const id of ['my-tiles', 'my-menu']) {
      expect(tree.root.findByProps({ testID: id }).findAllByType(PixelDots)).toHaveLength(0);
    }
    // 남은 점선은 프로필 상자 안 한 줄뿐이다(기한 지난 할 일 1개)
    expect(tree.root.findAllByType(PixelDots)).toHaveLength(1);
  });

  it('자기소개 인라인 비제어 PixelField로 저장하고 담백한 토스트를 띄운다', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    act(() => { findButton(tree, '자기소개 수정').props.onPress(); });

    const input = tree.root.findByType(TextInput);
    expect(input.props.value).toBeUndefined();
    expect(input.props.maxLength).toBe(500);
    act(() => { input.props.onChangeText('꾸준히 기록해요'); });

    // [취소][저장]의 보이는 간격 8(웹 확인창 줄과 같다), 저장의 보이는 오른쪽 끝은 상자 안쪽 16 선
    const cancel = findButton(tree, '취소');
    const save = findButton(tree, '저장');
    expect(visibleRowGap(cancel, save, StyleSheet.flatten(cancel.parent.parent.props.style).gap)).toBe(8);
    expect(visibleInset(save, 'Right')).toBe(0);

    await act(async () => {
      await findButton(tree, '저장').props.onPress();
    });
    expect(mockPatchProfile).toHaveBeenCalledWith({ bio: '꾸준히 기록해요' });
    expect(mockToast.show).toHaveBeenCalledWith('자기소개를 저장했어요.');
  });

  it('업적 진행 중(20칸 본문색 막대)과 이룬 업적(전용 행성 장착/해제)을 표시한다', async () => {
    const tree = await renderWithTheme(<AchievementsScreen />);
    expect(hasText(tree, '업적')).toBe(true);
    expect(hasText(tree, '2 / 12')).toBe(true);
    expect(hasText(tree, '업적을 이루면 상점에서 살 수 없는 꾸미기를 하나씩 받아요.')).toBe(true);
    expect(hasText(tree, '진행 중')).toBe(true);
    expect(hasText(tree, '120 / 500')).toBe(true);
    expect(hasText(tree, '이룬 업적')).toBe(true);
    expect(hasText(tree, '12/9 달성')).toBe(true);

    // 진행 중 막대가 빨강(accentFill)이 아니라 본문색(fg) 채움
    const cell0 = tree.root.findByProps({ testID: 'ach-bar-task.done_500-cell-0' });
    expect(StyleSheet.flatten(cell0.props.style).backgroundColor).toBe(palettes.light.fg);

    // 행성 보상 장착 -> 해제 (방어적 rewardCode 필드 포함)
    const equipBtn = findButton(tree, '혜성 행성 장착');
    await act(async () => {
      await equipBtn.props.onPress();
    });
    expect(mockEquipItem).toHaveBeenCalledWith('planet.ach.comet');
    expect(mockRefresh).toHaveBeenCalled();
    expect(mockToast.show).toHaveBeenCalledWith('행성을 장착했어요.');

    const unequipBtn = findButton(tree, '혜성 행성 장착 해제');
    await act(async () => {
      await unequipBtn.props.onPress();
    });
    expect(mockUnequipSlot).toHaveBeenCalledWith('PLANET');
    expect(mockToast.show).toHaveBeenCalledWith('기본 행성으로 되돌렸어요.');
  });

  it('R1: 업적 행(두 줄)은 상자 + 구분선 2 = 56 — 장착 단추의 누르는 48이 행을 키우지 않는다', async () => {
    const tree = await renderWithTheme(<AchievementsScreen />);
    const flat = (n) => StyleSheet.flatten(typeof n.props.style === 'function' ? n.props.style({ pressed: false }) : n.props.style) || {};
    for (const code of ['task.done_500', 'task.first', 'streak.30']) {
      const row = tree.root.findByProps({ testID: `ach-row-${code}` });
      const texts = row.findAllByType(Text);
      const title = texts.find((n) => flat(n).fontSize === 14);
      const main = title.parent;
      const second = texts.filter((n) => n !== title && flat(n).lineHeight && main.findAll((m) => m === n).length)
        .map((n) => flat(n).lineHeight);
      const mainH = flat(title).lineHeight + flat(main).gap + Math.max(...second);
      const equip = row.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.style === 'function');
      const content = Math.max(mainH, 32, ...equip.map((b) => flowHeight(flat(b), 16)));
      expect(flowHeight(flat(row), content) + 2).toBe(56);
      for (const b of equip) expect(flat(b).minHeight).toBeGreaterThanOrEqual(48);
    }
  });

  it('newlyAchieved가 있으면 업적 달성 토스트를 1회만 띄운다', async () => {
    mockAchievementsQuery = {
      ...mockAchievementsQuery,
      data: {
        ...SAMPLE_ACHIEVEMENTS,
        newlyAchieved: [SAMPLE_ACHIEVEMENTS.items[1]],
      },
    };
    const tree = await renderWithTheme(<MyScreen />);
    expect(mockToast.show).toHaveBeenCalledWith('‘첫 할 일 완료’를 이뤘어요 · 전용 꾸미기를 받았어요');
    expect(mockToast.show).toHaveBeenCalledTimes(1);

    // 같은 코드로 재렌더돼도 중복 토스트하지 않는다
    await act(async () => {
      tree.update(<ThemeProvider><MyScreen /></ThemeProvider>);
    });
    expect(mockToast.show).toHaveBeenCalledTimes(1);
  });

  it('기한 지난 할 일 완료 시 담백한 토스트를 띄우고 빈 상태·AI 메모리를 표시한다', async () => {
    const tree = await renderWithTheme(<MyScreen />);
    expect(hasText(tree, '대시보드에서 더 보기')).toBe(false);
    expect(allText(tree).join(' ')).not.toContain('⏰');
    expect(hasText(tree, '집안일 · 15분 소요')).toBe(true);

    const chk = tree.root.find((n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel === '세금 납부 완료');
    await act(async () => {
      chk.props.onPress();
      await Promise.resolve();
    });
    expect(mockPatchTask).toHaveBeenCalledWith('t-1', { status: 'DONE' });
    expect(mockToast.show).toHaveBeenCalledWith('‘세금 납부’ 끝냈어요 +5');

    // AI 메모리 섹션 인라인 편집
    expect(hasText(tree, 'AI 메모리')).toBe(true);
    expect(hasText(tree, 'AI가 기억할 내용')).toBe(false);
    act(() => { findButton(tree, 'AI 메모리 수정').props.onPress(); });
    const memInput = tree.root.findByType(TextInput);
    expect(memInput.props.value).toBeUndefined();
    expect(memInput.props.autoFocus).toBe(true);
    act(() => { memInput.props.onChangeText('오전 집중이 잘 돼요'); });
    const memCancel = findButton(tree, '취소');
    const memSave = findButton(tree, '저장');
    expect(visibleRowGap(memCancel, memSave, StyleSheet.flatten(memCancel.parent.parent.props.style).gap)).toBe(8);
    expect(visibleInset(memSave, 'Right')).toBe(0);
    act(() => { findButton(tree, '저장').props.onPress(); });
    expect(mockSaveSettingsMutate).toHaveBeenCalledWith(
      { aiMemory: '오전 집중이 잘 돼요' },
      expect.any(Object),
    );
  });

  it('긴 메모리는 통계 앞 3줄로 접히고 전체 내용을 다시 볼 수 있다', async () => {
    mockSettingsData.aiMemory = '아침\n점심\n저녁\n밤';
    const tree = await renderWithTheme(<MyScreen />);
    const memory = () => tree.root.findAllByType(Text).find(node => node.props.children === mockSettingsData.aiMemory);
    expect(memory().props.numberOfLines).toBe(3);
    act(() => { findButton(tree, 'AI 메모리 전체 보기').props.onPress(); });
    expect(memory().props.numberOfLines).toBeUndefined();
    act(() => { findButton(tree, 'AI 메모리 접기').props.onPress(); });
    expect(memory().props.numberOfLines).toBe(3);
  });

  it('기한 지난 할 일 빈 상태, 업적 독립 오류, 페이지 오류 상태를 처리한다', async () => {
    mockOverdueQuery = { ...mockOverdueQuery, data: [] };
    mockAchievementsQuery = { ...mockAchievementsQuery, data: undefined, isError: true };
    const tree1 = await renderWithTheme(<MyScreen />);
    expect(hasText(tree1, '기한 지난 할 일이 없어요.')).toBe(true);
    expect(hasText(tree1, '업적을 불러오지 못했어요.')).toBe(true);
    act(() => { findButton(tree1, '업적 다시 시도').props.onPress(); });
    expect(mockAchievementsQuery.refetch).toHaveBeenCalledTimes(1);

    mockProfileQuery = { ...mockProfileQuery, data: undefined, isError: true };
    const tree2 = await renderWithTheme(<MyScreen />);
    expect(hasText(tree2, '마이페이지를 불러오지 못했어요.')).toBe(true);
    act(() => { findButton(tree2, '다시 시도').props.onPress(); });
    expect(mockProfileQuery.refetch).toHaveBeenCalledTimes(1);
    expect(retryGapBelowNote(tree2)).toBe(16);
  });
});

describe('StatsScreen (mypage_v2 F1·F2)', () => {
  it('6개 숫자(형광펜), 0px 히트맵, 카테고리별 완료(학업·루틴 제외 안내), 루틴 기록을 렌더링한다', async () => {
    const tree = await renderWithTheme(<StatsScreen />);

    expect(hasText(tree, '통계')).toBe(true);
    for (const label of ['완료한 할 일', '브레인덤프', '아이디어', '뽀모도로 집중', '연속 달성', '보유 코인']) {
      expect(hasText(tree, label)).toBe(true);
      expect(tree.root.findByProps({ testID: `stat-hl-${label}` })).toBeTruthy();
    }
    expect(hasText(tree, '누적 2시간 5분')).toBe(true);

    // 완료 기록
    expect(hasText(tree, '완료 기록')).toBe(true);
    expect(tree.root.findByProps({ testID: 'heat-total-hl' })).toBeTruthy();

    // 카테고리별 완료 — STUDY는 '학업', ROUTINE은 제외 + 안내 1줄
    expect(hasText(tree, '카테고리별 완료')).toBe(true);
    expect(hasText(tree, '학업')).toBe(true);
    expect(hasText(tree, '학습')).toBe(false);
    expect(hasText(tree, '루틴으로 끝낸 일은 그 루틴의 카테고리로 들어가요.')).toBe(true);
    expect(tree.root.findByProps({ testID: 'category-total-hl' })).toBeTruthy();

    // 루틴 기록 기간 전환
    expect(hasText(tree, '아침 스트레칭')).toBe(true);
    expect(hasText(tree, '20번 중 15번')).toBe(true);
    expect(hasText(tree, '회차 없음')).toBe(true);
    const tabs = tree.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
    act(() => { tabs[1].props.onPress(); });
    expect(lastRoutinePeriod).toBe('all');
  });

  it('루틴 기록만 실패해도 나머지 통계는 유지되고, 전체 통계 실패·새 사용자 상태를 처리한다', async () => {
    mockRoutineStatsQuery = { ...mockRoutineStatsQuery, data: undefined, isError: true };
    const treePartial = await renderWithTheme(<StatsScreen />);
    expect(hasText(treePartial, '완료한 할 일')).toBe(true);
    expect(hasText(treePartial, '루틴 기록을 불러오지 못했어요.')).toBe(true);
    act(() => { findButton(treePartial, '루틴 기록 다시 시도').props.onPress(); });
    expect(mockRoutineStatsQuery.refetch).toHaveBeenCalledTimes(1);

    mockStatsQuery = {
      ...mockStatsQuery,
      data: { ...SAMPLE_STATS, totalDone: 0, categoryBreakdown: {}, heatmap: {} },
    };
    mockRoutineStatsQuery = { ...mockRoutineStatsQuery, isError: false, data: { totalCompleted: 0, periodSuccessRate: null, routines: [] } };
    const treeNew = await renderWithTheme(<StatsScreen />);
    expect(hasText(treeNew, '할 일을 끝내면 여기에 카테고리별로 모여요.')).toBe(true);
    expect(hasText(treeNew, '아직 루틴 기록이 없어요.')).toBe(true);

    mockStatsQuery = { ...mockStatsQuery, data: undefined, isError: true };
    const treeErr = await renderWithTheme(<StatsScreen />);
    expect(hasText(treeErr, '통계를 불러오지 못했어요.')).toBe(true);
    act(() => { findButton(treeErr, '다시 시도').props.onPress(); });
    expect(mockStatsQuery.refetch).toHaveBeenCalledTimes(1);
    expect(retryGapBelowNote(treeErr)).toBe(16);
  });
});

describe('업적 전용 보상 에셋 및 StickerTray 통합', () => {
  it('전용 스티커 8종과 전용 행성 4종이 모두 레지스트리에 등록돼 있다', () => {
    const stickerCodes = [
      'sticker.ach.sprout',
      'sticker.ach.medal',
      'sticker.ach.spark',
      'sticker.ach.cloud',
      'sticker.ach.prism',
      'sticker.ach.tomato',
      'sticker.ach.ribbon',
      'sticker.ach.trophy',
    ];
    for (const code of stickerCodes) {
      expect(STICKER_SPRITES[code]).toBeTruthy();
      expect(STICKER_NAMES[code]).toBeTruthy();
    }

    const planetCodes = [
      'planet.ach.aurora',
      'planet.ach.comet',
      'planet.ach.chrono',
      'planet.ach.crown',
    ];
    for (const code of planetCodes) {
      expect(PLANET_SPRITES[code]).toBeTruthy();
      expect(spriteFor(PLANET_SPRITES, code)).toBe(PLANET_SPRITES[code]);
    }
  });

  it('업적 전용 스티커가 트레이에 보이고 고를 수 있다', async () => {
    const onSelect = jest.fn();
    const tree = await renderWithTheme(<StickerTray current={null} onSelect={onSelect} />);
    expect(hasText(tree, '스티커')).toBe(true);
    expect(tree.root.findAllByType(Image)).toHaveLength(1);
    for (const name of ['새싹 배지', '트로피']) {
      const badge = findButton(tree, '스티커 ' + name);
      expect(badge.findAllByType('Path').length).toBeGreaterThan(0);
    }

    act(() => { findButton(tree, '스티커 새싹 배지').props.onPress(); });
    expect(onSelect).toHaveBeenCalledWith('sticker.ach.sprout');
  });
});
