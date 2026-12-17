const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text, View } = require('react-native');

let mockTheme;
let mockWindowWidth = 320;
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const mockBack = jest.fn();
const mockFabPress = jest.fn();
const mockEmit = jest.fn(() => ({ defaultPrevented: false }));
const mockNavigate = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 800, scale: 1, fontScale: 1 }),
}));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('expo-router', () => ({ router: { back: mockBack } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets }));
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { Text: ReactNative.Text, View: ReactNative.View },
    useAnimatedStyle: (factory) => factory(),
    withTiming: (value, config) => {
      mockTimings.push({ value, config });
      return value;
    },
  };
});

let mockTimings = [];

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS, CHROME_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { SHELL } = require('../../../layout/homeMetrics');
const { touchExtent } = require('../../../test/touch');
const { default: PixelGlyph, crispDp } = require('../../common/PixelGlyph');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { ScreenHeader } = require('../ScreenHeader');
const { PixelTabBar } = require('../PixelTabBar');

global.IS_REACT_ACT_ENVIRONMENT = true;

const TAB_ORDER = ['홈', '루틴', '추가', '아이디어', 'MY'];

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

function tabState(index = 0) {
  return {
    index,
    routes: [
      { key: 'index-key', name: 'index' },
      { key: 'routine-key', name: 'routine' },
      { key: 'ideas-key', name: 'ideas' },
      { key: 'my-key', name: 'my' },
    ],
  };
}

function tabBarElement({ fabOpen = false, index = 0, fabRef } = {}) {
  return (
    <PixelTabBar
      state={tabState(index)}
      navigation={{ emit: mockEmit, navigate: mockNavigate }}
      onFabPress={mockFabPress}
      fabOpen={fabOpen}
      fabRef={fabRef}
    />
  );
}

async function renderTabBar(options) {
  let tree;
  await act(async () => { tree = create(tabBarElement(options)); });
  return tree;
}

const flat = (style) => StyleSheet.flatten(style) || {};
const styleOf = (node, pressed = false) =>
  flat(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style);
const barOf = (tree) => tree.root.find((node) => node.type === View && flat(node.props.style).borderTopWidth === 2);
// Pressable과 그 안 호스트 View가 같은 이름을 가진다. 가장 바깥(Pressable)만 고른다.
const controls = (tree) => {
  const named = (n) => n.props.accessibilityRole === 'tab' || n.props.accessibilityRole === 'button';
  return tree.root.findAll((n) => named(n) && !(n.parent && named(n.parent)));
};
const control = (tree, label) => controls(tree).find((n) => n.props.accessibilityLabel === label);
const fabSpin = (tree) => tree.root.findByType(PixelFrame).find(
  (n) => n.type === View && Array.isArray(flat(n.props.style).transform),
);

beforeEach(() => {
  setTheme();
  mockWindowWidth = 320;
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockTimings = [];
  mockBack.mockReset();
  mockFabPress.mockReset();
  mockEmit.mockClear();
  mockNavigate.mockReset();
});

