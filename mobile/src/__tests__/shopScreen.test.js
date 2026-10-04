const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Alert, Linking, ScrollView, StyleSheet, Text, View } = require('react-native');

const mockEquipItem = jest.fn();
const mockPurchaseItem = jest.fn();
const mockUnequipSlot = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockRefreshAuth = jest.fn();
const mockToast = { error: jest.fn(), show: jest.fn() };

let mockCatalog;
let mockMyScreen = false;
let mockRefreshMe;
let mockHarness;
let mockWindowWidth = 320;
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
  useQuery: () => ({ data: mockMyScreen ? undefined : mockCatalog, isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));
jest.mock('../components/retro/ToastProvider', () => ({
  useToast: () => mockToast,
}));
jest.mock('../widget/mirror', () => ({ mirrorTheme: jest.fn() }));
jest.mock('../components/fx/CelebrationOverlay', () => ({ CelebrationOverlay: () => null }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useFocusEffect: () => {} }));
jest.mock('../components/settings/AiMemoryCard', () => ({ AiMemoryCard: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

jest.mock('../components/shop/PetVariantSheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { PetVariantSheet: React.forwardRef(function PetVariantSheet(props, ref) {
    React.useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: () => props.onDismiss() }));
    return <View testID="pet-sheet" {...props} />;
  }) };
});
jest.mock('../shop/petSprites', () => ({
  isPetStation: (code) => ['station.cat', 'station.dog', 'station.hamster', 'station.squirrel'].includes(code),
  petSpriteFor: (code, variant, action = 'idle') => code?.startsWith('station.') ? { name: `${code}:${variant ?? 'default'}:${action}`, img: 1 } : undefined,
}));
jest.mock('../components/shop/PixelSprite', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { PixelSprite: (props) => <View testID="sprite" {...props} /> };
});

const { RetroCard } = require('../components/retro/RetroCard');
const { ThemeProvider, useSkinPreview } = require('../theme/ThemeProvider');
const { BG_SKINS, CHROME_SKINS } = require('../theme/skins');
const { palettes } = require('../theme/tokens');
const { useTheme } = require('../theme/useTheme');
const ShopScreen = require('../../app/shop').default;
const MyScreen = require('../../app/(tabs)/my').default;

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
        {showShop && <ShopScreen />}
        <ThemeProbe />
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
    (node) => node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel === label
      && typeof node.props.style === 'function',
  );
}

function itemCard(tree, name) {
  return tree.root.findAllByType(RetroCard).find((card) => (
    card.findAll((node) => node.type === Text && node.props.children === name).length > 0
  ));
}

function itemAction(tree, name, label) {
  return itemCard(tree, name).find(
    (node) => node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel === label
      && typeof node.props.style === 'function',
  );
}

function themeState(tree) {
  return JSON.parse(tree.root.findByProps({ testID: 'theme-probe' }).props.children);
}

async function press(node) {
  await act(async () => node.props.onPress());
}

async function preview(tree, itemName) {
  await press(button(tree, `${itemName} 미리보기`));
}

async function chooseTab(tree, label) {
  await press(button(tree, label));
}

async function startAction(tree, itemName, label) {
  await act(async () => {
    void itemAction(tree, itemName, label).props.onPress();
    await Promise.resolve();
  });
}

async function startPurchase(tree, itemName) {
  await press(itemAction(tree, itemName, '30'));
  const purchase = Alert.alert.mock.calls.at(-1)[2].find((entry) => entry.text === '구매');
  await act(async () => {
    void purchase.onPress();
    await Promise.resolve();
  });
}

async function unmount(tree) {
  await act(async () => tree.unmount());
}

