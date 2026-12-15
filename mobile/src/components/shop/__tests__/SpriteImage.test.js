import React from 'react';
import { act, create } from 'react-test-renderer';
import { PixelRatio } from 'react-native';
import { afterEach, expect, it, jest } from '@jest/globals';
import { REWARD_ART } from '../../../assets/pixel/rewards.generated';
import { PLANET_SPRITES } from '../../../shop/spriteRegistry';
import { STICKER_SPRITES } from '../../../tasks/stickers';
import { SpriteImage } from '../SpriteImage';

afterEach(() => jest.restoreAllMocks());

it.each([1, 1.5, 2, 2.625, 3, 4])('밀도 %s에서 12종의 도트 경계가 정수 물리 픽셀로 정렬된다', (density) => {
  jest.spyOn(PixelRatio, 'getPixelSizeForLayoutSize').mockImplementation(dp => Math.round(dp * density));
  expect(Object.keys(REWARD_ART)).toHaveLength(12);
  const sprites = { ...PLANET_SPRITES, ...STICKER_SPRITES };
  for (const [code, art] of Object.entries(REWARD_ART)) {
    const sprite = sprites[code];
    expect(sprite.art).toBe(art);
    for (const size of [32, art.grid === 16 ? 48 : 64, 96]) {
      let tree;
      act(() => { tree = create(<SpriteImage sprite={sprite} size={size} />); });
      const px = Math.round(size * density);
      expect(tree.root.findByType('Svg').props.viewBox).toBe(`0 0 ${px} ${px}`);
      const paths = tree.root.findAllByType('Path');
      expect(paths.map(p => p.props.fill)).toEqual(Object.keys(art.layers));
      for (const path of paths) {
        const runs = path.props.d.match(/M\d+ \d+H\d+V\d+H\d+Z/g);
        expect(runs).toHaveLength(art.layers[path.props.fill].length);
        expect(runs.join('')).toBe(path.props.d);
      }
      act(() => tree.unmount());
    }
  }
});
