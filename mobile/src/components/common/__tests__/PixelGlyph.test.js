import React from 'react';
import { PixelRatio } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { CAT_DUOTONE, PIXEL_ICONS } from '../../../assets/pixel/icons.generated';
import { composeTheme } from '../../../theme/compose';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

const { default: PixelGlyph, crispDp } = require('../PixelGlyph');

afterEach(() => {
  jest.restoreAllMocks();
});

function renderGlyph(props, ratio = 3) {
  jest.spyOn(PixelRatio, 'get').mockReturnValue(ratio);
  let tree;
  act(() => { tree = create(<PixelGlyph {...props} />); });
  const svg = tree.root.findByType('Svg');
  const paths = tree.root.findAllByType('Path').map(({ props: p }) => ({ d: p.d, fill: p.fill }));
  return { tree, svg, paths, fills: paths.map((p) => p.fill) };
}

describe('crispDp', () => {
  it('물리 픽셀이 격자의 정수배가 되는 dp를 고른다', () => {
    expect(crispDp(24, 24, 2.625)).toBe(72 / 2.625);
    expect(crispDp(24, 24, 3)).toBe(24);
    expect(crispDp(24, 24, 1.5)).toBe(48 / 1.5);
  });

  it('아무리 작아도 격자 1배(칸당 물리 1px)보다 작아지지 않는다', () => {
    expect(crispDp(4, 24, 2)).toBe(24 / 2);
  });
});

describe('PixelGlyph', () => {
  it('24칸 viewBox를 crispDp 크기로 그린다', () => {
    const { svg, tree } = renderGlyph({ name: 'plus' }, 2.625);
    expect(svg.props.viewBox).toBe('0 0 24 24');
    expect(svg.props.width).toBe(72 / 2.625);
    expect(svg.props.height).toBe(72 / 2.625);
    act(() => tree.unmount());
  });

  it('energy-sm은 자기 칸 수(16)로 viewBox와 크기를 맞춘다', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { svg, tree } = renderGlyph({ name: 'energy-sm', size: 16 }, 3);
    expect(svg.props.viewBox).toBe('0 0 16 16');
    expect(svg.props.width).toBe(16);
    expect(err).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('size를 안 주면 아이콘의 칸 수가 기준 크기다', () => {
    const { svg, tree } = renderGlyph({ name: 'energy-sm' }, 3);
    expect(svg.props.width).toBe(16);
    act(() => tree.unmount());
  });

  it('size는 기준 dp이고 기기 배율로 물리 정수배에 맞춘다', () => {
    const { svg, tree } = renderGlyph({ name: 'plus', size: 48 }, 3);
    expect(svg.props.width).toBe(48);
    act(() => tree.unmount());
  });

  it('cat 아이콘은 웹 color-mix와 같은 CAT_DUOTONE 두 겹이다', () => {
    const { fills, tree } = renderGlyph({ name: 'work', cat: 'work' });
    expect(fills).toEqual(['#425970', '#BACBDD']);
    expect(fills).toEqual([CAT_DUOTONE.work.line, CAT_DUOTONE.work.fill]);
    act(() => tree.unmount());
  });

  it('cat 색은 아이콘 이름이 아니라 cat prop을 따른다', () => {
    const { fills, tree } = renderGlyph({ name: 'work', cat: 'health' });
    expect(fills).toEqual([CAT_DUOTONE.health.line, CAT_DUOTONE.health.fill]);
    act(() => tree.unmount());
  });

  it('cat 아이콘에 cat이 없으면 console.error 후 자기 카테고리 색으로 그린다', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { fills, tree } = renderGlyph({ name: 'study' });
    expect(err).toHaveBeenCalledWith('PixelGlyph: cat color required for "study"');
    expect(fills).toEqual([CAT_DUOTONE.study.line, CAT_DUOTONE.study.fill]);
    act(() => tree.unmount());
  });

  it('모든 cat 아이콘 이름이 CAT_DUOTONE 키다', () => {
    const catNames = Object.keys(PIXEL_ICONS).filter((key) => PIXEL_ICONS[key].kind === 'cat');
    expect(Object.keys(CAT_DUOTONE)).toEqual(catNames);
  });

  it('안 칸이 없는 cat 아이콘은 외곽선 한 겹만 그린다', () => {
    const { paths, tree } = renderGlyph({ name: 'routine', cat: 'routine' });
    expect(PIXEL_ICONS.routine.fill).toBeNull();
    expect(paths).toEqual([{ d: PIXEL_ICONS.routine.line, fill: CAT_DUOTONE.routine.line }]);
    act(() => tree.unmount());
  });

  it('gold 아이콘은 #7A4A0A·#F5C842 고정이다', () => {
    const { fills, tree } = renderGlyph({ name: 'coin' });
    expect(fills).toEqual(['#7A4A0A', '#F5C842']);
    act(() => tree.unmount());
  });

  it('warn 아이콘은 #7A3A12·#F6D9A8 두 겹이다', () => {
    const { fills, tree } = renderGlyph({ name: 'clock' });
    expect(fills).toEqual(['#7A3A12', '#F6D9A8']);
    act(() => tree.unmount());
  });

  it('mono 아이콘은 기본 테마 fg 한 겹이고 color로 바꿀 수 있다', () => {
    const fg = composeTheme('light', null).colors.fg;
    const plain = renderGlyph({ name: 'plus' });
    expect(plain.fills).toEqual([fg]);
    act(() => plain.tree.unmount());
    const tinted = renderGlyph({ name: 'plus', color: '#123456' });
    expect(tinted.fills).toEqual(['#123456']);
    act(() => tinted.tree.unmount());
  });

  it('art 아이콘은 레이어별 원본 색을 그대로 쓴다', () => {
    const { paths, tree } = renderGlyph({ name: 'calendar' });
    expect(paths).toEqual(PIXEL_ICONS.calendar.layers.map(({ d, color }) => ({ d, fill: color })));
    act(() => tree.unmount());
  });

  it('accessibilityLabel이 없으면 accessible={false}로 숨긴다', () => {
    const { svg, tree } = renderGlyph({ name: 'plus' });
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.accessibilityElementsHidden).toBe(true);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(svg.props.accessibilityLabel).toBeUndefined();
    act(() => tree.unmount());
  });

  it('accessibilityLabel이 있으면 이미지로 읽힌다', () => {
    const { svg, tree } = renderGlyph({ name: 'plus', accessibilityLabel: '추가' });
    expect(svg.props.accessible).toBe(true);
    expect(svg.props.accessibilityRole).toBe('image');
    expect(svg.props.accessibilityLabel).toBe('추가');
    expect(svg.props.accessibilityElementsHidden).toBeUndefined();
    act(() => tree.unmount());
  });

  it('tone="mono"는 선 한 겹만 color로 그린다', () => {
    const { paths, tree } = renderGlyph({ name: 'routine', tone: 'mono', color: '#123456' });
    expect(paths).toEqual([{ d: PIXEL_ICONS.routine.line, fill: '#123456' }]);
    act(() => tree.unmount());
  });

  it('art에 tone="mono"를 주면 console.error 후 원래 층으로 그린다', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { paths, tree } = renderGlyph({ name: 'calendar', tone: 'mono' });
    expect(err).toHaveBeenCalledWith('PixelGlyph: tone "mono" is not supported for art icon "calendar"');
    expect(paths).toEqual(PIXEL_ICONS.calendar.layers.map(({ d, color }) => ({ d, fill: color })));
    act(() => tree.unmount());
  });

  it('없는 이름은 throw', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderGlyph({ name: 'nope' })).toThrow('PixelGlyph: unknown icon "nope"');
  });
});
