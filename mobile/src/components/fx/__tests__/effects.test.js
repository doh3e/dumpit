import React from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockAnimations = [];
const mockSharedValues = [];
let mockReduceMotion = false;
let mockEquipped = 'celeb.shooting-star';
const mockViewport = { width: 360, height: 800, scale: 1, fontScale: 1 };
const mockCancelAnimation = jest.fn();
const mockTheme = {
  current: {
    colors: {
      accent: '#aa0000', starlight: '#0000aa', card: '#fff', edge: '#222',
      shadowHero: '#333', shadowSm: '#444', fg: '#111', sub: '#555',
      accentText: '#990000', dangerText: '#b00020',
    },
    fonts: { chrome: 'Chrome', displayBold: 'Display', body: 'Body' },
  },
};

jest.mock('react-native-reanimated', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: { View: 'AnimatedView', Image: 'AnimatedImage' },
    Easing: { linear: 'linear', quad: 'quad', out: (value) => value },
    FadeInUp: { springify: () => ({ damping: () => 'fade-in' }) },
    FadeOut: { duration: () => 'fade-out' },
    cancelAnimation: (...args) => mockCancelAnimation(...args),
    runOnJS: (callback) => callback,
    useAnimatedStyle: (factory) => factory(),
    useReducedMotion: () => mockReduceMotion,
    useSharedValue: (initial) => {
      const value = ReactActual.useRef({ value: initial }).current;
      if (!mockSharedValues.includes(value)) mockSharedValues.push(value);
      return value;
    },
    withTiming: (toValue, config, callback) => {
      mockAnimations.push({ toValue, config, callback });
      return toValue;
    },
  };
});
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockViewport }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 24 }) }));
jest.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ me: { equipments: { CELEBRATION: mockEquipped } } }) }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme.current }));

const { TOTAL_MS } = require('../../../celebration/motions');
const { CelebrationOverlay } = require('../CelebrationOverlay');
const { CoinPop } = require('../CoinPop');
const { PixelBurst } = require('../PixelBurst');

