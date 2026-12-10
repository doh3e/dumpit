import { Fragment, useEffect, useState } from 'react';
import { BackHandler, PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { HOME } from '../../layout/homeMetrics';
import type { SpriteEntry } from '../../shop/spriteRegistry';
import { hhmm } from '../../tasks/dates';
import {
  activeHours,
  chromeTextWidth,
  clusterOrbitDots,
  layoutOrbitDots,
  orbitLabelGap,
  orbitPos,
  planetCoversLabel,
  type OrbitCluster,
  type OrbitDot,
  type OrbitItem,
} from '../../tasks/orbit';
import { minutesText } from '../../tasks/taskTabs';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import { crispDp } from '../common/PixelGlyph';
import { PixelSprite } from '../shop/PixelSprite';

type Props = {
  startHour: number | null | undefined;
  endHour: number | null | undefined;
  /** 부모가 분 단위로 넘긴다(useMinuteClock) */
  now: Date;
  /** 오늘 마감 할 일(끝낸 것 포함) */
  items: OrbitItem[];
  planet: SpriteEntry;
  /** 히어로의 "지금 할 일" — 마감색으로 칠한다 */
  hotId: string | null;
};

const SIDE = 2;
const LINE_TOP = 46;
const END_TOP = 26;
const DOT = 12;
const DOT_TOP = 41;
const RING = 18;
const TIME_TOP = 58;
const PLANET_TOP = 12;
const NOW_TOP = -6;
const LABEL_BOX = 40;
const TIP_BOTTOM = 60;
const HIT_TOP = DOT_TOP + DOT / 2 - MIN_TOUCH / 2;
// 홈 ScrollView 좌우 여백(contentFrame 기본 16) + 틀 좌우 여백(SIDE)과 같아야 한다 — 줄 끝 영역·글자를 화면 안에 둔다
const EDGE_ROOM = 18;

function dotName({ item, time }: OrbitDot): string {
  const minutes = minutesText(item.minutes);
  return `${item.title}, ${time} 마감${minutes ? `, ${minutes}` : ''}${item.done ? ', 끝냄' : ''}`;
}

function dueLine({ item, time }: OrbitDot): string {
  const minutes = minutesText(item.minutes);
  return minutes ? `${time} 마감 · ${minutes}` : `${time} 마감`;
}

const clusterKey = (cluster: OrbitCluster) => cluster.dots.map((dot) => dot.item.id).join('|');

/** 홈 궤도선 — 활동시간 가로선, 오늘 마감 점, 지금 위치의 장착 행성. 웹 OrbitLine.jsx와 같은 규칙이다 */
export function OrbitLine({ startHour, endHour, now, items, planet, hotId }: Props) {
  const { colors, fonts } = useTheme();
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tipSize, setTipSize] = useState<{ id: string; width: number } | null>(null);

  const { start, end } = activeHours(startHour, endHour);
  const dots = layoutOrbitDots(items, start, end, orbitLabelGap(width, 11 * fontScale));
  const nowPos = orbitPos(now, start, end);
  const planetDp = crispDp(32, 32, PixelRatio.get());
  // 큰 글자에서 시각·"지금"이 상자보다 넓어져 줄바꿈되지 않게 상자를 넓힌다(기본 크기에서는 40)
  const timeText = chromeTextWidth('00:00', 11 * fontScale);
  const nowText = chromeTextWidth('지금', 12 * fontScale);
  const timeBox = Math.max(LABEL_BOX, Math.ceil(timeText) + 4);
  const nowBox = Math.max(LABEL_BOX, Math.ceil(nowText) + 4);
  // 줄 끝 글자가 화면 밖으로 나가지 않게 글자 가운데를 틀 ±EDGE_ROOM 안으로 미는 양(dp). 기본 글자 크기에서는 0이다
  const edgeShift = (pos: number, textWidth: number) => {
    if (!(width > 0)) return 0;
    const x = (pos / 100) * width;
    return Math.min(Math.max(x, -EDGE_ROOM + textWidth / 2), width + EDGE_ROOM - textWidth / 2) - x;
  };

  // 행성은 옮기지 않는다 — 줄 끝 글자를 덮으면 그 글자만 숨긴다(장식 글자, 시각은 그룹 이름이 전한다)
  const startLabel = `${start}시`;
  const endLabel = `${end}시`;
  const startWidth = chromeTextWidth(startLabel, 11 * fontScale);
  const endWidth = chromeTextWidth(endLabel, 11 * fontScale);
  const hideStart = width > 0 && planetCoversLabel(nowPos, planetDp, width, { left: -SIDE, width: startWidth });
  const hideEnd = width > 0 && planetCoversLabel(nowPos, planetDp, width, { left: width + SIDE - endWidth, width: endWidth });

  // 틀을 재기 전에는 묶음이 없다(점 영역은 첫 onLayout 뒤에 생긴다)
  const clusters = clusterOrbitDots(dots, width, { target: MIN_TOUCH, edgeRoom: EDGE_ROOM });
  const open = openId == null ? null : clusters.find((cluster) => clusterKey(cluster) === openId) ?? null;
  const openIds = new Set(open ? open.dots.map((dot) => dot.item.id) : []);
  const tipWidth = open && tipSize?.id === openId ? tipSize.width : 0;
  const measured = tipWidth > 0;
  const openX = open ? open.center : 0;
  const tipX = measured ? Math.min(Math.max(openX - tipWidth / 2, -SIDE), width - tipWidth + SIDE) : 0;

  const tipOpen = open != null;
  // 뒤로 버튼은 말풍선부터 닫는다. 열린 동안만 구독해야 닫힌 뒤의 뒤로(탭·앱 이동)를 가로채지 않는다
  useEffect(() => {
    if (!tipOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenId(null);
      return true;
    });
    return () => sub.remove();
  }, [tipOpen]);

  const close = () => setOpenId(null);
  const toggle = (id: string) => setOpenId((current) => (current === id ? null : id));
  const chromeText = { fontFamily: fonts.chrome, color: colors.sub };

  return (
    <View
      testID="home-orbit"
      style={styles.frame}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityLabel={`활동 시간 ${start}시부터 ${end}시까지, 지금 ${hhmm(now)}`}
      />
      {open ? (
        // 말풍선이 열린 동안 화면 다른 곳을 누르면 닫는다(웹의 바깥 mousedown). 틀이 늘 zIndex 1이라 뒤 형제(목록)까지 덮는다.
        // 점 영역보다 먼저 그려야 점 누름을 가로채지 않는다
        <Pressable
          testID="orbit-dismiss"
          onPressIn={close}
          accessible={false}
          importantForAccessibility="no"
          collapsable={false}
          style={{ position: 'absolute', top: -screenH, bottom: -screenH, left: -screenW, right: -screenW }}
        />
      ) : null}
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PixelDots color={colors.sub} style={styles.rail} />
        <View testID="orbit-passed" style={[styles.passed, { width: `${nowPos}%`, backgroundColor: colors.accentFill }]} />
        <Text style={[styles.end, chromeText, { left: -SIDE, opacity: hideStart ? 0 : 1 }]}>{startLabel}</Text>
        <Text style={[styles.end, chromeText, { right: -SIDE, opacity: hideEnd ? 0 : 1 }]}>{endLabel}</Text>
        {dots.map((dot) => {
          const { item } = dot;
          const left = `${dot.pos}%` as const;
          const hot = !item.done && item.id === hotId;
          const fill = item.done ? colors.accentFill : hot ? colors.warn : colors.card;
          const border = item.done ? colors.accentFill : hot ? colors.warnText : colors.pxLine;
          return (
            <Fragment key={item.id}>
              {openIds.has(item.id) ? (
                <View testID={`orbit-ring-${item.id}`} style={[styles.ring, { left, backgroundColor: colors.accentSoft }]} />
              ) : null}
              <View testID={`orbit-dot-${item.id}`} style={[styles.dot, { left, backgroundColor: fill, borderColor: border }]} />
              <Text
                style={[
                  styles.time,
                  chromeText,
                  {
                    left,
                    width: timeBox,
                    marginLeft: -timeBox / 2 + edgeShift(dot.pos, timeText),
                    opacity: dot.labelHidden ? 0 : 1,
                  },
                  hot && { color: colors.warnText },
                ]}
              >
                {dot.time}
              </Text>
            </Fragment>
          );
        })}
        <View
          testID="orbit-planet"
          style={[styles.planet, { left: `${nowPos}%`, marginLeft: -planetDp / 2, width: planetDp, height: planetDp }]}
        >
          <PixelSprite sprite={planet} size={planetDp} />
        </View>
        <Text
          style={[
            styles.now,
            {
              left: `${nowPos}%`,
              width: nowBox,
              marginLeft: -nowBox / 2 + edgeShift(nowPos, nowText),
              fontFamily: fonts.displayBold,
              color: colors.accentText,
            },
          ]}
        >
          지금
        </Text>
      </View>
      {clusters.map((cluster) => {
        const key = clusterKey(cluster);
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={cluster.dots.map(dotName).join(' / ')}
            onPress={() => toggle(key)}
            style={[styles.hit, { left: cluster.left, width: cluster.width }]}
          />
        );
      })}
      {open ? (
        <View
          testID="orbit-tip-layer"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.tipLayer}
        >
          <View
            key={clusterKey(open)}
            testID="orbit-tip"
            onLayout={(e) => {
              const id = clusterKey(open);
              const w = e.nativeEvent.layout.width;
              setTipSize((current) => (current?.id === id && current.width === w ? current : { id, width: w }));
            }}
            style={{ opacity: measured ? 1 : 0, transform: [{ translateX: tipX + SIDE }] }}
          >
            <PixelFrame
              color={colors.pxLine}
              drop={{ color: colors.pxLine, height: 6, opacity: 0.18 }}
              style={[styles.tipBox, { backgroundColor: colors.card }]}
            >
              {open.dots.length === 1 ? (
                <>
                  <Text numberOfLines={2} style={[styles.tipTitle, { fontFamily: fonts.displayBold, color: colors.fg }]}>
                    {open.dots[0].item.title}
                  </Text>
                  <Text style={[styles.tipMeta, chromeText]}>{dueLine(open.dots[0])}</Text>
                </>
              ) : (
                open.dots.map((dot, i) => (
                  <View key={dot.item.id} style={[styles.tipRow, i > 0 && styles.tipRowNext]}>
                    <Text
                      numberOfLines={1}
                      style={[styles.tipTitle, styles.tipRowTitle, { fontFamily: fonts.displayBold, color: colors.fg }]}
                    >
                      {dot.item.title}
                    </Text>
                    <Text style={[styles.tipRowMeta, chromeText]}>{dueLine(dot)}</Text>
                  </View>
                ))
              )}
            </PixelFrame>
            <View
              testID="orbit-tip-tail-top"
              style={[styles.tail, { bottom: -6, left: openX - tipX - 4, width: 8, height: 4, backgroundColor: colors.pxLine }]}
            />
            <View
              testID="orbit-tip-tail-tip"
              style={[styles.tail, { bottom: -8, left: openX - tipX - 2, width: 4, height: 2, backgroundColor: colors.pxLine }]}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: HOME.orbitHeight,
    marginTop: HOME.orbitTop,
    marginBottom: HOME.orbitBottom,
    marginHorizontal: SIDE,
    zIndex: 1,
  },
  rail: { position: 'absolute', top: LINE_TOP, left: 0, right: 0 },
  passed: { position: 'absolute', top: LINE_TOP, left: 0, height: 2 },
  end: { position: 'absolute', top: END_TOP, fontSize: 11, lineHeight: 17 },
  ring: { position: 'absolute', top: DOT_TOP - (RING - DOT) / 2, width: RING, height: RING, marginLeft: -RING / 2 },
  dot: { position: 'absolute', top: DOT_TOP, width: DOT, height: DOT, marginLeft: -DOT / 2, borderWidth: 2 },
  time: { position: 'absolute', top: TIME_TOP, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  planet: { position: 'absolute', top: PLANET_TOP },
  now: { position: 'absolute', top: NOW_TOP, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  hit: { position: 'absolute', top: HIT_TOP, height: MIN_TOUCH },
  tipLayer: { position: 'absolute', left: -SIDE, right: -SIDE, bottom: TIP_BOTTOM, alignItems: 'flex-start' },
  tipBox: { paddingVertical: 8, paddingHorizontal: 12 },
  tipTitle: { fontSize: 14, lineHeight: 20 },
  tipMeta: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  tipRow: { flexDirection: 'row', alignItems: 'center', columnGap: 8 },
  tipRowNext: { marginTop: 2 },
  tipRowTitle: { flexShrink: 1 },
  tipRowMeta: { fontSize: 12, lineHeight: 17, flexShrink: 0 },
  tail: { position: 'absolute' },
});
