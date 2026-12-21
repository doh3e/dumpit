import React from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { composeTheme } from '../../../theme/compose';
import { touchExtent } from '../../../test/touch';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

const { default: PixelMark } = require('../PixelMark');
const { hitSlopFor, MIN_TOUCH, MIN_TOUCH_TIGHT } = require('../hit');
const { default: PixelFrame } = require('../PixelFrame');
const { default: PixelDots } = require('../PixelDots');
const { default: Highlighter } = require('../Highlighter');
const { default: PixelButton } = require('../PixelButton');

const { colors } = composeTheme('light', null);

afterEach(() => {
  jest.restoreAllMocks();
});

function render(el) {
  let tree;
  act(() => { tree = create(el); });
  return tree;
}

const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
const flat = (node) => StyleSheet.flatten(node.props.style) || {};

describe('PixelMark', () => {
  it('12칸 viewBox를 crispDp 크기로, 웹과 같은 경로로 그린다', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(2.625);
    const tree = render(<PixelMark name="check" color="#111111" />);
    const svg = tree.root.findByType('Svg');
    expect(svg.props.viewBox).toBe('0 0 12 12');
    expect(svg.props.width).toBe(36 / 2.625);
    expect(svg.props.accessible).toBe(false);
    expect(tree.root.findByType('Path').props.d).toBe(
      'M1 5h2v2h-2zM2 6h2v2h-2zM3 7h2v2h-2zM4 8h2v2h-2zM5 7h2v2h-2zM6 6h2v2h-2zM7 5h2v2h-2zM8 4h2v2h-2zM9 3h2v2h-2zM10 2h2v2h-2z',
    );
    expect(tree.root.findByType('Path').props.fill).toBe('#111111');
    act(() => tree.unmount());
  });

  it('size 24는 배율 3에서 24dp', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    const tree = render(<PixelMark name="check" size={24} color="#111" />);
    expect(tree.root.findByType('Svg').props.width).toBe(24);
    act(() => tree.unmount());
  });
});

describe('hitSlopFor', () => {
  it('모자란 만큼 양쪽에 반씩(올림) 준다', () => {
    expect(MIN_TOUCH).toBe(48);
    expect(MIN_TOUCH_TIGHT).toBe(44);
    expect(hitSlopFor(16, 16)).toEqual({ top: 16, bottom: 16, left: 16, right: 16 });
    expect(hitSlopFor(34, 34, 44, 48)).toEqual({ top: 7, bottom: 7, left: 5, right: 5 });
  });

  it('넉넉하면 0', () => {
    expect(hitSlopFor(60, 60)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });
});

describe('PixelFrame', () => {
  it('막대 네 개를 pointerEvents none으로 두고 borderRadius가 없다', () => {
    const tree = render(<PixelFrame color="#222" testID="f"><></></PixelFrame>);
    const bars = tree.root.findAll((n) => n.props.pointerEvents === 'none' && typeof n.type === 'string');
    expect(bars.map(flat)).toEqual([
      expect.objectContaining({ left: 0, right: 0, top: -2, height: 2, backgroundColor: '#222' }),
      expect.objectContaining({ left: 0, right: 0, bottom: -2, height: 2 }),
      expect.objectContaining({ top: 0, bottom: 0, left: -2, width: 2 }),
      expect.objectContaining({ top: 0, bottom: 0, right: -2, width: 2 }),
    ]);
    expect(JSON.stringify(tree.toJSON())).not.toContain('borderRadius');
    act(() => tree.unmount());
  });

  it('drop은 막대보다 먼저, 아래로 height만큼 둔다', () => {
    const tree = render(
      <PixelFrame color="#222" thickness={2} drop={{ color: '#333', height: 3, opacity: 0.5 }}><></></PixelFrame>,
    );
    const bars = tree.root.findAll((n) => n.props.pointerEvents === 'none' && typeof n.type === 'string');
    expect(bars).toHaveLength(5);
    expect(flat(bars[0])).toEqual(expect.objectContaining({
      left: 0, right: 0, bottom: -3, height: 3, backgroundColor: '#333', opacity: 0.5,
    }));
    act(() => tree.unmount());
  });
});

describe('PixelFrame thickness', () => {
  it('thickness 4는 막대 두께와 바깥 오프셋에 모두 반영된다', () => {
    const tree = render(<PixelFrame color="#222" thickness={4}><></></PixelFrame>);
    const bars = tree.root.findAll((n) => n.props.pointerEvents === 'none' && typeof n.type === 'string').map(flat);
    expect(bars[0]).toEqual(expect.objectContaining({ top: -4, height: 4 }));
    expect(bars[1]).toEqual(expect.objectContaining({ bottom: -4, height: 4 }));
    expect(bars[2]).toEqual(expect.objectContaining({ left: -4, width: 4 }));
    expect(bars[3]).toEqual(expect.objectContaining({ right: -4, width: 4 }));
    act(() => tree.unmount());
  });
});

describe('PixelDots', () => {
  it('onLayout 너비 328이면 82개, 기본 색 pxDot', () => {
    const tree = render(<PixelDots testID="d" />);
    act(() => {
      host(tree, 'd').props.onLayout({ nativeEvent: { layout: { width: 328 } } });
    });
    const dots = tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'dot');
    expect(dots).toHaveLength(82);
    expect(flat(dots[0])).toEqual(expect.objectContaining({ width: 2, height: 2, backgroundColor: colors.pxDot }));
    act(() => tree.unmount());
  });
});

