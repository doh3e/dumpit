const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { BackHandler, StyleSheet, View, Text } = require('react-native');
let mockWidth = 320;
let mockHeight = 640;
let mockFontScale = 1;
let mockTheme;
const mockDismiss = jest.fn();
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => ({ width: mockWidth, height: mockHeight, scale: 1, fontScale: mockFontScale }),
}));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    BottomSheetModal: React.forwardRef(function Modal({ children, onChange, onDismiss, ...props }, ref) {
      React.useImperativeHandle(ref, () => ({
        present: () => onChange?.(0),
        dismiss: () => { onChange?.(-1); onDismiss?.(); mockDismiss(); },
      }));
      return <View testID="sheet-modal" {...props}>{children}</View>;
    }),
    BottomSheetScrollView: ({ children, ...props }) => <View testID="sheet-scroll" {...props}>{children}</View>,
  };
});
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }) }));
jest.mock('../../../shop/petSprites', () => ({
  petSpriteFor: (code, variant, action = 'idle') => ({ name: `${code}:${variant}:${action}`, img: 1 }),
}));
jest.mock('../PixelSprite', () => ({ PixelSprite: (props) => <View testID="pet-sprite" {...props} /> }));
const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { SheetA11yProvider, SheetA11yScreenHost } = require('../../../a11y/SheetA11yContext');
const { PetVariantSheet } = require('../PetVariantSheet');
global.IS_REACT_ACT_ENVIRONMENT = true;
const item = { code: 'station.cat', name: '고양이', price: 1600, owned: true, variants: [
  { code: 'ginger', name: '치즈 고양이' }, { code: 'black', name: '검정 고양이' },
  { code: 'white', name: '하얀 고양이' }, { code: 'gray', name: '회색 고양이' },
  { code: 'brown', name: '갈색 고양이' }, { code: 'gray-tabby', name: '회색 줄무늬 고양이' },
] };
const control = (tree, label) => tree.root.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label && typeof node.props.style === 'function');
async function renderSheet(overrides = {}) {
  const ref = React.createRef();
  const props = { item, selectedVariant: 'ginger', coinBalance: 2000, busy: false, onSelect: jest.fn(), onConfirm: jest.fn(), onDismiss: jest.fn(), ...overrides };
  let tree;
  await act(async () => { tree = create(<SheetA11yProvider><SheetA11yScreenHost><Text>배경</Text></SheetA11yScreenHost><PetVariantSheet ref={ref} {...props} /></SheetA11yProvider>); ref.current?.present(); });
  await act(async () => ref.current.present());
  return { tree, props, ref };
}
beforeEach(() => {
  mockWidth = 320; mockHeight = 640; mockFontScale = 1;
  mockTheme = { ...composeTheme('light', null), fonts: resolveFonts(false), scheme: 'light' };
  mockDismiss.mockReset();
});

describe('동물 외형 시트', () => {
  it.each([[320, 1], [320, 1.5], [360, 1], [360, 1.5]])('%sdp / 글자 %s배에서 모든 외형과 확인을 스크롤로 접근하고 터치는 48dp 이상이다', async (width, fontScale) => {
    mockWidth = width; mockFontScale = fontScale;
    const { tree } = await renderSheet();
    const scroll = tree.root.findByProps({ testID: 'sheet-scroll' });
    const modal = tree.root.findByProps({ testID: 'sheet-modal' });
    expect(modal.props.enableDynamicSizing).toBe(true);
    expect(modal.props.maxDynamicContentSize).toBeLessThanOrEqual(568);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBeGreaterThanOrEqual(48);
    expect(scroll.props.accessibilityViewIsModal).toBe(true);
    for (const variant of item.variants) {
      const choice = control(tree, `${variant.name} 선택`);
      expect(StyleSheet.flatten(choice.props.style({ pressed: false })).minHeight).toBeGreaterThanOrEqual(48);
      expect(choice.props.accessibilityState.selected).toBe(variant.code === 'ginger');
      expect(choice.findAllByType(Text).every((text) => text.props.numberOfLines === undefined)).toBe(true);
      expect(scroll.findAll((node) => node === choice)).toHaveLength(1);
    }
    expect(scroll.findAll((node) => node === control(tree, '이 외형으로 장착'))).toHaveLength(1);
    expect(tree.root.findAllByType(Text).filter((node) => [node.props.children].flat().join('') === '6종 모두 포함 · 언제든 변경 가능')).toHaveLength(1);
    await act(async () => tree.unmount());
  });

  it('선택은 콜백만 호출하며 확대 미리보기에서 대기와 다른 동작을 비교한다', async () => {
    const { tree, props } = await renderSheet();
    await act(async () => control(tree, '검정 고양이 선택').props.onPress());
    expect(props.onSelect).toHaveBeenCalledWith('black');
    expect(props.onConfirm).not.toHaveBeenCalled();
    const previews = tree.root.findAllByProps({ testID: 'pet-sprite' }).filter((node) => node.type === View && node.props.size === 96);
    expect(previews.map((node) => node.props.sprite.name)).toEqual(['station.cat:ginger:idle', 'station.cat:ginger:action']);
    await act(async () => control(tree, '이 외형으로 장착').props.onPress());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('미보유는 서버 가격과 잔액에 따라 구매 확인을 비활성화하고 busy 중 선택을 막는다', async () => {
    const { tree } = await renderSheet({ item: { ...item, price: 1700, owned: false }, coinBalance: 1600, busy: true });
    expect(control(tree, '1700코인으로 구매').props.disabled).toBe(true);
    expect(control(tree, '검정 고양이 선택').props.disabled).toBe(true);
    await act(async () => tree.unmount());
  });

  it('열림은 배경 접근성을 격리하고 닫기와 Android 뒤로가기는 선택 저장 없이 닫는다', async () => {
    let back;
    const remove = jest.fn();
    const listener = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, handler) => { back = handler; return { remove }; });
    const { tree, props } = await renderSheet();
    expect(tree.root.findAllByProps({ importantForAccessibility: 'no-hide-descendants' }).length).toBeGreaterThan(0);
    await act(async () => expect(back()).toBe(true));
    expect(props.onDismiss).toHaveBeenCalled();
    expect(props.onConfirm).not.toHaveBeenCalled();
    await act(async () => control(tree, '외형 선택 닫기').props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(2);
    await act(async () => tree.unmount());
    expect(remove).toHaveBeenCalled();
    listener.mockRestore();
  });
});
