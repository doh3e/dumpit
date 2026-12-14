import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  findNodeHandle,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { announce } from '../../a11y/announce';
import { HOME, heroMaxHeight, SHELL } from '../../layout/homeMetrics';
import { useContentFrame } from '../../layout/useContentFrame';
import { useTheme } from '../../theme/useTheme';
import { APP_TOUR_STEPS, type TourStepKey } from '../../tour/tourStore';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';

export type SpotlightRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type Props = {
  visible: boolean;
  step: number;
  onNext: () => void;
  onSkip: () => void;
};

const CARD_MAX_WIDTH = 312;
const CARD_ESTIMATED_HEIGHT = 176;
const SPOT_GAP = 14;

function computeSpotlight(
  key: TourStepKey,
  winW: number,
  winH: number,
  topInset: number,
  bottomInset: number,
  padX: number,
): SpotlightRect {
  const bodyTop = topInset + HOME.appBar;
  const contentW = Math.max(120, winW - padX * 2);
  const heroY = bodyTop + HOME.contentPadTop + HOME.dayTitleLine + HOME.dayTitleGap;
  const heroH = heroMaxHeight();
  const orbitY = heroY + heroH + HOME.orbitTop;
  const tasksY = orbitY + HOME.orbitHeight + HOME.listHeadTop;
  const tabY = Math.max(0, winH - bottomInset - SHELL.tabBar);

  switch (key) {
    case 'hero':
      return { x: Math.max(4, padX - 4), y: heroY - 4, width: contentW + 8, height: heroH + 8 };
    case 'orbit':
      return { x: Math.max(4, padX - 4), y: orbitY - 4, width: contentW + 8, height: HOME.orbitHeight + 8 };
    case 'tasks': {
      const maxH = Math.max(110, tabY - tasksY - 12);
      return {
        x: Math.max(4, padX - 4),
        y: tasksY - 4,
        width: contentW + 8,
        height: Math.min(200, maxH),
      };
    }
    case 'fab':
      return {
        x: Math.max(4, Math.round((winW - 64) / 2)),
        y: Math.max(0, tabY - 10),
        width: 64,
        height: SHELL.tabBar + 10,
      };
    case 'tabs':
      return {
        x: 2,
        y: Math.max(0, tabY - 4),
        width: Math.max(120, winW - 4),
        height: SHELL.tabBar + 4,
      };
  }
}

/**
 * 홈 5단계 화면 둘러보기 안내층(tour_v1 · 결정 15·16).
 * - 덮개 클릭 닫기 금지
 * - 안드로이드 뒤로가기 = 건너뛰기
 * - TalkBack: 'n/5, 제목, 문구'
 * - 마지막 단계(5/5): [건너뛰기] 숨김, '다시 보기: MY › 도움말' + [시작하기]
 */
