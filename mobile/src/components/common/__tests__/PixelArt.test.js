import React from 'react';
import { PixelRatio } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { PIXEL_ART } from '../../../assets/pixel/icons.generated';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

const { default: PixelArt } = require('../PixelArt');
const { crispDp } = require('../PixelGlyph');

afterEach(() => {
  jest.restoreAllMocks();
});

function renderArt(props, ratio = 3) {
  jest.spyOn(PixelRatio, 'get').mockReturnValue(ratio);
  let tree;
  act(() => { tree = create(<PixelArt name="finish" {...props} />); });
  const svg = tree.root.findByType('Svg');
  const paths = tree.root.findAllByType('Path').map(({ props: p }) => ({ color: p.fill, d: p.d }));
  return { tree, svg, paths };
}

describe('PixelArt', () => {
  it('scale 2 → 64×64 (배율 3)', () => {
    const { svg, tree } = renderArt({ scale: 2 }, 3);
    expect(svg.props.viewBox).toBe('0 0 32 32');
    expect(svg.props.width).toBe(64);
    expect(svg.props.height).toBe(64);
    act(() => tree.unmount());
  });

  it('크기는 crispDp(32 × scale, 32, ratio) 규칙이다', () => {
    const { svg, tree } = renderArt({ scale: 1 }, 2.625);
    expect(svg.props.width).toBe(crispDp(32, 32, 2.625));
    expect(svg.props.width).toBe((32 * 3) / 2.625);
    expect(svg.props.height).toBe(svg.props.width);
    act(() => tree.unmount());
  });

  it('한 칸이 물리 픽셀 정수배로 맞는다', () => {
    for (const ratio of [0.75, 1, 1.5, 1.75, 2, 2.625, 2.75, 3, 3.5, 4]) {
      for (const scale of [1, 2, 3, 4]) {
        const { svg, tree } = renderArt({ scale }, ratio);
        const k = Math.max(1, Math.round(scale * ratio));
        expect(svg.props.width * ratio).toBeCloseTo(32 * k, 9);
        expect(svg.props.height).toBe(svg.props.width);
        act(() => tree.unmount());
      }
    }
  });

  it('층을 데이터 순서·색 그대로 그린다', () => {
    const { paths, tree } = renderArt({});
    expect(paths).toEqual(PIXEL_ART.finish.layers.map(({ color, d }) => ({ color, d })));
    act(() => tree.unmount());
  });

  it('title이 있으면 그 이름의 이미지다', () => {
    const { svg, tree } = renderArt({ title: '완주' });
    expect(svg.props.accessible).toBe(true);
    expect(svg.props.accessibilityRole).toBe('image');
    expect(svg.props.accessibilityLabel).toBe('완주');
    act(() => tree.unmount());
  });

  it('title이 없으면 장식으로 숨긴다', () => {
    const { svg, tree } = renderArt({});
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.accessibilityElementsHidden).toBe(true);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(svg.props.accessibilityLabel).toBeUndefined();
    act(() => tree.unmount());
  });

  it.each([1.5, 0, -2])('정수 1 이상이 아닌 scale %s은 console.error', (scale) => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { tree } = renderArt({ scale });
    expect(err).toHaveBeenCalledWith('PixelArt: scale must be a positive integer');
    act(() => tree.unmount());
  });

  it('정수 scale은 console.error가 없다', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { tree } = renderArt({ scale: 4 });
    expect(err).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it.each(['nope', 'toString'])('없는 이름 %s는 throw', (name) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderArt({ name })).toThrow(`PixelArt: unknown art "${name}"`);
  });
});
