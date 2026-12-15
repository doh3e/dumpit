const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Alert, Linking, ScrollView, StyleSheet, Text, View } = require('react-native');

const mockEquipItem = jest.fn();
const mockPurchaseItem = jest.fn();
const mockUnequipSlot = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockRefreshAuth = jest.fn();
const mockRefetchCatalog = jest.fn();
const mockToast = { error: jest.fn(), show: jest.fn() };
const mockDismiss = jest.fn();

let mockCatalog;
let mockCatalogState;
let mockRefreshMe;
let mockHarness;
let mockWindowWidth = 360;
let mockWindowHeight = 800;
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: mockWindowHeight, scale: 1, fontScale: 1 }),
}));

const NO_AUTH_UPDATE = Symbol('NO_AUTH_UPDATE');
const mockAuthContext = React.createContext(null);

jest.mock('../auth/AuthContext', () => ({
  useAuth: () => require('react').useContext(mockAuthContext),
}));
jest.mock('../api/shop', () => ({
  fetchCatalog: jest.fn(),
  equipItem: (...args) => mockEquipItem(...args),
  purchaseItem: (...args) => mockPurchaseItem(...args),
  unequipSlot: (...args) => mockUnequipSlot(...args),
}));
jest.mock('../api/client', () => ({
  getApiErrorMessage: (error, fallback) => error?.message ?? fallback,
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: mockCatalog,
    isLoading: mockCatalogState.isLoading,
    isError: mockCatalogState.isError,
    refetch: mockRefetchCatalog,
  }),
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Modal = React.forwardRef(function Modal({ children, onChange, onDismiss, ...props }, ref) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({
      present: () => { setOpen(true); onChange?.(0); },
      dismiss: () => { setOpen(false); onChange?.(-1); onDismiss?.(); mockDismiss(); },
    }));
    return <View testID="shop-product-sheet" accessibilityState={{ expanded: open }} {...props}>{children}</View>;
  });
  const Scroll = ({ children, ...props }) => <View {...props}>{children}</View>;
  return { BottomSheetModal: Modal, BottomSheetScrollView: Scroll };
});
jest.mock('../components/common/ToastProvider', () => ({
  useToast: () => mockToast,
}));
jest.mock('../widget/mirror', () => ({ mirrorTheme: jest.fn() }));
jest.mock('../components/fx/CelebrationOverlay', () => ({ CelebrationOverlay: () => null }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useFocusEffect: () => {} }));
jest.mock('../components/settings/AiMemoryCard', () => ({ AiMemoryCard: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock('../components/shop/PixelSprite', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { PixelSprite: (props) => <View testID="sprite" {...props} /> };
});

const { ConfirmDialogProvider } = require('../components/common/ConfirmDialogProvider');
const { ThemeProvider, useSkinPreview } = require('../theme/ThemeProvider');
const { BG_SKINS, CHROME_SKINS } = require('../theme/skins');
const { composeTheme } = require('../theme/compose');
const { palettes } = require('../theme/tokens');
const { useTheme } = require('../theme/useTheme');
const ShopScreen = require('../../app/shop').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT_A = {
  email: 'a@example.com',
  name: 'A',
  picture: null,
  coins: 100,
  isAdmin: false,
  equipments: { BACKGROUND: 'bg.galaxy', CHROME: 'chrome.wood' },
};

const ACCOUNT_B = {
  ...ACCOUNT_A,
  email: 'b@example.com',
  name: 'B',
  equipments: { BACKGROUND: 'bg.candy', CHROME: 'chrome.candy' },
};

const ITEMS = [
  {
    code: 'bg.galaxy', type: 'THEME', slot: 'BACKGROUND', name: '은하 배경',
    description: '현재 배경', price: 10, tier: 'CONCEPT', owned: true, equipped: true,
  },
  {
    code: 'bg.ocean', type: 'THEME', slot: 'BACKGROUND', name: '바다 배경',
    description: '미리보기 A', price: 20, tier: 'COLOR', owned: true, equipped: false,
  },
  {
    code: 'bg.rose', type: 'THEME', slot: 'BACKGROUND', name: '장미 배경',
    description: '장착 B', price: 25, tier: 'COLOR', owned: true, equipped: false,
  },
  {
    code: 'bg.candy', type: 'THEME', slot: 'BACKGROUND', name: '사탕 배경',
    description: '구매 C', price: 30, tier: 'COLOR', owned: false, equipped: false,
  },
  {
    code: 'chrome.wood', type: 'THEME', slot: 'CHROME', name: '나무 크롬',
    description: '현재 크롬', price: 10, tier: 'CONCEPT', owned: true, equipped: true,
  },
  {
    code: 'chrome.rose', type: 'THEME', slot: 'CHROME', name: '장미 크롬',
    description: '다른 슬롯 미리보기', price: 20, tier: 'COLOR', owned: true, equipped: false,
  },
];

function ThemeProbe() {
  const theme = useTheme();
  const { preview } = useSkinPreview();
  return (
    <Text testID="theme-probe">
      {JSON.stringify({
        preview: preview ?? null,
        bg: theme.colors.bg,
        card: theme.colors.card,
        chromeBg: theme.colors.chromeBg,
        chip: theme.colors.chip,
      })}
    </Text>
  );
}

const Harness = React.forwardRef(function Harness({ initialMe = ACCOUNT_A }, ref) {
  const [me, setMe] = React.useState(initialMe);
  const [showShop, setShowShop] = React.useState(true);
  const refresh = React.useCallback(async () => {
    await mockRefreshAuth();
    if (mockRefreshMe !== NO_AUTH_UPDATE) setMe(mockRefreshMe);
  }, []);

  React.useImperativeHandle(ref, () => ({ setMe, setShowShop }), []);

  return (
    <mockAuthContext.Provider value={{ me, loading: false, refresh }}>
      <ThemeProvider>
        <ConfirmDialogProvider>
          {showShop && <ShopScreen />}
          <ThemeProbe />
        </ConfirmDialogProvider>
      </ThemeProvider>
    </mockAuthContext.Provider>
  );
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

async function renderShop(initialMe = ACCOUNT_A) {
  let tree;
  await act(async () => {
    tree = create(<Harness ref={mockHarness} initialMe={initialMe} />);
  });
  return tree;
}

function button(tree, label) {
  return tree.root.find(
    (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label,
  );
}

function tab(tree, label) {
  return tree.root.find(
    (node) => node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === label,
  );
}

function sheet(tree) {
  return tree.root.findByProps({ testID: 'shop-product-sheet' });
}

function sheetButton(tree, label) {
  return sheet(tree).find(
    (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label,
  );
}

function dialogButton(tree, label) {
  const dialog = tree.root.find((node) => typeof node.type === 'string' && node.props.testID === 'confirm-dialog');
  return dialog.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label);
}

function themeState(tree) {
  return JSON.parse(tree.root.findByProps({ testID: 'theme-probe' }).props.children);
}

async function press(node) {
  await act(async () => node.props.onPress());
}

async function openSheet(tree, itemName) {
  await press(button(tree, itemName));
}

async function preview(tree, itemName) {
  await openSheet(tree, itemName);
  const tryBtn = sheet(tree).find(
    (node) => node.props.accessibilityRole === 'button'
      && (node.props.accessibilityLabel === '화면에 입혀 보기' || node.props.accessibilityLabel === '입혀 보기 해제'),
  );
  await press(tryBtn);
}

async function chooseTab(tree, label) {
  await press(tab(tree, label));
}

async function startAction(tree, itemName, label) {
  await openSheet(tree, itemName);
  await act(async () => {
    void sheetButton(tree, label).props.onPress();
    await Promise.resolve();
  });
}

async function startPurchase(tree, itemName) {
  await openSheet(tree, itemName);
  await press(sheetButton(tree, '구매'));
  expect(Alert.alert).not.toHaveBeenCalled();
  await act(async () => {
    void dialogButton(tree, '구매하기').props.onPress();
    await Promise.resolve();
  });
}

async function unmount(tree) {
  await act(async () => tree.unmount());
}

function allTexts(tree) {
  return tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
}

beforeEach(() => {
  mockCatalog = { coinBalance: 100, items: ITEMS.map((item) => ({ ...item })) };
  mockCatalogState = { isLoading: false, isError: false };
  mockRefreshMe = NO_AUTH_UPDATE;
  mockWindowWidth = 360;
  mockWindowHeight = 800;
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockHarness = React.createRef();
  mockEquipItem.mockReset().mockResolvedValue(undefined);
  mockPurchaseItem.mockReset().mockResolvedValue({ message: 'ok', remainingCoins: 70, equipped: true });
  mockUnequipSlot.mockReset().mockResolvedValue(undefined);
  mockInvalidateQueries.mockReset().mockResolvedValue(undefined);
  mockRefreshAuth.mockReset().mockResolvedValue(undefined);
  mockRefetchCatalog.mockReset().mockResolvedValue(undefined);
  mockDismiss.mockReset();
  mockToast.error.mockReset();
  mockToast.show.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('상점 v2 레이아웃·상태·시트 미리보기', () => {
  it('점선 행 목록과 탭 6종(배경·메뉴·뽀모도로·행성·축하·스티커)을 사용한다', async () => {
    const tree = await renderShop();
    for (const label of ['배경', '메뉴', '뽀모도로', '행성', '축하', '스티커']) {
      expect(StyleSheet.flatten(tab(tree, label).props.style)).toEqual(expect.objectContaining({ minHeight: 48 }));
    }
    expect(tree.root.findAll((n) => n.props.accessibilityRole === 'tab' && n.props.accessibilityLabel === '크롬')).toHaveLength(0);
    expect(tree.root.findAll((n) => n.props.accessibilityRole === 'tab' && n.props.accessibilityLabel === '정거장')).toHaveLength(0);

    // 행을 눌러도 즉시 화면에 입혀지지 않고 상품 시트가 열린다
    await openSheet(tree, '바다 배경');
    expect(themeState(tree).preview).toBeNull();
    expect(sheet(tree).props.accessibilityState.expanded).toBe(true);
    expect(allTexts(tree)).toContain('뽀모도로 스킨이 없으면 뽀모도로도 이 색을 따라가요.');
    await unmount(tree);
  });

  it('획득한 행성·스티커만 각 분류 아래에 두고 판매하지 않는다', async () => {
    mockCatalog.earnedRewards = [
      { code: 'planet.ach.comet', name: '혜성 행성', slot: 'PLANET', achievementTitle: '30일 연속 완료', equipped: false },
      { code: 'sticker.ach.sprout', name: '새싹 배지', slot: 'STICKER', achievementTitle: '첫 할 일 완료', equipped: false },
    ];
    const tree = await renderShop();
    expect(allTexts(tree)).not.toContain('업적으로 획득');
    await chooseTab(tree, '행성');
    expect(allTexts(tree)).toContain('업적으로 획득');
    expect(allTexts(tree)).not.toContain('새싹 배지');
    await openSheet(tree, '혜성 행성');
    expect(allTexts(tree)).toContain('‘30일 연속 완료’ 업적으로 획득');
    expect(sheetButton(tree, '장착하기')).toBeTruthy();
    expect(() => sheetButton(tree, '구매')).toThrow();
    await chooseTab(tree, '스티커');
    await openSheet(tree, '새싹 배지');
    expect(allTexts(tree)).toContain('‘첫 할 일 완료’ 업적으로 획득');
    expect(allTexts(tree)).toContain('할 일·아이디어에서 붙여요.');
    expect(() => sheetButton(tree, '장착하기')).toThrow();
    expect(() => sheetButton(tree, '구매')).toThrow();
    await unmount(tree);
  });

  it('카탈로그 로딩·실패 때는 코인을 비우고 실패 화면에 다시 시도를 표시한다', async () => {
    mockCatalog = undefined;
    mockCatalogState = { isLoading: true, isError: false };
    const loadingTree = await renderShop();
    expect(loadingTree.root.findAll((n) => n.props.accessibilityLabel?.startsWith('코인 '))).toHaveLength(0);
    await unmount(loadingTree);

    mockCatalogState = { isLoading: false, isError: true };
    const errorTree = await renderShop();
    expect(errorTree.root.findAll((n) => n.props.accessibilityLabel?.startsWith('코인 '))).toHaveLength(0);
    expect(allTexts(errorTree)).toContain('상점을 불러오지 못했어요.');
    expect(allTexts(errorTree)).toContain('연결을 확인한 뒤 다시 시도해 주세요.');
    await press(button(errorTree, '다시 시도'));
    expect(mockRefetchCatalog).toHaveBeenCalledTimes(1);
    await unmount(errorTree);
  });

  it('창 크기 변경에도 콘텐츠가 같은 읽기 프레임을 유지하고 미리보기 띠도 폭에 맞춘다', async () => {
    mockInsets = { top: 0, right: 0, bottom: 24, left: 0 };
    const tree = await renderShop();
    await preview(tree, '바다 배경');

    mockWindowWidth = 1200;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));

    const contentScrolls = tree.root.findAllByType(ScrollView);
    const listScroll = contentScrolls[contentScrolls.length - 1];
    expect(StyleSheet.flatten(listScroll.props.contentContainerStyle))
      .toEqual(expect.objectContaining({ paddingLeft: 236, paddingRight: 236 }));

    const strip = tree.root.findByProps({ testID: 'shop-preview-strip' });
    expect(StyleSheet.flatten(strip.props.style)).toEqual(expect.objectContaining({
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingBottom: 34,
    }));
    expect(allTexts(tree).some((t) => t.includes('입혀 보는 중') && t.includes('바다 배경') && t.includes('아직 장착되지 않았어요'))).toBe(true);
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });

    await press(button(tree, '원래대로'));
    expect(themeState(tree).preview).toBeNull();
    await unmount(tree);
  });

  it('preview는 해당 슬롯만 덮고 같은 슬롯 취소는 다른 슬롯 preview를 보존한다', async () => {
    const tree = await renderShop();
    await preview(tree, '바다 배경');

    await act(async () => mockHarness.current.setMe({
      ...ACCOUNT_A,
      equipments: { ...ACCOUNT_A.equipments, CHROME: 'chrome.candy' },
    }));
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });
    expect(themeState(tree).chromeBg).toBe(CHROME_SKINS.candy.light.chromeBg);

    await chooseTab(tree, '메뉴');
    await preview(tree, '장미 크롬');
    await chooseTab(tree, '배경');
    await preview(tree, '바다 배경');

    expect(themeState(tree).preview).toEqual({ CHROME: 'chrome.rose' });
    await unmount(tree);
  });

  it('원래대로, 로그아웃, 상점 이탈은 모든 preview를 실제 장착으로 복원한다', async () => {
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await press(button(tree, '원래대로'));
    expect(themeState(tree).preview).toBeNull();

    await preview(tree, '바다 배경');
    await act(async () => mockHarness.current.setMe(null));
    expect(themeState(tree).preview).toBeNull();
    expect(themeState(tree).bg).toBe(palettes.light.bg);

    await act(async () => mockHarness.current.setMe(ACCOUNT_A));
    await preview(tree, '바다 배경');
    await act(async () => mockHarness.current.setShowShop(false));
    expect(themeState(tree).preview).toBeNull();
    await unmount(tree);
  });

  it('배경 시트 견본은 장착된 뽀모도로 스킨을 유지하고 미장착 시 배경 색을 따른다', async () => {
    const withPomo = await renderShop({
      ...ACCOUNT_A,
      equipments: { BACKGROUND: 'bg.galaxy', POMODORO: 'pomo.candy' },
    });
    await openSheet(withPomo, '바다 배경');
    const pomoNode = withPomo.root.find((n) => n.type === View && n.props.testID === 'preview-dash-pomo');
    const expectedPomo = composeTheme('light', { BACKGROUND: 'bg.ocean', POMODORO: 'pomo.candy' }).pomo.focus;
    expect(StyleSheet.flatten(pomoNode.props.style).backgroundColor).toBe(expectedPomo);
    await unmount(withPomo);

    const withoutPomo = await renderShop({ ...ACCOUNT_A, equipments: {} });
    await openSheet(withoutPomo, '바다 배경');
    const oceanPomoNode = withoutPomo.root.find((n) => n.type === View && n.props.testID === 'preview-dash-pomo');
    expect(StyleSheet.flatten(oceanPomoNode.props.style).backgroundColor).toBe(BG_SKINS.ocean.light.accentFill);
    await unmount(withoutPomo);
  });

  it('뽀모도로 견본은 집중 채움과 진한 휴식선을 보여준다', async () => {
    mockCatalog.items.push({
      code: 'pomo.candy', type: 'THEME', slot: 'POMODORO', name: '사탕 뽀모도로',
      description: '견본', price: 30, tier: 'COLOR', owned: false, equipped: false,
    });
    const tree = await renderShop();
    await chooseTab(tree, '뽀모도로');
    const focus = tree.root.find((n) => n.type === View && n.props.testID === 'pomo-thumb-focus');
    const restLine = tree.root.find((n) => n.type === View && n.props.testID === 'pomo-thumb-restline');
    const { pomo } = composeTheme('light', { POMODORO: 'pomo.candy' });
    expect(StyleSheet.flatten(focus.props.style).backgroundColor).toBe(pomo.focus);
    expect(StyleSheet.flatten(restLine.props.style).backgroundColor).toBe(pomo.restLine);
    expect(pomo.restLine).not.toBe(pomo.rest);
    await unmount(tree);
  });

  it('출처는 아이콘 라이선스 URL만 연결한다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const tree = await renderShop();
    const links = tree.root.findAll((node) => node.type !== View && node.props.accessibilityRole === 'link' && typeof node.props.onPress === 'function');
    expect(links.map((node) => node.props.accessibilityLabel)).toEqual(['아이콘 출처', 'HackerNoon·Streamline 아이콘 출처']);
    await press(links[0]);
    expect(open).toHaveBeenCalledWith('https://dumpit.kr/licenses/icons-essential.txt');
    await press(links[1]);
    expect(open).toHaveBeenCalledWith('https://dumpit.kr/licenses/pixel-icons.txt');
    await unmount(tree);
  });
});