beforeEach(() => {
  mockMyScreen = false;
  mockCatalog = { coinBalance: 100, items: ITEMS.map((item) => ({ ...item })) };
  mockRefreshMe = NO_AUTH_UPDATE;
  mockWindowWidth = 320;
  mockWindowHeight = 800;
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockHarness = React.createRef();
  mockEquipItem.mockReset().mockResolvedValue(undefined);
  mockPurchaseItem.mockReset().mockResolvedValue({ message: 'ok', remainingCoins: 70, equipped: true });
  mockUnequipSlot.mockReset().mockResolvedValue(undefined);
  mockInvalidateQueries.mockReset().mockResolvedValue(undefined);
  mockRefreshAuth.mockReset().mockResolvedValue(undefined);
  mockToast.error.mockReset();
  mockToast.show.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('상점 슬롯 미리보기', () => {
  it('낮은 창에서도 카테고리 행이 축소되지 않고 48dp 조작을 수용한다', async () => {
    const tree = await renderShop();

    mockWindowHeight = 160;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));

    const [tabs] = tree.root.findAllByType(ScrollView);
    expect(StyleSheet.flatten(tabs.props.style)).toEqual(expect.objectContaining({
      flexGrow: 0,
      flexShrink: 0,
    }));
    for (const label of ['배경', '크롬', '뽀모도로', '행성', '정거장', '축하', '스티커']) {
      expect(StyleSheet.flatten(button(tree, label).props.style({ pressed: false })))
        .toEqual(expect.objectContaining({ minHeight: 48 }));
    }
    await unmount(tree);
  });

  it('창 크기 변경에도 카테고리와 콘텐츠만 같은 읽기 프레임을 쓰고 카탈로그를 유지한다', async () => {
    const tree = await renderShop();
    const [tabs, content] = tree.root.findAllByType(ScrollView);
    const originalCards = tree.root.findAllByType(RetroCard).length;

    mockWindowWidth = 1200;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));
    expect(StyleSheet.flatten(tabs.props.contentContainerStyle))
      .toEqual(expect.objectContaining({ paddingLeft: 236, paddingRight: 236 }));
    expect(StyleSheet.flatten(content.props.contentContainerStyle))
      .toEqual(expect.objectContaining({ paddingLeft: 236, paddingRight: 236 }));
    expect(tree.root.findAllByType(RetroCard)).toHaveLength(originalCards);
    expect(button(tree, '배경').props.accessibilityState.selected).toBe(true);

    mockWindowWidth = 600;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));
    expect(StyleSheet.flatten(tabs.props.contentContainerStyle))
      .toEqual(expect.objectContaining({ paddingLeft: 16, paddingRight: 16 }));
    expect(StyleSheet.flatten(content.props.contentContainerStyle))
      .toEqual(expect.objectContaining({ paddingLeft: 16, paddingRight: 16 }));
    await unmount(tree);
  });

  it('미리보기 바는 전체 표면을 유지하고 하나의 내부 행만 읽기 프레임에 맞춘다', async () => {
    mockInsets = { top: 0, right: 0, bottom: 24, left: 0 };
    const tree = await renderShop();
    await preview(tree, '바다 배경');

    mockWindowWidth = 1200;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));

    const previewLabel = tree.root.find(
      (node) => node.type === Text
        && Array.isArray(node.props.children)
        && node.props.children.includes(' 미리보기 중 — 아직 장착되지 않았어요'),
    );
    const previewContent = previewLabel.parent;
    const previewSurface = tree.root.find((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return node.type === View
        && style?.position === 'absolute'
        && style.left === 0
        && style.right === 0
        && style.bottom === 0
        && style.borderTopWidth === 2;
    });
    expect(StyleSheet.flatten(previewContent.props.style)).toEqual(expect.objectContaining({
      flexDirection: 'row',
      paddingLeft: 236,
      paddingRight: 236,
    }));
    expect(StyleSheet.flatten(previewSurface.props.style)).toEqual(expect.objectContaining({
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: themeState(tree).card,
      borderTopWidth: 2,
      paddingBottom: 34,
    }));
    expect(StyleSheet.flatten(previewSurface.props.style).paddingHorizontal).toBeUndefined();
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });
    expect(tree.root.findAll(
      (node) => node.props.accessibilityLabel === '원래대로' && typeof node.props.style === 'function',
    )).toHaveLength(1);

    mockWindowWidth = 320;
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={ACCOUNT_A} />));
    const narrowLabel = tree.root.find(
      (node) => node.type === Text
        && Array.isArray(node.props.children)
        && node.props.children.includes(' 미리보기 중 — 아직 장착되지 않았어요'),
    );
    expect(StyleSheet.flatten(narrowLabel.parent.props.style)).toEqual(expect.objectContaining({
      paddingLeft: 16,
      paddingRight: 16,
    }));
    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });

    await press(button(tree, '원래대로'));
    expect(themeState(tree).preview).toBeNull();
    expect(tree.root.findAll(
      (node) => node.props.accessibilityLabel === '원래대로' && typeof node.props.style === 'function',
    )).toHaveLength(0);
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

    await chooseTab(tree, '크롬');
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
});

