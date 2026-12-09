import { Fragment, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { HOME } from '../../layout/homeMetrics';
import type { SpriteEntry } from '../../shop/spriteRegistry';
import { hhmm } from '../../tasks/dates';
import {
  activeHours,
  chromeTextWidth,
  layoutOrbitDots,
  orbitLabelGap,
  orbitPos,
  planetCoversLabel,
  type OrbitDot,
  type OrbitItem,
} from '../../tasks/orbit';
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

type Span = { left: number; width: number };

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
// 홈 ScrollView 좌우 여백(contentFrame 기본 16) + 틀 좌우 여백(SIDE)과 같아야 한다 — 줄 끝 점의 누르는 영역을 화면 안으로 민다
const EDGE_ROOM = 18;

const minutesText = (minutes: number | null) =>
  minutes != null && Number.isFinite(minutes) && minutes > 0 ? `${minutes}분 소요` : null;

function dotName({ item, time }: OrbitDot): string {
  const minutes = minutesText(item.minutes);
  return `${item.title}, ${time} 마감${minutes ? `, ${minutes}` : ''}${item.done ? ', 끝냄' : ''}`;
}

/**
 * 점마다 누르는 영역(틀 왼쪽 기준 dp). 이웃 영역과 겹치면 겹친 구간 가운데에서 나눠 가까운 점이 잡히게 한다 —
 * 48dp를 그대로 겹치면 뒤 점의 영역이 앞 점 위를 덮어 누름을 가로챈다.
 * 점 상자끼리 겹칠 만큼 붙은 점들은 한 묶음 영역을 똑같이 나눈다. 폭 0인 점은 TalkBack이 건너뛴다.
 */
function dotTargets(centers: number[], width: number): Span[] {
  const groups: { first: number; last: number; size: number }[] = [];
  for (const c of centers) {
    const group = groups[groups.length - 1];
    if (group && c - group.last < DOT) {
      group.last = c;
      group.size += 1;
    } else {
      groups.push({ first: c, last: c, size: 1 });
    }
  }
  const spans = groups.map(({ first, last }) => {
    let lo = first - MIN_TOUCH / 2;
    let hi = last + MIN_TOUCH / 2;
    if (lo < -EDGE_ROOM) {
      lo = -EDGE_ROOM;
      hi = Math.max(hi, lo + MIN_TOUCH);
    }
    if (hi > width + EDGE_ROOM) {
      hi = width + EDGE_ROOM;
      lo = Math.min(lo, hi - MIN_TOUCH);
    }
    return { lo, hi };
  });
  for (let i = 1; i < groups.length; i++) {
    if (spans[i - 1].hi > spans[i].lo) {
      // 겹친 구간의 가운데 — 둘 다 밀리지 않았으면 두 점 가운데와 같고, 줄 끝에서 밀린 영역은 겹침을 반씩 나눈다
      const mid = (spans[i - 1].hi + spans[i].lo) / 2;
      spans[i - 1].hi = mid;
      spans[i].lo = mid;
    }
  }
  return groups.flatMap((group, i) => {
    const share = (spans[i].hi - spans[i].lo) / group.size;
    return Array.from({ length: group.size }, (_, k) => ({ left: spans[i].lo + k * share, width: share }));
  });
}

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
  const boxFor = (text: string, size: number) => Math.max(LABEL_BOX, Math.ceil(chromeTextWidth(text, size * fontScale)) + 4);
  const timeBox = boxFor('00:00', 11);
  const nowBox = boxFor('지금', 12);

  // 행성은 옮기지 않는다 — 줄 끝 글자를 덮으면 그 글자만 숨긴다(장식 글자, 시각은 그룹 이름이 전한다)
  const startLabel = `${start}시`;
  const endLabel = `${end}시`;
  const startWidth = chromeTextWidth(startLabel, 11 * fontScale);
  const endWidth = chromeTextWidth(endLabel, 11 * fontScale);
  const hideStart = width > 0 && planetCoversLabel(nowPos, planetDp, width, { left: -SIDE, width: startWidth });
  const hideEnd = width > 0 && planetCoversLabel(nowPos, planetDp, width, { left: width + SIDE - endWidth, width: endWidth });

  const centers = dots.map((dot) => (dot.pos / 100) * width);
  const targets = width > 0 ? dotTargets(centers, width) : null;

  const open = openId == null ? null : dots.find((dot) => dot.item.id === openId) ?? null;
  const tipWidth = open && tipSize?.id === open.item.id ? tipSize.width : 0;
  const measured = tipWidth > 0 && width > 0;
  const openX = open ? (open.pos / 100) * width : 0;
  const tipX = measured ? Math.min(Math.max(openX - tipWidth / 2, -SIDE), width - tipWidth + SIDE) : 0;
  const openMinutes = open ? minutesText(open.item.minutes) : null;

  const close = () => setOpenId(null);
  const toggle = (id: string) => setOpenId((current) => (current === id ? null : id));
  const chromeText = { fontFamily: fonts.chrome, color: colors.sub };

  return (
    <View
      testID="home-orbit"
      style={[styles.frame, open && styles.raised]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityLabel={`활동 시간 ${start}시부터 ${end}시까지, 지금 ${hhmm(now)}`}
      />
      {open ? (
        // 말풍선이 열린 동안 화면 다른 곳을 누르면 닫는다(웹의 바깥 mousedown). 뒤 형제(목록)까지 덮도록 틀을 zIndex로 올린다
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
              {open?.item.id === item.id ? (
                <View testID={`orbit-ring-${item.id}`} style={[styles.ring, { left, backgroundColor: colors.accentSoft }]} />
              ) : null}
              <View testID={`orbit-dot-${item.id}`} style={[styles.dot, { left, backgroundColor: fill, borderColor: border }]} />
              <Text
                style={[
                  styles.time,
                  chromeText,
                  { left, width: timeBox, marginLeft: -timeBox / 2, opacity: dot.labelHidden ? 0 : 1 },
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
            { left: `${nowPos}%`, width: nowBox, marginLeft: -nowBox / 2, fontFamily: fonts.displayBold, color: colors.accentText },
          ]}
        >
          지금
        </Text>
      </View>
      {dots.map((dot, i) => {
        const target = targets ? targets[i] : { left: -MIN_TOUCH / 2, width: MIN_TOUCH };
        const offset = targets ? target.left - centers[i] : target.left;
        return (
          <Pressable
            key={dot.item.id}
            accessibilityRole="button"
            accessibilityLabel={dotName(dot)}
            onPress={() => toggle(dot.item.id)}
            style={[styles.hit, { left: `${dot.pos}%`, marginLeft: offset, width: target.width }]}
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
            key={open.item.id}
            testID="orbit-tip"
            onLayout={(e) => {
              const id = open.item.id;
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
              <Text numberOfLines={2} style={[styles.tipTitle, { fontFamily: fonts.displayBold, color: colors.fg }]}>
                {open.item.title}
              </Text>
              <Text style={[styles.tipMeta, chromeText]}>
                {openMinutes ? `${open.time} 마감 · ${openMinutes}` : `${open.time} 마감`}
              </Text>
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
  frame: { height: HOME.orbitHeight, marginTop: HOME.orbitTop, marginBottom: HOME.orbitBottom, marginHorizontal: SIDE },
  raised: { zIndex: 1 },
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
  tail: { position: 'absolute' },
});