describe('상점 장착 acknowledgement 및 구매 확인창', () => {
  it.each([
    ['장착', '장미 배경', '장착하기', 'bg.rose'],
    ['구매', '사탕 배경', '구매', 'bg.candy'],
    ['해제', '은하 배경', '기본으로', null],
  ])('%s 성공은 refresh의 실제 장착 반영 뒤 성공 슬롯만 지운다', async (kind, itemName, label, expectedCode) => {
    const refreshGate = deferred();
    mockRefreshAuth.mockReturnValue(refreshGate.promise);
    mockRefreshMe = {
      ...ACCOUNT_A,
      equipments: expectedCode
        ? { ...ACCOUNT_A.equipments, BACKGROUND: expectedCode }
        : { CHROME: ACCOUNT_A.equipments.CHROME },
    };
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await chooseTab(tree, '메뉴');
    await preview(tree, '장미 크롬');
    await chooseTab(tree, '배경');

    if (kind === '구매') await startPurchase(tree, itemName);
    else await startAction(tree, itemName, label);

    if (kind === '구매') {
      expect(mockToast.show).toHaveBeenCalledWith('사탕 배경을 샀어요. 바로 장착했어요.');
    }

    expect(themeState(tree).preview).toEqual({
      BACKGROUND: 'bg.ocean',
      CHROME: 'chrome.rose',
    });

    await act(async () => refreshGate.resolve());
    expect(themeState(tree).preview).toEqual({ CHROME: 'chrome.rose' });
    expect(mockRefreshAuth).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  it.each([
    ['장착', '장미 배경', '장착하기', mockEquipItem],
    ['구매', '사탕 배경', '구매', mockPurchaseItem],
    ['해제', '은하 배경', '기본으로', mockUnequipSlot],
  ])('%s API 실패는 preview와 장착 표시를 보존한다', async (kind, itemName, label, apiCall) => {
    apiCall.mockRejectedValueOnce(new Error(`${kind} 실패`));
    const tree = await renderShop();
    await preview(tree, '바다 배경');

    if (kind === '구매') await startPurchase(tree, itemName);
    else await startAction(tree, itemName, label);

    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });
    expect(themeState(tree).bg).toBe(BG_SKINS.ocean.light.bg);
    expect(mockRefreshAuth).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(`${kind} 실패`);
    await unmount(tree);
  });

  it('refresh가 오류를 삼켜 실제 장착을 못 바꾸면 busy만 풀고 preview를 유지한다', async () => {
    mockRefreshMe = NO_AUTH_UPDATE;
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착하기');

    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });
    expect(sheetButton(tree, '장착하기').props.accessibilityState.disabled).toBe(false);
    await unmount(tree);
  });

  it('refresh 대기 중 취소하거나 새 preview를 고르면 오래된 성공이 새 preview를 지우지 않는다', async () => {
    const refreshGate = deferred();
    mockRefreshAuth.mockReturnValue(refreshGate.promise);
    mockRefreshMe = { ...ACCOUNT_A, equipments: { ...ACCOUNT_A.equipments, BACKGROUND: 'bg.rose' } };
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착하기');

    await preview(tree, '바다 배경');
    await preview(tree, '사탕 배경');
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.candy' });

    await act(async () => refreshGate.resolve());
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.candy' });
    await unmount(tree);
  });
});

