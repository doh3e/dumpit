import React from 'react';
import { PixelRatio } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { LOGOS } from '../../../assets/pixel/logo.generated';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

const { default: PixelLogo } = require('../PixelLogo');
const { crispDp } = require('../PixelGlyph');

afterEach(() => {
  jest.restoreAllMocks();
});

function renderLogo(props, ratio = 3) {
  jest.spyOn(PixelRatio, 'get').mockReturnValue(ratio);
  let tree;
  act(() => { tree = create(<PixelLogo {...props} />); });
  const svg = tree.root.findByType('Svg');
  const paths = tree.root.findAllByType('Path').map(({ props: p }) => ({ color: p.fill, d: p.d }));
  return { tree, svg, paths };
}

describe('PixelLogo', () => {
  it('scale 2 → width 170·height 58 (배율 3)', () => {
    const { svg, tree } = renderLogo({ scale: 2 }, 3);
    expect(svg.props.viewBox).toBe('0 0 85 29');
    expect(svg.props.width).toBe(170);
    expect(svg.props.height).toBe(58);
    act(() => tree.unmount());
  });

  it('크기는 crispDp(w × scale, w, ratio) 규칙이다', () => {
    const { svg, tree } = renderLogo({ variant: 'planet', scale: 1 }, 2.625);
    expect(svg.props.viewBox).toBe('0 0 112 84');
    expect(svg.props.width).toBe(crispDp(112, 112, 2.625));
    expect(svg.props.height).toBe(crispDp(84, 84, 2.625));
    expect(svg.props.width).toBe((112 * 3) / 2.625);
    act(() => tree.unmount());
  });

  it('가로·세로가 같은 물리 픽셀 정수배로 맞는다', () => {
    for (const variant of ['text', 'planet']) {
      const { w, h } = LOGOS[variant];
      for (const ratio of [0.75, 1, 1.5, 1.75, 2, 2.625, 2.75, 3, 3.5, 4]) {
        for (const scale of [1, 2, 3]) {
          const { svg, tree } = renderLogo({ variant, scale }, ratio);
          const k = Math.max(1, Math.round(scale * ratio));
          expect(svg.props.width * ratio).toBeCloseTo(w * k, 9);
          expect(svg.props.height * ratio).toBeCloseTo(h * k, 9);
          act(() => tree.unmount());
        }
      }
    }
  });

  it.each(['text', 'planet'])('%s 로고 층을 데이터 순서·색 그대로 그린다', (variant) => {
    const { paths, tree } = renderLogo({ variant });
    expect(paths).toEqual(LOGOS[variant].layers.map(({ color, d }) => ({ color, d })));
    act(() => tree.unmount());
  });

  it('접근성 이름은 기본 "덤핏"이다', () => {
    const { svg, tree } = renderLogo({});
    expect(svg.props.accessible).toBe(true);
    expect(svg.props.accessibilityRole).toBe('image');
    expect(svg.props.accessibilityLabel).toBe('덤핏');
    act(() => tree.unmount());
  });

  it('로그인 화면 값(planet ×2, title "덤핏 로고")으로 그려진다', () => {
    const { svg, tree } = renderLogo({ variant: 'planet', scale: 2, title: '덤핏 로고' }, 3);
    expect(svg.props.accessibilityLabel).toBe('덤핏 로고');
    expect(svg.props.width).toBe(224);
    expect(svg.props.height).toBe(168);
    act(() => tree.unmount());
  });

  it('title을 비우면 장식으로 숨긴다', () => {
    const { svg, tree } = renderLogo({ title: '' });
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.accessibilityElementsHidden).toBe(true);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(svg.props.accessibilityLabel).toBeUndefined();
    act(() => tree.unmount());
  });

  it.each([1.5, 0, -2])('정수 1 이상이 아닌 scale %s은 console.error', (scale) => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { tree } = renderLogo({ scale });
    expect(err).toHaveBeenCalledWith('PixelLogo: scale must be a positive integer');
    act(() => tree.unmount());
  });

  it('없는 variant는 throw', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderLogo({ variant: 'nope' })).toThrow('PixelLogo: unknown variant "nope"');
    expect(() => renderLogo({ variant: 'toString' })).toThrow('PixelLogo: unknown variant "toString"');
  });
});