describe('완료 효과 수명', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllTimers();
    jest.clearAllMocks();
    mockAnimations.length = 0;
    mockSharedValues.length = 0;
    mockReduceMotion = false;
    mockEquipped = 'celeb.shooting-star';
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it.each([
    ['코인 튀김', CoinPop, { x: 10, y: 10, amount: 38, duration: 1100 }],
    ['전체 완주', CelebrationOverlay, { duration: TOTAL_MS }],
  ])('%s는 callback 교체로 타이머를 재시작하지 않고 종료 시 최신 callback만 호출한다', (_name, Component, props) => {
    const first = jest.fn();
    const latest = jest.fn();
    let tree;
    act(() => {
      tree = create(<React.StrictMode><Component {...props} onDone={first} /></React.StrictMode>);
    });
    act(() => {
      jest.advanceTimersByTime(Math.floor(props.duration / 2));
    });

    act(() => {
      tree.update(<React.StrictMode><Component {...props} onDone={latest} /></React.StrictMode>);
    });
    act(() => {
      jest.advanceTimersByTime(Math.ceil(props.duration / 2) - 1);
    });
    expect(first).not.toHaveBeenCalled();
    expect(latest).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('타이머 효과는 unmount 뒤 callback을 호출하지 않는다', () => {
    const coinDone = jest.fn();
    const celebrationDone = jest.fn();
    let coin;
    let celebration;
    act(() => {
      coin = create(<CoinPop x={10} y={10} amount={3} onDone={coinDone} />);
      celebration = create(<CelebrationOverlay onDone={celebrationDone} />);
    });
    act(() => {
      coin.unmount();
      celebration.unmount();
    });
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(coinDone).not.toHaveBeenCalled();
    expect(celebrationDone).not.toHaveBeenCalled();
  });

  it('PixelBurst는 실제 난수 geometry를 인스턴스당 한 번만 만들고 테마 색만 갱신한다', () => {
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const firstDone = jest.fn();
    const latestDone = jest.fn();
    let tree;
    try {
      act(() => { tree = create(<PixelBurst x={10} y={20} onDone={firstDone} />); });
      expect(mockAnimations).toHaveLength(1);
      expect(mockAnimations[0].config.duration).toBe(600);

      act(() => { tree.update(<PixelBurst x={10} y={20} onDone={latestDone} />); });
      const beforeTheme = tree.root.findAllByType('AnimatedView');
      expect(beforeTheme).toHaveLength(10);
      expect(random).toHaveBeenCalledTimes(30);
      expect(beforeTheme[0].props.style[0]).toEqual(expect.objectContaining({
        width: 6,
        height: 6,
        backgroundColor: '#aa0000',
      }));
      const transforms = beforeTheme.map((particle) => particle.props.style[1].transform);

      mockTheme.current = {
        ...mockTheme.current,
        colors: { ...mockTheme.current.colors, accent: '#bb0000', starlight: '#0000bb' },
      };
      act(() => { tree.update(<PixelBurst x={10} y={20} onDone={latestDone} />); });
      const afterTheme = tree.root.findAllByType('AnimatedView');
      expect(afterTheme.map((particle) => particle.props.style[1].transform)).toEqual(transforms);
      expect(afterTheme.map((particle) => particle.props.style[0].backgroundColor)).toEqual([
        '#bb0000', '#0000bb', '#0000bb', '#bb0000', '#0000bb',
        '#0000bb', '#bb0000', '#0000bb', '#0000bb', '#bb0000',
      ]);
      expect(random).toHaveBeenCalledTimes(30);
      expect(mockAnimations).toHaveLength(1);

      act(() => { mockAnimations[0].callback(true); });
      expect(firstDone).not.toHaveBeenCalled();
      expect(latestDone).toHaveBeenCalledTimes(1);
      act(() => tree.unmount());
    } finally {
      random.mockRestore();
    }
  });

  it('PixelBurst는 StrictMode cleanup과 unmount 뒤 완료 callback을 호출하지 않는다', () => {
    const onDone = jest.fn();
    let tree;
    act(() => { tree = create(<React.StrictMode><PixelBurst x={0} y={0} onDone={onDone} /></React.StrictMode>); });

    act(() => { mockAnimations.forEach((animation) => animation.callback(true)); });
    expect(onDone).toHaveBeenCalledTimes(1);

    const callbacks = mockAnimations.map((animation) => animation.callback);
    act(() => tree.unmount());
    act(() => { callbacks.forEach((callback) => callback(true)); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(mockCancelAnimation).toHaveBeenCalled();
  });
});

describe('코인 튀김', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockAnimations.length = 0;
    mockSharedValues.length = 0;
    mockReduceMotion = false;
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const popOf = (tree) => tree.root.find((n) => n.type === 'AnimatedView');
  const amountOf = (tree) => tree.root.findByType(Text);

  it('(x, y) 가운데에 코인과 +N을 accentText로 띄우고 1100ms 동안 28dp 떠오르며 사라진다', () => {
    const onDone = jest.fn();
    let tree;
    act(() => { tree = create(<CoinPop x={200} y={300} amount={38} onDone={onDone} />); });
    const pop = popOf(tree);
    const box = StyleSheet.flatten(pop.props.style);
    expect(pop.props.pointerEvents).toBe('none');
    expect(pop.props.accessibilityElementsHidden).toBe(true);
    expect(pop.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(box.position).toBe('absolute');
    expect(box.left + box.width / 2).toBe(200);
    expect(box.top + 26 / 2).toBe(300);
    expect(tree.root.findAllByType('Svg')).toHaveLength(1);
    expect(amountOf(tree).props.children).toBe('+38');
    expect(StyleSheet.flatten(amountOf(tree).props.style)).toEqual(expect.objectContaining({
      fontFamily: 'Chrome', fontSize: 22, lineHeight: 26, color: '#990000',
    }));

    expect(mockAnimations).toHaveLength(1);
    expect(mockAnimations[0].toValue).toBe(1);
    expect(mockAnimations[0].config.duration).toBe(1100);
    const at = (value) => {
      mockSharedValues[0].value = value;
      act(() => { tree.update(<CoinPop x={200} y={300} amount={38} onDone={onDone} />); });
      return StyleSheet.flatten(popOf(tree).props.style);
    };
    expect(at(0)).toEqual(expect.objectContaining({ opacity: 1, transform: [{ translateY: 0 }] }));
    expect(at(1)).toEqual(expect.objectContaining({ opacity: 0, transform: [{ translateY: -28 }] }));

    act(() => { jest.advanceTimersByTime(1099); });
    expect(onDone).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('음수는 ASCII -N을 dangerText로', () => {
    let tree;
    act(() => { tree = create(<CoinPop x={0} y={0} amount={-38} onDone={jest.fn()} />); });
    expect(amountOf(tree).props.children).toBe('-38');
    expect(StyleSheet.flatten(amountOf(tree).props.style).color).toBe('#b00020');
    act(() => tree.unmount());
  });

  it('동작 줄이기면 움직이지 않고 1100ms 뒤 onDone', () => {
    mockReduceMotion = true;
    const onDone = jest.fn();
    let tree;
    act(() => { tree = create(<CoinPop x={0} y={0} amount={5} onDone={onDone} />); });
    expect(mockAnimations).toHaveLength(0);
    expect(StyleSheet.flatten(popOf(tree).props.style)).toEqual(expect.objectContaining({ opacity: 1, transform: [{ translateY: 0 }] }));
    act(() => { jest.advanceTimersByTime(1100); });
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('하트 축하 렌더링', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockAnimations.length = 0;
    mockSharedValues.length = 0;
    mockReduceMotion = false;
    mockEquipped = 'celeb.shooting-star';
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it.each([undefined, 'celeb.shooting-star'])('장착/미리보기(%s)는 안전 영역 높이에 하트를 배치하고 1.7초 동안 위로 올린다', (codeOverride) => {
    const onDone = jest.fn();
    let tree;
    if (codeOverride) mockEquipped = 'celeb.meteor-shower';
    act(() => { tree = create(<CelebrationOverlay codeOverride={codeOverride} onDone={onDone} />); });
    expect(tree.root.findAllByType('AnimatedImage')).toHaveLength(14);
    expect(mockAnimations).toHaveLength(1);
    expect(mockAnimations[0].config.duration).toBe(2300);
    const at = (elapsed) => {
      mockSharedValues[0].value = elapsed / TOTAL_MS;
      act(() => { tree.update(<CelebrationOverlay codeOverride={codeOverride} onDone={onDone} />); });
      return tree.root.findAllByType('AnimatedImage').map(p => StyleSheet.flatten(p.props.style));
    };
    const initial = at(0);
    expect(initial[0].top).toBeCloseTo(776 * 0.39);
    expect(initial[3].top).toBeCloseTo(776 * 0.69);
    expect(initial[0].opacity).toBe(0);
    expect(initial[1].opacity).toBe(0);
    const mid = at(850);
    expect(mid[0].opacity).toBe(1);
    expect(mid[0].transform.find(t => 'translateY' in t).translateY).toBeLessThan(0);
    expect(mid[0].transform.find(t => 'translateX' in t).translateX).toBeLessThan(0);
    expect(mid[1].transform.find(t => 'translateX' in t).translateX).toBeGreaterThan(0);
    const end = at(1700);
    expect(end[0].opacity).toBe(0);
    expect(end[0].transform).toEqual(expect.arrayContaining([{ translateY: -135 }, { translateX: -18 }]));
    act(() => { jest.advanceTimersByTime(2299); });
    expect(onDone).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
    expect(jest.getTimerCount()).toBe(0);
  });

  it('모션 감소에서는 정적인 하트 3개와 배너만 표시하고 종료 타이머를 정리한다', () => {
    mockReduceMotion = true;
    const onDone = jest.fn();
    let tree;
    act(() => { tree = create(<CelebrationOverlay onDone={onDone} />); });
    expect(tree.root.findAllByType('AnimatedImage')).toHaveLength(0);
    const hearts = tree.root.findAllByType(Image);
    expect(hearts).toHaveLength(3);
    hearts.forEach(heart => expect(heart.props.source).toBe(require('../../../../assets/shop/sticker_heart.png')));
    // 히어로 완주 문구와 같고 느낌표가 없다(설계 §2-5)
    expect(tree.root.findByType(Text).props.children).toBe('오늘 할 일을 다 끝냈어요');
    act(() => tree.unmount());
    expect(jest.getTimerCount()).toBe(0);
    act(() => { jest.advanceTimersByTime(TOTAL_MS); });
    expect(onDone).not.toHaveBeenCalled();
  });
});