describe('Highlighter', () => {
  it('16/24에서 막대 top 9·height 12, 바탕 highlight, 한 줄', () => {
    const tree = render(<Highlighter text="안녕" fontFamily="X" color="#000" testID="h" />);
    const root = host(tree, 'h');
    expect(flat(root)).toEqual(expect.objectContaining({ alignSelf: 'flex-start', maxWidth: '100%' }));
    const mid = host(tree, 'h-mid');
    expect(flat(mid)).toEqual(expect.objectContaining({ left: 2, right: 2, top: 9, height: 12, backgroundColor: colors.highlight }));
    expect(flat(host(tree, 'h-left'))).toEqual(
      expect.objectContaining({ left: 0, width: 2, top: 11, height: 8 }),
    );
    expect(flat(host(tree, 'h-right'))).toEqual(
      expect.objectContaining({ right: 0, width: 2, top: 11, height: 8 }),
    );
    expect(tree.root.findByType(require('react-native').Text).props.numberOfLines).toBe(1);
    act(() => tree.unmount());
  });
});

describe('PixelButton', () => {
  const RN = require('react-native');
  const bandOf = (tree) => tree.root.find((n) => typeof n.type === 'string' && flat(n).minHeight === 40);

  it('채움색·글자색, 자기 박스가 48dp 이상이고 hitSlop에 기대지 않는다', () => {
    const onPress = jest.fn();
    const tree = render(<PixelButton label="저장" onPress={onPress} />);
    const btn = tree.root.findByProps({ accessibilityRole: 'button' });
    expect(touchExtent(btn).height).toBeGreaterThanOrEqual(48);
    expect(touchExtent(btn).width).toBeGreaterThanOrEqual(48);
    expect(btn.props.hitSlop).toBeUndefined();
    expect(flat(bandOf(tree)).backgroundColor).toBe(colors.accentFill);
    expect(flat(tree.root.findByType(RN.Text))).toEqual(
      expect.objectContaining({ color: colors.onAccent, fontSize: 15, lineHeight: 20 }),
    );
    act(() => btn.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it.each([
    ['secondary', colors.pxLine, colors.fg],
    ['danger', colors.dangerText, colors.dangerText],
  ])('%s 버튼은 누를 때 테두리만 바뀌고 글자와 바탕의 대비를 유지한다', (variant, line, ink) => {
    const tree = render(<PixelButton {...{ [variant]: true }} label="조작" onPress={jest.fn()} />);
    const btn = tree.root.findByProps({ accessibilityRole: 'button' });
    expect(tree.root.findByType(PixelFrame).props.color).toBe(line);
    const pressed = render(btn.props.children({ pressed: true }));
    expect(pressed.root.findByType(PixelFrame).props.color).toBe(colors.fg);
    for (const state of [tree, pressed]) {
      expect(flat(bandOf(state)).backgroundColor).toBe(colors.card);
      expect(flat(state.root.findByType(RN.Text)).color).toBe(ink);
      act(() => state.unmount());
    }
  });

  it('띠에 고정 height가 없어 글자 크기에 따라 자란다', () => {
    const tree = render(<PixelButton label="저장" onPress={jest.fn()} />);
    expect(flat(bandOf(tree)).height).toBeUndefined();
    act(() => tree.unmount());
  });

  it('disabled면 프레임 막대까지 포함해 opacity .5이고 onPress가 없다', () => {
    const tree = render(<PixelButton label="저장" onPress={jest.fn()} disabled />);
    const btn = tree.root.findByProps({ accessibilityRole: 'button' });
    expect(btn.props.onPress).toBeUndefined();
    expect(btn.props.accessibilityState).toEqual({ disabled: true, busy: false });
    const faded = tree.root.find((n) => typeof n.type === 'string' && flat(n).opacity === 0.5);
    expect(faded.findAll((n) => typeof n.type === 'string' && n.props.pointerEvents === 'none')).toHaveLength(4);
    act(() => tree.unmount());
  });

  it('busy면 ActivityIndicator를 onAccent로 보여주고 onPress를 막고 busy 상태를 알린다', () => {
    const tree = render(<PixelButton label="저장" onPress={jest.fn()} busy />);
    const btn = tree.root.findByProps({ accessibilityRole: 'button' });
    expect(tree.root.findByType(RN.ActivityIndicator).props.color).toBe(colors.onAccent);
    expect(btn.props.onPress).toBeUndefined();
    expect(btn.props.accessibilityState.busy).toBe(true);
    act(() => tree.unmount());
  });
});
