import { useEffect } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { SpriteEntry } from '../../shop/spriteRegistry';
import { useTheme } from '../../theme/useTheme';
import { crispDp } from '../common/PixelGlyph';
import { PixelSprite } from '../shop/PixelSprite';

/**
 * 시안 planet_stage()와 웹 FloatingPlanet.jsx의 자리: 64dp 행성은 112×72 무대의 (24, 6)에 있고 별은 행성 바깥이다.
 * 배율 반올림으로 행성이 64보다 커지면(1.25 → 76.8) 무대 오른쪽·아래와 오른쪽 별이 함께 밀려 행성을 담는다.
 */
export const PLANET_STAGE = { left: 24, top: 6, right: 24, bottom: 2, overlap: -4, base: 64, grid: 32 } as const;

const STAR = 2;
// 웹 dump-bob(2.4s steps(1,end)): 0에서 시작해 300ms마다 다음 칸으로 한 번에 옮긴다
const BOB_STEP_MS = 300;
const BOB_PATH = [-1, -2, -3, -4, -3, -2, -1, 0];
// 웹 dump-twinkle(0% 1 · 55% .15 · 75% 1, steps(1,end))과 별마다 주기·음수 지연
const DIM = 0.15;
const TWINKLE = [
  { cycleMs: 3600, leadMs: 0 },
  { cycleMs: 4400, leadMs: 1400 },
  { cycleMs: 3100, leadMs: 2200 },
];

type Step = { delayMs: number; value: number };

export function planetStage(ratio: number): { width: number; height: number } {
  const planet = crispDp(PLANET_STAGE.base, PLANET_STAGE.grid, ratio);
  return {
    width: PLANET_STAGE.left + planet + PLANET_STAGE.right,
    height: PLANET_STAGE.top + planet + PLANET_STAGE.bottom,
  };
}

/** 한 주기를 leadMs만큼 앞당겨 시작했을 때의 첫 불투명도와, 주기 끝까지 기다렸다 바꾸는 단계들(합이 cycleMs) */
export function twinkleSchedule(cycleMs: number, leadMs: number): { initial: number; steps: Step[] } {
  const marks = [{ at: 0.55 * cycleMs, value: DIM }, { at: 0.75 * cycleMs, value: 1 }];
  const start = leadMs % cycleMs;
  const initial = start >= marks[0].at && start < marks[1].at ? DIM : 1;
  const events = marks
    .map((mark) => ({ at: ((mark.at - start + cycleMs) % cycleMs) || cycleMs, value: mark.value }))
    .sort((a, b) => a.at - b.at);
  const steps: Step[] = [];
  let previous = 0;
  for (const event of events) {
    steps.push({ delayMs: Math.round(event.at - previous), value: event.value });
    previous = event.at;
  }
  if (previous < cycleMs) steps.push({ delayMs: Math.round(cycleMs - previous), value: steps[steps.length - 1].value });
  return { initial, steps };
}

function stepped(steps: Step[]) {
  const animations = steps.map((step) => withDelay(step.delayMs, withTiming(step.value, { duration: 0 })));
  return withRepeat(withSequence(...(animations as [number, ...number[]])), -1);
}

function starsFor(size: number) {
  const right = PLANET_STAGE.left + size;
  return [
    { left: 6, top: 18, tone: 'starlight' as const },
    { left: right + 12, top: 8, tone: 'pxDot' as const },
    { left: right + 6, top: PLANET_STAGE.top + size - 14, tone: 'starlight' as const },
  ];
}

type Props = {
  /** 'run'은 정리 중(막대가 차는 동안)만이다. 끝남·오류·환불은 'rest' */
  state: 'run' | 'rest';
  /** 부르는 쪽이 spriteFor(PLANET_SPRITES, me?.equipments?.PLANET)로 고른다(홈 궤도선과 같은 출처) */
  sprite: SpriteEntry;
  reduceMotion: boolean;
};

/** 처리 블록 위 장착 행성(설계 §5). 위아래는 정수 물리 픽셀 계단으로만 움직이고 별 셋이 다른 박자로 깜빡인다 */
export default function FloatingPlanet({ state, sprite, reduceMotion }: Props) {
  const { colors } = useTheme();
  const ratio = PixelRatio.get();
  const size = crispDp(PLANET_STAGE.base, PLANET_STAGE.grid, ratio);
  const stage = planetStage(ratio);
  const moving = state === 'run' && !reduceMotion;

  const bob = useSharedValue(0);
  const star1 = useSharedValue(1);
  const star2 = useSharedValue(1);
  const star3 = useSharedValue(1);

  useEffect(() => {
    if (!moving) return undefined;
    const stars = [star1, star2, star3];
    bob.value = stepped(BOB_PATH.map((k) => ({ delayMs: BOB_STEP_MS, value: PixelRatio.roundToNearestPixel(k) })));
    stars.forEach((star, i) => {
      const { initial, steps } = twinkleSchedule(TWINKLE[i].cycleMs, TWINKLE[i].leadMs);
      star.value = initial;
      star.value = stepped(steps);
    });
    return () => {
      cancelAnimation(bob);
      bob.value = 0;
      stars.forEach((star) => {
        cancelAnimation(star);
        star.value = 1;
      });
    };
  }, [moving, bob, star1, star2, star3]);

  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  const starStyles = [
    useAnimatedStyle(() => ({ opacity: star1.value })),
    useAnimatedStyle(() => ({ opacity: star2.value })),
    useAnimatedStyle(() => ({ opacity: star3.value })),
  ];

  return (
    <View
      testID="planet-stage"
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.stage, stage]}
    >
      <Animated.View
        testID="planet-body"
        style={[styles.abs, { left: PLANET_STAGE.left, top: PLANET_STAGE.top, width: size, height: size }, bobStyle]}
      >
        <PixelSprite sprite={sprite} size={size} paused={!moving} />
      </Animated.View>
      {starsFor(size).map((star, i) => (
        <Animated.View
          key={i}
          testID="planet-star"
          style={[
            styles.abs,
            { left: star.left, top: star.top, width: STAR, height: STAR, backgroundColor: colors[star.tone] },
            starStyles[i],
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { marginBottom: PLANET_STAGE.overlap },
  abs: { position: 'absolute' },
});
