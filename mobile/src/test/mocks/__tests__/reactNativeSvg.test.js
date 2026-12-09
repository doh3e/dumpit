const { describe, expect, it } = require('@jest/globals');
const Svg = require('react-native-svg').default;
const { Path, Rect, G, Circle } = require('react-native-svg');

describe('공용 react-native-svg 목', () => {
  it('모든 구성요소가 문자열로 정의된다', () => {
    for (const c of [Svg, Path, Rect, G, Circle]) {
      expect(typeof c).toBe('string');
    }
    expect(require('react-native-svg').Rect).toBe('Rect');
  });
});
