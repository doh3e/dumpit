const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ReactNative = require('react-native');

const { AccessibilityInfo, BackHandler, StyleSheet, Text } = ReactNative;

let mockTheme;

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { View: ReactNative.View },
    FadeIn: { duration: (ms) => ({ kind: 'FadeIn', ms }) },
    FadeOut: { duration: (ms) => ({ kind: 'FadeOut', ms }) },
  };
});

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { resolveFonts } = require('../../../theme/typography');
const { touchExtent } = require('../../../test/touch');
const { default: PixelGlyph } = require('../../common/PixelGlyph');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { default: PixelDots } = require('../../common/PixelDots');
const { CommandWindow } = require('../CommandWindow');

global.IS_REACT_ACT_ENVIRONMENT = true;

const COPY = [
  ['edit', '태스크 추가', '할 일 하나 바로 적기'],
  ['dump', '브레인덤프', '생각나는 대로 쏟아내고 AI가 정리'],
  ['play', '뽀모도로', '25분 집중 타이머'],
];

function setTheme(scheme = 'light', highContrast = false) {
  mockTheme = { ...composeTheme(scheme, null, { highContrast }), fonts: resolveFonts(false), scheme };
}

function makeItems() {
  return COPY.map(([icon, title, description]) => ({ key: icon, icon, title, description, onPress: jest.fn() }));
}

let mounted = [];
function render(el) {
  let tree;
  act(() => { tree = create(el); });
  mounted.push(tree);
  return tree;
}

const flat = (style) => StyleSheet.flatten(style) || {};
const styleOf = (node, pressed = false) =>
  flat(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style);
const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
// Pressable은 memo라 타입으로 못 찾는다. 같은 role을 가진 조상-자손 중 가장 바깥(Pressable)만 고른다.
const buttons = (tree) => {
  const hit = (n) => n.props.accessibilityRole === 'button';
  return tree.root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
};
const textsOf = (tree) => tree.root.findAll((n) => n.type === Text).map((n) => [n.props.children, flat(n.props.style)]);