describe('하단 탐색', () => {
  it('탭 순서는 홈·루틴·추가·아이디어·MY', async () => {
    const tree = await renderTabBar();
    expect(controls(tree).map((n) => n.props.accessibilityLabel)).toEqual(TAB_ORDER);
    expect(controls(tree).map((n) => n.props.accessibilityRole)).toEqual(['tab', 'tab', 'button', 'tab', 'tab']);
    await act(async () => tree.unmount());
  });

  it('창 크기 변경에도 읽기 폭과 선택 상태를 유지한다', async () => {
    mockInsets = { top: 12, right: 0, bottom: 10, left: 0 };
    let tree;
    await act(async () => { tree = create(tabBarElement({ index: 1 })); });
    const barStyle = () => flat(barOf(tree).props.style);
    const expectSelection = () => {
      expect(control(tree, '홈').props.accessibilityState).toEqual({ selected: false });
      expect(control(tree, '루틴').props.accessibilityState).toEqual({ selected: true });
    };

    expect(barStyle()).toMatchObject({
      paddingLeft: 4, paddingRight: 4, paddingBottom: 10,
      backgroundColor: mockTheme.colors.chromeBg, borderTopColor: mockTheme.colors.pxLine,
    });
    expectSelection();

    mockWindowWidth = 1200;
    await act(async () => tree.update(tabBarElement({ index: 1 })));
    expect(barStyle()).toMatchObject({ paddingLeft: 224, paddingRight: 224, paddingBottom: 10 });
    expectSelection();

    mockWindowWidth = 600;
    await act(async () => tree.update(tabBarElement({ index: 1 })));
    expect(barStyle()).toMatchObject({ paddingLeft: 4, paddingRight: 4, paddingBottom: 10 });
    expectSelection();

    await act(async () => control(tree, '아이디어').props.onPress());
    expect(mockEmit).toHaveBeenCalledWith({ type: 'tabPress', target: 'ideas-key', canPreventDefault: true });
    expect(mockNavigate).toHaveBeenCalledWith('ideas');
    await act(async () => tree.unmount());
  });

  it('탭 아이콘은 PixelGlyph 24, 선택 accentText·비선택 sub, 루틴은 tone mono', async () => {
    const tree = await renderTabBar({ index: 1 });
    const { colors, fonts } = mockTheme;
    const expected = [
      ['홈', 'home', undefined, colors.sub],
      ['루틴', 'routine', 'mono', colors.accentText],
      ['아이디어', 'idea', undefined, colors.sub],
      ['MY', 'user', undefined, colors.sub],
    ];
    for (const [label, name, tone, color] of expected) {
      const tab = control(tree, label);
      const glyph = tab.findByType(PixelGlyph);
      expect(glyph.props).toMatchObject({ name, size: 24, color });
      expect(glyph.props.tone).toBe(tone);
      expect(glyph.props.accessibilityLabel).toBeUndefined();
      const text = tab.findByType(Text);
      expect(text.props.children).toBe(label);
      expect(flat(text.props.style)).toMatchObject({ fontFamily: fonts.chrome, fontSize: 12, lineHeight: 13, color });
      expect(flat(text.props.style).fontWeight).toBeUndefined();
      expect(styleOf(tab)).toMatchObject({ alignItems: 'center', justifyContent: 'center', gap: 0 });

      // 누름 바탕 chip 위에서는 sub 대신 subOnChip, accentText 대신 fg(TaskRow와 같은 규칙)
      expect(styleOf(tab, true).backgroundColor).toBe(colors.chip);
      let pressed;
      act(() => { pressed = create(<>{tab.props.children({ pressed: true })}</>); });
      const pressedColor = color === colors.sub ? colors.subOnChip : colors.fg;
      expect(pressed.root.findByType(PixelGlyph).props.color).toBe(pressedColor);
      expect(flat(pressed.root.findByType(Text).props.style).color).toBe(pressedColor);
      expect(contrastRatio(pressedColor, colors.chip)).toBeGreaterThanOrEqual(4.5);
      act(() => pressed.unmount());
    }
    await act(async () => tree.unmount());
  });

  it('＋는 accentFill 44 상자에 plus, 열리면 45deg와 이름 닫기·expanded', async () => {
    const fabRef = React.createRef();
    const tree = await renderTabBar({ fabRef });
    const { colors } = mockTheme;

    const add = control(tree, '추가');
    expect(add.props.accessibilityState).toEqual({ expanded: false });
    expect(add.findAll((n) => n.type === Text)).toHaveLength(0);
    expect(fabRef.current?.props?.accessibilityLabel).toBe('추가');

    const frame = add.findByType(PixelFrame);
    expect(frame.props.color).toBe(colors.accentFill);
    expect(frame.props.drop).toEqual({ color: colors.accentDrop, height: 5 });
    expect(flat(frame.props.style)).toMatchObject({
      width: 44, height: 44, marginTop: -14, backgroundColor: colors.accentFill,
      alignItems: 'center', justifyContent: 'center',
    });
    const plus = frame.findByType(PixelGlyph);
    expect(plus.props).toMatchObject({ name: 'plus', size: 24, color: colors.onAccent });
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '0deg' }]);
    expect(mockTimings.at(-1)).toEqual({ value: '0deg', config: { duration: 120 } });

    await act(async () => add.props.onPress());
    expect(mockFabPress).toHaveBeenCalledTimes(1);

    await act(async () => tree.update(tabBarElement({ fabOpen: true, fabRef })));
    const close = control(tree, '닫기');
    expect(close.props.accessibilityState).toEqual({ expanded: true });
    expect(close.findAll((n) => n.type === Text)).toHaveLength(0);
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '45deg' }]);
    expect(mockTimings.at(-1)).toEqual({ value: '45deg', config: { duration: 120 } });
    expect(fabRef.current?.props?.accessibilityLabel).toBe('닫기');
    await act(async () => close.props.onPress());
    expect(mockFabPress).toHaveBeenCalledTimes(2);

    for (const n of tree.root.findAll((node) => typeof node.type === 'string' || node.type === View)) {
      const s = flat(n.props.style);
      expect(s.borderRadius).toBeUndefined();
      expect(s.elevation).toBeUndefined();
      expect(s.shadowOpacity).toBeUndefined();
      expect(s.boxShadow).toBeUndefined();
    }
    await act(async () => tree.unmount());
  });

  it('＋를 빠르게 열고 닫아도 아이콘이 돈 채·이름이 닫기인 채 남지 않는다', async () => {
    const tree = await renderTabBar();
    for (const fabOpen of [true, false, true, false, true, false]) {
      await act(async () => tree.update(tabBarElement({ fabOpen })));
    }
    const add = control(tree, '추가');
    expect(add.props.accessibilityState).toEqual({ expanded: false });
    expect(flat(fabSpin(tree).props.style).transform).toEqual([{ rotate: '0deg' }]);
    expect(mockTimings.at(-1).value).toBe('0deg');
    await act(async () => tree.unmount());
  });

  it('글자를 키워도 탭 글자는 한 줄이고 아이콘과 함께 칸(54) 안에 든다', async () => {
    const tree = await renderTabBar();
    for (const label of ['홈', '루틴', '아이디어', 'MY']) {
      const tab = control(tree, label);
      const text = tab.findByType(Text);
      const cell = styleOf(tab);
      const scale = text.props.maxFontSizeMultiplier;
      expect(text.props.numberOfLines).toBe(1);
      expect(scale).toBeGreaterThanOrEqual(1);
      // 도트 아이콘은 기기 배율에 맞춰 커질 수 있다(1.5배 기기에서 32dp)
      for (const ratio of [1, 1.5, 2, 2.625, 3, 3.5]) {
        const icon = crispDp(24, 24, ratio);
        expect(icon + cell.gap + flat(text.props.style).lineHeight * scale).toBeLessThanOrEqual(cell.height);
      }
    }
    await act(async () => tree.unmount());
  });

  it('모든 탭과 ＋ 칸은 48dp 이상', async () => {
    for (const width of [320, 360, 1200]) {
      mockWindowWidth = width;
      const tree = await renderTabBar();
      const bar = barOf(tree);
      const barStyle = flat(bar.props.style);
      const all = controls(tree);
      expect(all).toHaveLength(5);
      for (const c of all) {
        const s = styleOf(c);
        expect(touchExtent({ props: { style: s } }).height).toBeGreaterThanOrEqual(48);
        // 다섯 칸이 같은 너비로 나눈다 — 고정 너비가 있으면 안 된다
        expect(s.flex).toBe(1);
        expect(s.width).toBeUndefined();
        expect(s.maxWidth).toBeUndefined();
        for (let p = c.parent; p; p = p.parent) {
          if (typeof p.type === 'string' || p.type === View) expect(flat(p.props.style).overflow).not.toBe('hidden');
        }
        // 탭바 줄(위 선 포함)이 한 화면 규칙의 SHELL.tabBar와 같다
        expect(barStyle.borderTopWidth + s.height).toBe(SHELL.tabBar);
      }
      const cellWidth = (width - barStyle.paddingLeft - barStyle.paddingRight) / 5;
      expect(cellWidth).toBeGreaterThanOrEqual(48);
      await act(async () => tree.unmount());
    }
  });

  it.each(['light', 'dark'])('%s 기본·고대비·스킨에서 accentFill이 chromeBg 위 3:1, 탭 글자 sub가 chromeBg 위 4.5:1', async (scheme) => {
    const equipmentCases = [
      null,
      ...Object.keys(BG_SKINS).map((skin) => ({ BACKGROUND: `bg.${skin}` })),
      ...Object.keys(CHROME_SKINS).map((skin) => ({ CHROME: `chrome.${skin}` })),
      { BACKGROUND: 'bg.galaxy', CHROME: 'chrome.candy' },
    ];

    for (const equipments of equipmentCases) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, equipments, highContrast);
        const tree = await renderTabBar();
        const chrome = flat(barOf(tree).props.style).backgroundColor;
        const fill = flat(tree.root.findByType(PixelFrame).props.style).backgroundColor;
        const idle = flat(control(tree, '루틴').findByType(Text).props.style).color;
        const selected = flat(control(tree, '홈').findByType(Text).props.style).color;
        const plus = tree.root.findByType(PixelFrame).findByType(PixelGlyph).props.color;
        const where = `${scheme} ${JSON.stringify(equipments)} hc=${highContrast}`;

        expect(chrome).toBe(mockTheme.colors.chromeBg);
        expect([where, contrastRatio(fill, chrome) >= 3]).toEqual([where, true]);
        expect([where, contrastRatio(idle, chrome) >= 4.5]).toEqual([where, true]);
        expect([where, contrastRatio(selected, chrome) >= 4.5]).toEqual([where, true]);
        expect([where, contrastRatio(plus, fill) >= 3]).toEqual([where, true]);
        await act(async () => tree.unmount());
      }
    }
  });
});