describe('상점 mutation 경계', () => {
  it('렌더 전 연속 실행과 다른 상품 mutation을 함께 차단한다', async () => {
    const equipGate = deferred();
    mockEquipItem.mockReturnValue(equipGate.promise);
    const tree = await renderShop();
    await openSheet(tree, '장미 배경');
    const equip = sheetButton(tree, '장착하기');

    await act(async () => {
      void equip.props.onPress();
      void equip.props.onPress();
      await Promise.resolve();
    });

    expect(mockEquipItem).toHaveBeenCalledTimes(1);
    await openSheet(tree, '사탕 배경');
    expect(sheetButton(tree, '구매').props.accessibilityState.disabled).toBe(true);
    await act(async () => equipGate.resolve());
    await unmount(tree);
  });

  it('A→B→A 계정 전환 뒤 끝난 이전 mutation은 refresh하거나 새 preview를 지우지 않는다', async () => {
    const equipGate = deferred();
    mockEquipItem.mockReturnValue(equipGate.promise);
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착하기');

    await act(async () => mockHarness.current.setMe(ACCOUNT_B));
    await act(async () => mockHarness.current.setMe(ACCOUNT_A));
    await preview(tree, '사탕 배경');
    await act(async () => equipGate.resolve());

    expect(mockRefreshAuth).not.toHaveBeenCalled();
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.candy' });
    await unmount(tree);
  });

  it('상점이 unmount된 뒤 끝난 mutation은 refresh와 상태 반영을 생략한다', async () => {
    const equipGate = deferred();
    mockEquipItem.mockReturnValue(equipGate.promise);
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착하기');
    await act(async () => mockHarness.current.setShowShop(false));
    expect(themeState(tree).preview).toBeNull();

    await act(async () => equipGate.resolve());
    expect(mockRefreshAuth).not.toHaveBeenCalled();
    expect(themeState(tree).preview).toBeNull();
    await unmount(tree);
  });
});