export function HomeTourOverlay({ visible, step, onNext, onSkip }: Props) {
  const { colors, fonts, scheme } = useTheme();
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const cardHeaderRef = useRef<View>(null);

  const safeIndex = Math.max(0, Math.min(step, APP_TOUR_STEPS.length - 1));
  const current = APP_TOUR_STEPS[safeIndex];
  const stepNum = safeIndex + 1;
  const total = APP_TOUR_STEPS.length;
  const isLast = stepNum === total;
  const spokenSummary = `${stepNum}/${total}, ${current.title}, ${current.body}`;

  useEffect(() => {
    if (!visible) return;
    announce(spokenSummary);
    const timer = setTimeout(() => {
      const tag = cardHeaderRef.current ? findNodeHandle(cardHeaderRef.current) : null;
      if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
    }, 50);
    return () => clearTimeout(timer);
  }, [visible, spokenSummary]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onSkip();
      return true;
    });
    return () => sub.remove();
  }, [visible, onSkip]);

  if (!visible) return null;

  const scrimColor = scheme === 'dark' ? 'rgba(10, 8, 20, 0.75)' : 'rgba(58, 44, 33, 0.55)';
  const padX = typeof frame.paddingLeft === 'number' ? frame.paddingLeft : 16;
  const spot = computeSpotlight(current.key, winW, winH, insets.top, insets.bottom, padX);

  const clampedSpotTop = Math.max(0, Math.min(spot.y, winH));
  const clampedSpotBottom = Math.max(clampedSpotTop, Math.min(spot.y + spot.height, winH));
  const clampedSpotLeft = Math.max(0, Math.min(spot.x, winW));
  const clampedSpotRight = Math.max(clampedSpotLeft, Math.min(spot.x + spot.width, winW));
  const spotHeight = Math.max(0, clampedSpotBottom - clampedSpotTop);
  const spotWidth = Math.max(0, clampedSpotRight - clampedSpotLeft);

  const placeBelow = current.key === 'hero' || current.key === 'tasks';
  const rawCardTop = placeBelow
    ? clampedSpotBottom + SPOT_GAP
    : clampedSpotTop - SPOT_GAP - CARD_ESTIMATED_HEIGHT;
  const minCardTop = insets.top + 16;
  const maxCardTop = Math.max(minCardTop, winH - insets.bottom - CARD_ESTIMATED_HEIGHT - 16);
  const cardTop = Math.max(minCardTop, Math.min(rawCardTop, maxCardTop));
  const cardWidth = Math.min(CARD_MAX_WIDTH, Math.max(240, winW - 32));
  const cardLeft = Math.max(16, Math.round((winW - cardWidth) / 2));

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onSkip}
    >
      <View testID="home-tour-overlay" style={styles.root} accessibilityViewIsModal>
        {/* 덮개 4분할로 가리키는 영역만 뚫는다. 바깥 누르기는 닫히지 않는다. */}
        <Pressable
          testID="tour-backdrop"
          onPress={() => {}}
          accessible={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
        >
          <View
            pointerEvents="none"
            style={[styles.scrimBlock, { top: 0, left: 0, right: 0, height: clampedSpotTop, backgroundColor: scrimColor }]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.scrimBlock,
              { top: clampedSpotTop, left: 0, width: clampedSpotLeft, height: spotHeight, backgroundColor: scrimColor },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.scrimBlock,
              {
                top: clampedSpotTop,
                left: clampedSpotRight,
                right: 0,
                height: spotHeight,
                backgroundColor: scrimColor,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.scrimBlock,
              { top: clampedSpotBottom, left: 0, right: 0, bottom: 0, backgroundColor: scrimColor },
            ]}
          />
        </Pressable>

        {spotWidth > 0 && spotHeight > 0 ? (
          <View
            pointerEvents="none"
            testID={`tour-spot-${current.key}`}
            style={{
              position: 'absolute',
              left: clampedSpotLeft,
              top: clampedSpotTop,
              width: spotWidth,
              height: spotHeight,
            }}
          >
            <PixelFrame color={colors.pxLine} thickness={2} style={StyleSheet.absoluteFill} />
          </View>
        ) : null}

        <View
          style={[
            styles.cardWrap,
            { top: cardTop, left: cardLeft, width: cardWidth },
          ]}
        >
          <PixelFrame
            testID="tour-card"
            color={colors.pxLine}
            thickness={2}
            drop={{ color: colors.pxLine, height: 6, opacity: 0.25 }}
            style={[styles.card, { backgroundColor: colors.card }]}
          >
            <View
              ref={cardHeaderRef}
              accessible
              accessibilityLabel={spokenSummary}
              style={styles.summaryBlock}
            >
              <View style={styles.headerRow}>
                <Text
                  accessibilityRole="header"
                  style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
                >
                  {current.title}
                </Text>
                <Text style={[styles.counter, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  {stepNum} / {total}
                </Text>
              </View>
              <Text style={[styles.body, { color: colors.fg, fontFamily: fonts.body }]}>
                {current.body}
              </Text>
            </View>

            <View style={styles.footer}>
              {isLast ? (
                <Text style={[styles.replayHint, { color: colors.sub, fontFamily: fonts.body }]}>
                  다시 보기: MY › 도움말
                </Text>
              ) : (
                <Pressable
                  onPress={onSkip}
                  accessibilityRole="button"
                  accessibilityLabel="건너뛰기"
                  style={({ pressed }) => [
                    styles.skipBtn,
                    { backgroundColor: pressed ? colors.chip : 'transparent' },
                  ]}
                >
                  <Text style={[styles.skipText, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                    건너뛰기
                  </Text>
                </Pressable>
              )}

              <PixelButton
                label={isLast ? '시작하기' : '다음'}
                onPress={onNext}
              />
            </View>
          </PixelFrame>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrimBlock: {
    position: 'absolute',
  },
  cardWrap: {
    position: 'absolute',
    zIndex: 2,
  },
  card: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 12,
    borderRadius: 0,
  },
  summaryBlock: {
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
  },
  counter: {
    fontSize: 13,
    lineHeight: 20,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  skipBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  skipText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  replayHint: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
});