describe('공통 탐색', () => {
  it('창 크기 변경에도 같은 헤더에서 읽기 폭과 뒤로 탐색을 유지한다', async () => {
    mockInsets = { top: 12, right: 0, bottom: 10, left: 0 };
    const header = () => <ScreenHeader title="긴 제목을 가진 일반 화면" />;
    let tree;
    await act(async () => { tree = create(header()); });
    const headerStyle = () => StyleSheet.flatten(tree.root.find(
      (node) => node.type === View && StyleSheet.flatten(node.props.style)?.borderBottomWidth === 1.5,
    ).props.style);

    expect(headerStyle()).toMatchObject({ paddingLeft: 16, paddingRight: 16, paddingTop: 24 });
    mockWindowWidth = 1200;
    await act(async () => tree.update(header()));
    expect(headerStyle()).toMatchObject({ paddingLeft: 236, paddingRight: 236, paddingTop: 24 });
    mockWindowWidth = 600;
    await act(async () => tree.update(header()));
    expect(headerStyle()).toMatchObject({ paddingLeft: 16, paddingRight: 16, paddingTop: 24 });
    // 머리줄 규칙: 48 뒤로 상자를 당겨 ←(아이콘 자리 24)의 왼쪽이 본문 16 선에 온다
    const back = tree.root.find((node) => node.props.accessibilityLabel === '뒤로');
    expect(headerStyle().paddingLeft + StyleSheet.flatten(back.props.style({ pressed: false })).marginLeft + (48 - 24) / 2).toBe(16);

    await act(async () => tree.root.find((node) => node.props.accessibilityLabel === '뒤로').props.onPress());
    expect(mockBack).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('뒤로 조작은 48dp이며 눌러도 불투명한 토큰 표면으로 피드백한다', async () => {
    let tree;
    await act(async () => { tree = create(<ScreenHeader title="긴 제목을 가진 일반 화면" />); });
    const back = tree.root.find((node) => node.props.accessibilityLabel === '뒤로');
    const idle = StyleSheet.flatten(back.props.style({ pressed: false }));
    const pressed = StyleSheet.flatten(back.props.style({ pressed: true }));

    expect(idle.minWidth).toBeGreaterThanOrEqual(48);
    expect(idle.minHeight).toBeGreaterThanOrEqual(48);
    expect(pressed.opacity ?? 1).toBe(1);
    expect(pressed.backgroundColor).toBe(mockTheme.colors.chip);
    await act(async () => back.props.onPress());
    expect(mockBack).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
});
