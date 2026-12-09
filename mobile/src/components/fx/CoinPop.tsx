import { useEffect, useRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/useTheme';
import PixelGlyph from '../common/PixelGlyph';

const POP_MS = 1100;
const RISE = 28;
const LINE = 26;
// 가운데 맞춤용 고정 폭 — 글자 크기를 키워도 "+999"가 들어가는 너비
const WIDTH = 160;

/** 코인 증감 튀김 — (x, y)는 화면 좌표의 가운데. 웹 CoinPop.jsx와 같은 1.1초·28px 상승이다. */
export function CoinPop({ x, y, amount, onDone }: { x: number; y: number; amount: number; onDone: () => void }) {
  const { colors, fonts } = useTheme();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    // 동작 줄이기에서는 움직이지 않고 같은 시간 뒤 사라진다(withTiming은 줄이기에서 끝값으로 바로 가므로 아예 돌리지 않는다).
    if (!reduceMotion) progress.value = withTiming(1, { duration: POP_MS, easing: Easing.out(Easing.quad) });
    const timer = setTimeout(() => onDoneRef.current(), POP_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [progress, reduceMotion]);

  const motion = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ translateY: 0 - RISE * progress.value }],
  }));

  const negative = amount < 0;
  // U+2212(−)는 둥근모 서브셋에 없다 — ASCII 하이픈을 쓴다.
  const text = negative ? `-${Math.abs(amount)}` : `+${amount}`;
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.pop, { left: x - WIDTH / 2, top: y - LINE / 2 }, motion]}
    >
      <PixelGlyph name="coin" size={24} />
      <Text style={[styles.amount, { fontFamily: fonts.chrome, color: negative ? colors.dangerText : colors.accentText }]}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pop: {
    position: 'absolute',
    width: WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 3,
    zIndex: 35,
  },
  amount: { fontSize: 22, lineHeight: LINE },
});