beforeEach(() => setTheme());
afterEach(() => {
  // 열린 채 남은 창의 50ms 포커스 타이머가 환경 해제 뒤에 돌지 않게 한다
  act(() => { for (const t of mounted) t.unmount(); });
  mounted = [];
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('CommandWindow', () => {
  it('닫혀 있으면 아무것도 그리지 않는다', () => {
    const tree = render(<CommandWindow open={false} onClose={jest.fn()} items={makeItems()} bottom={56} />);
    expect(tree.toJSON()).toBeNull();
  });

  it('세 줄의 제목·설명과 아이콘을 순서대로 그린다', () => {
    const tree = render(<CommandWindow open onClose={jest.fn()} items={makeItems()} bottom={56} />);
    const texts = textsOf(tree).map(([t]) => t);
    expect(texts).toEqual(COPY.flatMap(([, title, description]) => [title, description]));
    expect(texts.join('')).not.toContain('!');

    const glyphs = tree.root.findAllByType(PixelGlyph);
    expect(glyphs.map((g) => g.props.name)).toEqual(['edit', 'dump', 'play']);
    for (const g of glyphs) {
      expect(g.props.size).toBe(24);
      expect(g.props.color).toBe(mockTheme.colors.fg);
      expect(g.props.accessibilityLabel).toBeUndefined();
    }

    const { colors, fonts } = mockTheme;
    for (const [i, [, style]] of textsOf(tree).entries()) {
      if (i % 2 === 0) {
        expect(style).toMatchObject({ fontFamily: fonts.displayBold, fontSize: 15, lineHeight: 20, color: colors.fg });
      } else {
        expect(style).toMatchObject({ fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: colors.sub });
      }
      expect(style.fontWeight).toBeUndefined();
    }

    const dots = tree.root.findAllByType(PixelDots);
    expect(dots).toHaveLength(2);
    for (const d of dots) expect(d.props.color).toBe(colors.pxDot);
    const rows = buttons(tree).slice(0, 3);
    const order = tree.root.findAll((n) => rows.includes(n) || dots.includes(n));
    expect(order.map((n) => (dots.includes(n) ? 'dots' : n.props.accessibilityLabel))).toEqual([
      '태스크 추가', 'dots', '브레인덤프', 'dots', '뽀모도로',
    ]);
  });

  it('줄을 누르면 그 onPress, 겹을 누르면 onClose', () => {
    const items = makeItems();
    const onClose = jest.fn();
    const tree = render(<CommandWindow open onClose={onClose} items={items} bottom={56} />);
    const [, second, , dim] = buttons(tree);
    act(() => second.props.onPress());
    expect(items[1].onPress).toHaveBeenCalledTimes(1);
    expect(items[0].onPress).not.toHaveBeenCalled();
    expect(items[2].onPress).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    act(() => dim.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(styleOf(dim)).toMatchObject({ backgroundColor: mockTheme.colors.edge, opacity: 0.45 });
  });

  it('뒤로 버튼은 onClose를 부르고 true를 돌려준다, 닫히면 구독을 푼다', () => {
    const remove = jest.fn();
    let handler;
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, fn) => {
      expect(event).toBe('hardwareBackPress');
      handler = fn;
      return { remove };
    });
    const onClose = jest.fn();
    const items = makeItems();
    const tree = render(<CommandWindow open={false} onClose={onClose} items={items} bottom={56} />);
    expect(spy).not.toHaveBeenCalled();

    act(() => tree.update(<CommandWindow open onClose={onClose} items={items} bottom={56} />));
    expect(spy).toHaveBeenCalledTimes(1);
    let result;
    act(() => { result = handler(); });
    expect(result).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => tree.update(<CommandWindow open={false} onClose={onClose} items={items} bottom={56} />));
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('창은 너비 250·아래 14, 꼬리 12×2 + 6×4, 둥근 모서리 없음', () => {
    const tree = render(<CommandWindow open onClose={jest.fn()} items={makeItems()} bottom={72} />);
    const { colors } = mockTheme;

    const layer = flat(tree.root.findByProps({ testID: 'command-layer' }).props.style);
    expect(layer).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 72 });
    const animated = tree.root.findByProps({ testID: 'command-layer' });
    expect(animated.props.entering).toEqual({ kind: 'FadeIn', ms: 120 });
    expect(animated.props.exiting).toEqual({ kind: 'FadeOut', ms: 100 });

    expect(flat(host(tree, 'command-window').props.style)).toMatchObject({ position: 'absolute', bottom: 14, width: 250 });

    const frame = tree.root.findByType(PixelFrame);
    expect(frame.props.color).toBe(colors.pxLine);
    expect(frame.props.drop).toEqual({ color: colors.pxLine, height: 6, opacity: 0.25 });
    expect(flat(frame.props.style)).toMatchObject({ backgroundColor: colors.card, paddingVertical: 4 });

    // 꼬리: 창(250) 가운데, 창 아래 2dp부터 12×2, 그 아래 6×4 — 시안 clip-path 모양
    const top = flat(host(tree, 'command-tail-top').props.style);
    const tip = flat(host(tree, 'command-tail-tip').props.style);
    expect(top).toMatchObject({ position: 'absolute', width: 12, height: 2, bottom: -4, left: 119, backgroundColor: colors.pxLine });
    expect(tip).toMatchObject({ position: 'absolute', width: 6, height: 4, bottom: -8, left: 122, backgroundColor: colors.pxLine });

    const all = tree.root.findAll((n) => typeof n.type === 'string');
    for (const n of all) {
      const s = flat(n.props.style);
      expect(s.borderRadius).toBeUndefined();
      expect(s.elevation).toBeUndefined();
      expect(s.shadowOpacity).toBeUndefined();
      expect(s.boxShadow).toBeUndefined();
    }
  });

  it('줄은 48dp 이상이고 누름 바탕이 accentSoft', () => {
    for (const scheme of ['light', 'dark']) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, highContrast);
        const { colors } = mockTheme;
        const tree = render(<CommandWindow open onClose={jest.fn()} items={makeItems()} bottom={56} />);
        const rows = buttons(tree).slice(0, 3);
        for (const row of rows) {
          expect(touchExtent({ props: { style: styleOf(row) } }).height).toBeGreaterThanOrEqual(48);
          expect(styleOf(row)).toMatchObject({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14 });
          expect(styleOf(row).height).toBeUndefined();
          for (let p = row.parent; p; p = p.parent) {
            if (typeof p.type === 'string') expect(flat(p.props.style).overflow).not.toBe('hidden');
          }
          expect(styleOf(row).backgroundColor).toBeUndefined();
          expect(styleOf(row, true).backgroundColor).toBe(colors.accentSoft);

          const pressed = render(<>{row.props.children({ pressed: true })}</>);
          const [[, title], [, desc]] = textsOf(pressed);
          expect(title.color).toBe(colors.onAccentSoft);
          expect(desc.color).toBe(colors.onAccentSoft);
          expect(contrastRatio(colors.onAccentSoft, colors.accentSoft)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(colors.sub, colors.card)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('TalkBack 순서는 줄 셋 다음 닫기', () => {
    const tree = render(<CommandWindow open onClose={jest.fn()} items={makeItems()} bottom={56} />);
    const all = buttons(tree);
    expect(all.map((b) => b.props.accessibilityLabel)).toEqual(['태스크 추가', '브레인덤프', '뽀모도로', '닫기']);
    expect(all.slice(0, 3).map((b) => b.props.accessibilityHint)).toEqual(COPY.map(([, , d]) => d));
    // 렌더 순서는 겹이 뒤지만 보이는 쌓임은 창이 위
    expect(flat(host(tree, 'command-window').props.style).zIndex).toBeGreaterThan(flat(all[3].props.style).zIndex ?? 0);
  });

  it('열리고 50ms 뒤 첫 줄로 TalkBack 포커스, 그 전에 닫히면 옮기지 않는다', () => {
    jest.useFakeTimers();
    const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {});
    // jest의 View는 mock 클래스라 createNodeMock이 닿지 않는다. 받은 ref가 첫 줄인지로 태그를 정한다.
    jest.spyOn(ReactNative, 'findNodeHandle', 'get').mockReturnValue(
      (inst) => (inst?.props?.accessibilityLabel === '태스크 추가' ? 101 : 999),
    );
    const items = makeItems();
    const tree = render(<CommandWindow open onClose={jest.fn()} items={items} bottom={56} />);
    act(() => { jest.advanceTimersByTime(49); });
    expect(focus).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });
    expect(focus).toHaveBeenCalledWith(101);

    focus.mockClear();
    act(() => tree.update(<CommandWindow open={false} onClose={jest.fn()} items={items} bottom={56} />));
    act(() => tree.update(<CommandWindow open onClose={jest.fn()} items={items} bottom={56} />));
    act(() => tree.update(<CommandWindow open={false} onClose={jest.fn()} items={items} bottom={56} />));
    act(() => { jest.advanceTimersByTime(100); });
    expect(focus).not.toHaveBeenCalled();
  });
});