describe('상점 장착 acknowledgement', () => {
  it.each([
    ['장착', '장미 배경', '장착', 'bg.rose'],
    ['구매', '사탕 배경', '30', 'bg.candy'],
    ['해제', '은하 배경', '해제', null],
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
    await chooseTab(tree, '크롬');
    await preview(tree, '장미 크롬');
    await chooseTab(tree, '배경');

    if (kind === '구매') await startPurchase(tree, itemName);
    else await startAction(tree, itemName, label);

    expect(themeState(tree).preview).toEqual({
      BACKGROUND: 'bg.ocean',
      CHROME: 'chrome.rose',
    });
    expect(itemAction(tree, kind === '해제' ? '장미 배경' : '은하 배경', kind === '해제' ? '장착' : '해제').props.disabled)
      .toBe(true);

    await act(async () => refreshGate.resolve());
    expect(themeState(tree).preview).toEqual({ CHROME: 'chrome.rose' });
    expect(mockRefreshAuth).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  it.each([
    ['장착', '장미 배경', '장착', mockEquipItem],
    ['구매', '사탕 배경', '30', mockPurchaseItem],
    ['해제', '은하 배경', '해제', mockUnequipSlot],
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
    await startAction(tree, '장미 배경', '장착');

    expect(themeState(tree).preview).toEqual({ BACKGROUND: 'bg.ocean' });
    expect(itemAction(tree, '장미 배경', '장착').props.disabled).toBe(false);
    await unmount(tree);
  });

  it('refresh 대기 중 취소하거나 새 preview를 고르면 오래된 성공이 새 preview를 지우지 않는다', async () => {
    const refreshGate = deferred();
    mockRefreshAuth.mockReturnValue(refreshGate.promise);
    mockRefreshMe = { ...ACCOUNT_A, equipments: { ...ACCOUNT_A.equipments, BACKGROUND: 'bg.rose' } };
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착');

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
    const equip = itemAction(tree, '장미 배경', '장착');

    await act(async () => {
      void equip.props.onPress();
      void equip.props.onPress();
      await Promise.resolve();
    });

    expect(mockEquipItem).toHaveBeenCalledTimes(1);
    expect(itemAction(tree, '사탕 배경', '30').props.disabled).toBe(true);
    await act(async () => equipGate.resolve());
    await unmount(tree);
  });

  it('A→B→A 계정 전환 뒤 끝난 이전 mutation은 refresh하거나 새 preview를 지우지 않는다', async () => {
    const equipGate = deferred();
    mockEquipItem.mockReturnValue(equipGate.promise);
    const tree = await renderShop();
    await preview(tree, '바다 배경');
    await startAction(tree, '장미 배경', '장착');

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
    await startAction(tree, '장미 배경', '장착');
    await act(async () => mockHarness.current.setShowShop(false));
    expect(themeState(tree).preview).toBeNull();

    await act(async () => equipGate.resolve());
    expect(mockRefreshAuth).not.toHaveBeenCalled();
    expect(themeState(tree).preview).toBeNull();
    await unmount(tree);
  });
});

const PET = {
  code: 'station.cat', type: 'THEME', slot: 'STATION', name: '고양이',
  description: '고양이 정거장', price: 1600, tier: 'CONCEPT', owned: true, equipped: true,
  variants: [{ code: 'ginger', name: '치즈 고양이' }, { code: 'black', name: '검정 고양이' }],
  selectedVariant: 'ginger',
};
const PET_ACCOUNT = { ...ACCOUNT_A, equipments: { ...ACCOUNT_A.equipments, STATION: PET.code }, equipmentVariants: { STATION: 'ginger' } };


function petSheet(tree) { return tree.root.findByProps({ testID: 'pet-sheet' }); }
function petCardSprite(tree) { return itemCard(tree, '고양이').findByProps({ testID: 'sprite' }).props.sprite.name; }
async function renderPets(overrides = {}, account = PET_ACCOUNT) {
  mockCatalog = { coinBalance: 3000, items: [{ ...PET, ...overrides }] };
  const tree = await renderShop(account);
  await chooseTab(tree, '정거장');
  return tree;
}
async function selectPet(tree, variant) { await act(async () => petSheet(tree).props.onSelect(variant)); }
async function confirmPet(tree) { await act(async () => { void petSheet(tree).props.onConfirm(); await Promise.resolve(); }); }

describe('동물 외형 선택', () => {
  it('선택은 임시 상태이며 취소하면 저장하거나 테마를 바꾸지 않는다', async () => {
    const tree = await renderPets();
    await preview(tree, '고양이');
    expect(petSheet(tree).props.selectedVariant).toBe('ginger');
    await selectPet(tree, 'black');
    expect(petCardSprite(tree)).toContain(':ginger:');
    await act(async () => petSheet(tree).props.onDismiss());
    expect(mockEquipItem).not.toHaveBeenCalled();
    expect(mockPurchaseItem).not.toHaveBeenCalled();
    expect(themeState(tree).preview).toBeNull();
    await preview(tree, '고양이');
    expect(petSheet(tree).props.selectedVariant).toBe('ginger');
    await unmount(tree);
  });

  it('장착중 외형 변경은 재구매 없이 equip만 호출하고 같은 code의 새 외형을 표시한다', async () => {
    const tree = await renderPets();
    await press(itemAction(tree, '고양이', '외형 변경'));
    await selectPet(tree, 'black');
    await confirmPet(tree);
    expect(mockEquipItem).toHaveBeenCalledWith('station.cat', 'black');
    expect(mockPurchaseItem).not.toHaveBeenCalled();
    expect(petCardSprite(tree)).toContain(':black:');
    expect(mockRefreshAuth).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  it('외형 저장 실패는 저장된 외형을 보존하고 시트에서 다시 시도할 수 있다', async () => {
    mockEquipItem.mockRejectedValueOnce(new Error('장착 실패'));
    const tree = await renderPets();
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await confirmPet(tree);
    expect(petCardSprite(tree)).toContain(':ginger:');
    expect(petSheet(tree).props.selectedVariant).toBe('black');
    expect(petSheet(tree).props.busy).toBe(false);
    expect(mockToast.error).toHaveBeenCalledWith('장착 실패');
    await unmount(tree);
  });

  it('미보유는 외형 선택 확인 뒤 기존 구매 Alert에서 선택값을 전달한다', async () => {
    const tree = await renderPets({ owned: false, equipped: false, selectedVariant: null });
    await press(itemAction(tree, '고양이', '1600'));
    await selectPet(tree, 'black');
    await confirmPet(tree);
    expect(mockPurchaseItem).not.toHaveBeenCalled();
    const purchase = Alert.alert.mock.calls.at(-1)[2].find((entry) => entry.text === '구매');
    await act(async () => purchase.onPress());
    expect(mockPurchaseItem).toHaveBeenCalledWith('station.cat', 'black');
    expect(mockEquipItem).not.toHaveBeenCalled();
    await unmount(tree);
  });

  it('장착중 기존 해제 기능을 유지한다', async () => {
    const tree = await renderPets();
    await press(itemAction(tree, '고양이', '해제'));
    expect(mockUnequipSlot).toHaveBeenCalledWith('STATION');
    await unmount(tree);
  });

  it('카탈로그 외형이 없으면 일치하는 장착 외형을, 없으면 종 기본값을 선택한다', async () => {
    const tree = await renderPets({ selectedVariant: null }, { ...PET_ACCOUNT, equipmentVariants: { STATION: 'black' } });
    await preview(tree, '고양이');
    expect(petSheet(tree).props.selectedVariant).toBe('black');
    await act(async () => petSheet(tree).props.onDismiss());
    await act(async () => mockHarness.current.setMe(ACCOUNT_A));
    await preview(tree, '고양이');
    expect(petSheet(tree).props.selectedVariant).toBe('ginger');
    await unmount(tree);
  });

  it('계정 A→B→A 전환 후 오래된 구매 확인은 요청하지 않는다', async () => {
    const tree = await renderPets({ owned: false, equipped: false });
    await preview(tree, '고양이');
    await confirmPet(tree);
    const purchase = Alert.alert.mock.calls.at(-1)[2].find((entry) => entry.text === '구매');
    await act(async () => mockHarness.current.setMe(ACCOUNT_B));
    await act(async () => mockHarness.current.setMe(PET_ACCOUNT));
    await act(async () => purchase.onPress());
    expect(mockPurchaseItem).not.toHaveBeenCalled();
    await unmount(tree);
  });

  it('계정 변경 중 늦은 저장 응답은 새 계정의 외형과 auth를 바꾸지 않는다', async () => {
    const gate = deferred();
    mockEquipItem.mockReturnValueOnce(gate.promise);
    const tree = await renderPets();
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await confirmPet(tree);
    await act(async () => mockHarness.current.setMe(ACCOUNT_B));
    expect(tree.root.findAllByProps({ testID: 'pet-sheet' })).toHaveLength(0);
    await act(async () => gate.resolve());
    expect(mockRefreshAuth).not.toHaveBeenCalled();
    expect(petCardSprite(tree)).toContain(':ginger:');
    await unmount(tree);
  });

  it('이전 시트 닫힘 이벤트는 빠르게 다시 연 시트의 선택을 지우지 않는다', async () => {
    const tree = await renderPets();
    await preview(tree, '고양이');
    const oldDismiss = petSheet(tree).props.onDismiss;
    await act(async () => oldDismiss());
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await act(async () => oldDismiss());
    expect(petSheet(tree).props.selectedVariant).toBe('black');
    await unmount(tree);
  });

  it.each(['auth 먼저', 'catalog 먼저'])('%s 갱신과 늦은 응답은 성공한 외형을 되돌리지 않는다', async (order) => {
    const tree = await renderPets();
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await confirmPet(tree);
    const nextMe = { ...PET_ACCOUNT, equipmentVariants: { STATION: 'black' } };
    if (order === 'auth 먼저') await act(async () => mockHarness.current.setMe(nextMe));
    else {
      mockCatalog = { ...mockCatalog, items: [{ ...PET, selectedVariant: 'black' }] };
      await act(async () => tree.update(<Harness ref={mockHarness} initialMe={PET_ACCOUNT} />));
    }
    expect(petCardSprite(tree)).toContain(':black:');
    await preview(tree, '고양이');
    expect(petSheet(tree).props.selectedVariant).toBe('black');
    await unmount(tree);
  });

  it('성공 외형을 auth와 catalog가 모두 확인하면 후속 catalog 외형을 표시한다', async () => {
    const tree = await renderPets();
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await confirmPet(tree);
    await act(async () => mockHarness.current.setMe({ ...PET_ACCOUNT, equipmentVariants: { STATION: 'black' } }));
    mockCatalog = { ...mockCatalog, items: [{ ...PET, selectedVariant: 'black' }] };
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={PET_ACCOUNT} />));
    expect(petCardSprite(tree)).toContain(':black:');
    mockCatalog = { ...mockCatalog, items: [{ ...PET, selectedVariant: 'ginger' }] };
    await act(async () => tree.update(<Harness ref={mockHarness} initialMe={PET_ACCOUNT} />));
    expect(petCardSprite(tree)).toContain(':ginger:');
    await unmount(tree);
  });
});


describe('동물 선택 후속 경계', () => {
  it('취소하거나 새로 연 뒤 이전 시트의 늦은 확인은 저장하지 않는다', async () => {
    const tree = await renderPets();
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    const oldConfirm = petSheet(tree).props.onConfirm;
    await act(async () => petSheet(tree).props.onDismiss());
    await act(async () => oldConfirm());
    expect(mockEquipItem).not.toHaveBeenCalled();
    await preview(tree, '고양이');
    await act(async () => oldConfirm());
    expect(mockEquipItem).not.toHaveBeenCalled();
    await unmount(tree);
  });

  it('구매 성공 후 catalog가 늦어도 다시 연 시트는 재구매하지 않는다', async () => {
    const tree = await renderPets({ owned: false, equipped: false });
    await preview(tree, '고양이');
    await selectPet(tree, 'black');
    await confirmPet(tree);
    await act(async () => Alert.alert.mock.calls.at(-1)[2].find((entry) => entry.text === '구매').onPress());
    await preview(tree, '고양이');
    expect(petSheet(tree).props.item.owned).toBe(true);
    await confirmPet(tree);
    expect(mockPurchaseItem).toHaveBeenCalledTimes(1);
    expect(mockEquipItem).toHaveBeenCalledWith('station.cat', 'black');
    await unmount(tree);
  });

  it('토끼와 다람쥐, 구형 catalog의 동물은 외형 없는 기존 구매 요청을 유지한다', async () => {
    const tree = await renderPets({ code: 'station.hamster', name: '토끼', variants: undefined, price: 1000, owned: false, equipped: false });
    await press(itemAction(tree, '토끼', '1000'));
    await act(async () => Alert.alert.mock.calls.at(-1)[2].find((entry) => entry.text === '구매').onPress());
    expect(mockPurchaseItem).toHaveBeenCalledWith('station.hamster');
    expect(tree.root.findAllByProps({ testID: 'pet-sheet' })).toHaveLength(0);
    await unmount(tree);
  });

  it('출처는 배포된 동물과 아이콘 라이선스 URL로 연결한다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const tree = await renderShop();
    for (const [label, url] of [['동물 이미지 출처', 'https://dumpit.kr/licenses/pet-stations.txt'], ['아이콘 출처', 'https://dumpit.kr/licenses/icons-essential.txt']]) {
      const link = tree.root.find((node) => node.type !== View && node.props.accessibilityRole === 'link' && node.props.accessibilityLabel === label && typeof node.props.onPress === 'function');
      await press(link);
      expect(open).toHaveBeenCalledWith(url);
    }
    await unmount(tree);
  });

  it('마이페이지는 같은 상품 code의 auth 외형 변경을 96dp로 복원한다', async () => {
    mockMyScreen = true;
    let tree;
    const renderMy = (variant) => <mockAuthContext.Provider value={{ me: { ...PET_ACCOUNT, equipmentVariants: { STATION: variant } }, refresh: mockRefreshAuth }}><ThemeProvider><MyScreen /></ThemeProvider></mockAuthContext.Provider>;
    await act(async () => { tree = create(renderMy('ginger')); });
    let sprite = tree.root.findByProps({ testID: 'sprite' });
    expect(sprite.props.size).toBe(96);
    expect(sprite.props.sprite.name).toBe('station.cat:ginger:idle');
    await act(async () => tree.update(renderMy('black')));
    sprite = tree.root.findByProps({ testID: 'sprite' });
    expect(sprite.props.sprite.name).toBe('station.cat:black:idle');
    await unmount(tree);
  });
});
