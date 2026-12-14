import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { CatalogItem } from '../../api/types';
import { celebrationFor } from '../../celebration/registry';
import { PLANET_SPRITES } from '../../shop/spriteRegistry';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { composeTheme, type Equipments } from '../../theme/compose';
import { mixHex } from '../../theme/mix';
import type { Scheme } from '../../theme/skins';
import { useTheme } from '../../theme/useTheme';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import { TiledImage } from '../common/TiledImage';
import { PixelSprite } from './PixelSprite';

const LOGO_BG = '#CF3B21';
const LOGO_FG = '#FEEAA7';
const GOLD = '#E9B44C';
const PLANET_BASE = '#3E9C98';
const PLANET_SHADE = '#2A6D6E';

type PreviewProps = {
  item: CatalogItem;
  scheme: Scheme;
  actualEquipments: Equipments;
  highContrast?: boolean;
};

function swappedEquipments(actual: Equipments, item: CatalogItem): Equipments {
  const base = actual ? { ...actual } : {};
  if (item.slot) {
    base[item.slot] = item.code;
  }
  return base;
}

function Rect({
  x,
  y,
  w,
  h,
  u,
  color,
  testID,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  u: number;
  color: string;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={{
        position: 'absolute',
        left: x * u,
        top: y * u,
        width: w * u,
        height: h * u,
        backgroundColor: color,
      }}
    />
  );
}

function StepRing({
  x,
  y,
  w,
  h,
  u,
  color,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  u: number;
  color: string;
}) {
  return (
    <>
      <Rect x={x + 1} y={y} w={w - 2} h={1} u={u} color={color} />
      <Rect x={x + 1} y={y + h - 1} w={w - 2} h={1} u={u} color={color} />
      <Rect x={x} y={y + 1} w={1} h={h - 2} u={u} color={color} />
      <Rect x={x + w - 1} y={y + 1} w={1} h={h - 2} u={u} color={color} />
    </>
  );
}

/** 목록용 64px(32칸 ×2) 작은 견본 — 상점 행에서 상품 색·그림을 빠르게 구분 */
export function ShopItemThumb({ item, scheme, actualEquipments, highContrast }: PreviewProps) {
  if (item.slot === 'PLANET' && PLANET_SPRITES[item.code]) {
    return (
      <View style={styles.thumbCenter}>
        <PixelSprite sprite={PLANET_SPRITES[item.code]} size={64} />
      </View>
    );
  }
  if (item.type === 'STICKER' && STICKER_SPRITES[item.code]) {
    return (
      <View style={styles.thumbCenter}>
        <Image source={STICKER_SPRITES[item.code].img} style={styles.stickerThumb} resizeMode="contain" />
      </View>
    );
  }
  if (item.slot === 'CELEBRATION') {
    const size = item.code === 'celeb.bonfire' ? 48 : 64;
    return (
      <View style={styles.thumbCenter}>
        <Image source={celebrationFor(item.code).img} style={{ width: size, height: size }} resizeMode="contain" />
      </View>
    );
  }

  const composed = composeTheme(scheme, swappedEquipments(actualEquipments, item), { highContrast });
  const c = composed.colors;
  const p = composed.pomo;
  const u = 2;

  if (item.slot === 'BACKGROUND') {
    return (
      <PixelFrame color={c.line} style={[styles.thumbBox, { backgroundColor: c.bg }]}>
        {composed.bgPattern ? <TiledImage source={composed.bgPattern} /> : null}
        <Rect x={4} y={4} w={24} h={13} u={u} color={c.card} />
        <StepRing x={3} y={3} w={26} h={15} u={u} color={c.line} />
        <Rect x={6} y={6} w={7} h={7} u={u} color={c.accentFill} />
        <Rect x={8} y={9} w={3} h={1} u={u} color={c.onAccent} />
        <Rect x={16} y={6} w={10} h={2} u={u} color={c.accentText} />
        <Rect x={16} y={10} w={7} h={2} u={u} color={c.fg} />
        <Rect x={2} y={22} w={28} h={7} u={u} color={c.chip} />
        <Rect x={3} y={23} w={11} h={5} u={u} color={c.accentSoft} />
        <Rect x={5} y={25} w={7} h={1} u={u} color={c.onAccentSoft} />
        <Rect x={17} y={25} w={4} h={1} u={u} color={c.fg} />
        <Rect x={23} y={25} w={4} h={1} u={u} color={c.fg} />
      </PixelFrame>
    );
  }

  if (item.slot === 'CHROME') {
    return (
      <PixelFrame color={c.line} style={[styles.thumbBox, { backgroundColor: c.bg }]}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: 32 * u, height: 6 * u, backgroundColor: c.chromeBg, overflow: 'hidden' }}>
          {composed.chromeDeco ? <TiledImage source={composed.chromeDeco} /> : null}
        </View>
        <Rect x={0} y={6} w={32} h={1} u={u} color={c.pxLine} />
        <View style={{ position: 'absolute', left: 0, top: 7 * u, width: 9 * u, height: 25 * u, backgroundColor: c.chromeBg, overflow: 'hidden' }}>
          {composed.chromeDeco ? <TiledImage source={composed.chromeDeco} /> : null}
        </View>
        <Rect x={9} y={7} w={1} h={25} u={u} color={c.pxDot} />
        <Rect x={2} y={2} w={6} h={2} u={u} color={LOGO_BG} />
        <Rect x={1} y={10} w={7} h={3} u={u} color={c.accentSoft} />
        <Rect x={2} y={16} w={5} h={1} u={u} color={c.fg} />
        <Rect x={2} y={20} w={5} h={1} u={u} color={c.fg} />
        <Rect x={15} y={12} w={12} h={7} u={u} color={c.card} />
        <StepRing x={14} y={11} w={14} h={9} u={u} color={c.line} />
        <Rect x={16} y={14} w={8} h={2} u={u} color={c.fg} />
      </PixelFrame>
    );
  }

  // POMODORO
  const restTrack = mixHex(p.restLine, p.rest, 0.22);
  return (
    <PixelFrame color={c.line} style={[styles.thumbBox, { backgroundColor: c.card }]}>
      <Rect x={3} y={4} w={10} h={10} u={u} color={p.focus} testID="pomo-thumb-focus" />
      <Rect x={6} y={6} w={1} h={6} u={u} color={p.onFocus} />
      <Rect x={7} y={7} w={1} h={4} u={u} color={p.onFocus} />
      <Rect x={8} y={8} w={1} h={2} u={u} color={p.onFocus} />
      <Rect x={16} y={8} w={13} h={2} u={u} color={c.line} />
      <Rect x={16} y={8} w={8} h={2} u={u} color={p.focus} />
      <Rect x={2} y={18} w={28} h={11} u={u} color={p.rest} />
      <Rect x={5} y={22} w={22} h={2} u={u} color={restTrack} />
      <Rect x={5} y={22} w={13} h={2} u={u} color={p.restLine} testID="pomo-thumb-restline" />
    </PixelFrame>
  );
}

/**
 * 상품 시트용 큰 견본(96×64칸 ×3 = 288×192, 좁은 화면은 ×2 = 192×128 정수배 축소).
 * 설계 §6.4: "지금 장착 상태 위에 이 상품만 바꿔 입힌 모습"을 그대로 그린다.
 */
export function ShopItemBigPreview({ item, scheme, actualEquipments, highContrast }: PreviewProps) {
  const { fonts } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  // 정수배 유지: 328dp 이상이면 ×3(288×192), 그보다 좁으면 ×2(192×128)
  const u = windowWidth >= 328 ? 3 : 2;
  const W = 96 * u;
  const H = 64 * u;

  const composed = composeTheme(scheme, swappedEquipments(actualEquipments, item), { highContrast });
  const c = composed.colors;
  const p = composed.pomo;

  if (item.slot === 'BACKGROUND' || item.slot === 'CHROME') {
    return (
      <View
        testID="shop-big-preview"
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${item.name} 미리보기`}
        style={[styles.canvas, { width: W, height: H, backgroundColor: c.bg }]}
      >
        {composed.bgPattern ? <TiledImage source={composed.bgPattern} /> : null}

        {/* 머리줄 */}
        <View style={{ position: 'absolute', left: 0, top: 0, width: 96 * u, height: 8 * u, backgroundColor: c.chromeBg, overflow: 'hidden' }}>
          {composed.chromeDeco ? <TiledImage source={composed.chromeDeco} /> : null}
        </View>
        <Rect x={0} y={8} w={96} h={1} u={u} color={c.pxLine} />
        <Rect x={3} y={2} w={13} h={4} u={u} color={LOGO_BG} />
        <Rect x={4} y={3} w={11} h={2} u={u} color={LOGO_FG} />
        <Rect x={73} y={3} w={2} h={3} u={u} color={GOLD} />
        <Rect x={76} y={4} w={5} h={1} u={u} color={c.fg} />
        <Rect x={84} y={3} w={3} h={3} u={u} color={GOLD} />
        <Rect x={88} y={4} w={4} h={1} u={u} color={c.fg} />

        {/* 사이드바 + 미니 뽀모도로 (장착된 뽀모도로 스킨 유지 / 미장착 시 배경 따라감) */}
        <View style={{ position: 'absolute', left: 0, top: 9 * u, width: 22 * u, height: 55 * u, backgroundColor: c.chromeBg, overflow: 'hidden' }}>
          {composed.chromeDeco ? <TiledImage source={composed.chromeDeco} /> : null}
        </View>
        <Rect x={22} y={9} w={1} h={55} u={u} color={c.pxDot} />
        <Rect x={2} y={12} w={18} h={5} u={u} color={c.accentSoft} />
        <Rect x={4} y={14} w={10} h={1} u={u} color={c.onAccentSoft} />
        <Rect x={4} y={20} w={11} h={1} u={u} color={c.fg} />
        <Rect x={4} y={24} w={8} h={1} u={u} color={c.fg} />
        <Rect x={4} y={28} w={10} h={1} u={u} color={c.fg} />
        <Rect x={4} y={32} w={7} h={1} u={u} color={c.fg} />
        <Rect x={2} y={37} w={18} h={1} u={u} color={c.pxDot} />
        <Rect x={3} y={40} w={9} h={1} u={u} color={c.fg} />
        <Rect x={3} y={44} w={16} h={1} u={u} color={c.line} />
        <Rect x={3} y={43} w={2} h={3} u={u} color={p.focus} />
        <Rect x={3} y={51} w={3} h={3} u={u} color={c.sub} />
        <Rect x={8} y={49} w={7} h={7} u={u} color={p.focus} testID="preview-dash-pomo" />
        <Rect x={10} y={50} w={1} h={5} u={u} color={p.onFocus} />
        <Rect x={11} y={51} w={1} h={3} u={u} color={p.onFocus} />
        <Rect x={12} y={52} w={1} h={1} u={u} color={p.onFocus} />
        <Rect x={17} y={51} w={3} h={3} u={u} color={c.fg} />

        {/* 하루 제목(형광펜) */}
        <Rect x={27} y={12} w={34} h={3} u={u} color={c.highlight} />
        <Rect x={28} y={11} w={31} h={2} u={u} color={c.fg} />

        {/* 히어로 상자 */}
        <Rect x={28} y={18} w={62} h={14} u={u} color={c.card} />
        <StepRing x={27} y={17} w={64} h={16} u={u} color={c.pxLine} />
        <Rect x={31} y={20} w={10} h={1} u={u} color={c.accentText} />
        <Rect x={31} y={23} w={32} h={2} u={u} color={c.fg} />
        <Rect x={31} y={27} w={12} h={1} u={u} color={c.fg} />
        <Rect x={31} y={29} w={22} h={1} u={u} color={c.sub} />
        <Rect x={80} y={20} w={7} h={7} u={u} color={c.card} />
        <StepRing x={79} y={19} w={9} h={9} u={u} color={c.accentFill} />
        <Rect x={81} y={23} w={1} h={1} u={u} color={c.accentSoft} />
        <Rect x={82} y={24} w={1} h={1} u={u} color={c.accentSoft} />
        <Rect x={83} y={23} w={1} h={1} u={u} color={c.accentSoft} />
        <Rect x={84} y={22} w={1} h={1} u={u} color={c.accentSoft} />
        <Rect x={79} y={29} w={9} h={1} u={u} color={c.accentText} />

        {/* 궤도선 */}
        <Rect x={28} y={40} w={62} h={1} u={u} color={c.sub} />
        <Rect x={28} y={40} w={26} h={1} u={u} color={c.accentFill} />
        <Rect x={38} y={39} w={3} h={3} u={u} color={c.accentFill} />
        <Rect x={53} y={35} w={4} h={1} u={u} color={c.accentText} />
        <Rect x={53} y={38} w={3} h={4} u={u} color={PLANET_BASE} />
        <Rect x={52} y={39} w={5} h={2} u={u} color={PLANET_BASE} />
        <Rect x={55} y={39} w={1} h={2} u={u} color={PLANET_SHADE} />
        <Rect x={66} y={39} w={3} h={3} u={u} color={c.pxLine} />
        <Rect x={67} y={40} w={1} h={1} u={u} color={c.bg} />
        <Rect x={78} y={39} w={3} h={3} u={u} color={c.pxLine} />
        <Rect x={79} y={40} w={1} h={1} u={u} color={c.bg} />
        <Rect x={88} y={39} w={3} h={3} u={u} color={c.pxLine} />
        <Rect x={89} y={40} w={1} h={1} u={u} color={c.bg} />

        {/* 할 일 머리줄 + 탭 띠 + 행 */}
        <Rect x={27} y={45} w={17} h={2} u={u} color={c.fg} />
        <Rect x={46} y={46} w={2} h={1} u={u} color={c.sub} />
        <Rect x={75} y={44} w={16} h={5} u={u} color={c.accentFill} />
        <Rect x={78} y={46} w={10} h={1} u={u} color={c.onAccent} />
        <Rect x={27} y={51} w={64} h={5} u={u} color={c.chip} />
        <Rect x={28} y={52} w={9} h={3} u={u} color={c.accentSoft} />
        <Rect x={30} y={53} w={5} h={1} u={u} color={c.onAccentSoft} />
        <Rect x={40} y={53} w={5} h={1} u={u} color={c.fg} />
        <Rect x={48} y={53} w={7} h={1} u={u} color={c.fg} />
        <Rect x={58} y={53} w={7} h={1} u={u} color={c.fg} />
        <StepRing x={28} y={58} w={3} h={3} u={u} color={c.pxLine} />
        <Rect x={33} y={58} w={24} h={1} u={u} color={c.fg} />
        <Rect x={33} y={60} w={15} h={1} u={u} color={c.sub} />
        <Rect x={78} y={59} w={8} h={1} u={u} color={c.fg} />
        <Rect x={87} y={58} w={3} h={3} u={u} color={GOLD} />
      </View>
    );
  }

  if (item.slot === 'POMODORO') {
    const restTrack = mixHex(p.restLine, p.rest, 0.22);
    return (
      <View
        testID="shop-big-preview"
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${item.name} 미리보기`}
        style={[styles.canvas, { width: W, height: H, backgroundColor: c.bg }]}
      >
        <Rect x={6} y={5} w={22} h={2} u={u} color={c.fg} />
        <Rect x={68} y={5} w={22} h={2} u={u} color={p.focus} />
        <Rect x={6} y={11} w={84} h={10} u={u} color={c.card} />
        <Rect x={6} y={20} w={84} h={1} u={u} color={c.sub} />
        <Rect x={9} y={13} w={12} h={1} u={u} color={c.sub} />
        <Rect x={9} y={16} w={34} h={2} u={u} color={c.fg} />
        <Rect x={6} y={27} w={84} h={1} u={u} color={c.line} />
        <Rect x={6} y={27} w={34} h={1} u={u} color={p.focus} />
        <Rect x={38} y={25} w={2} h={5} u={u} color={p.focus} />
        <Rect x={6} y={30} w={8} h={1} u={u} color={c.sub} />
        <Rect x={82} y={30} w={8} h={1} u={u} color={c.sub} />
        <Rect x={16} y={38} w={6} h={6} u={u} color={c.sub} />
        <Rect x={41} y={34} w={14} h={14} u={u} color={p.focus} testID="preview-pomo-focus" />
        <Rect x={45} y={37} w={2} h={8} u={u} color={p.onFocus} />
        <Rect x={47} y={38} w={2} h={6} u={u} color={p.onFocus} />
        <Rect x={49} y={39} w={2} h={4} u={u} color={p.onFocus} />
        <Rect x={51} y={40} w={1} h={2} u={u} color={p.onFocus} />
        <Rect x={74} y={38} w={6} h={6} u={u} color={c.fg} />
        <Rect x={73} y={40} w={8} h={2} u={u} color={c.fg} />
        <Rect x={76} y={37} w={2} h={8} u={u} color={c.fg} />
        <Rect x={76} y={40} w={2} h={2} u={u} color={c.bg} />
        <Rect x={6} y={52} w={84} h={9} u={u} color={p.rest} />
        <Rect x={10} y={56} w={46} h={1} u={u} color={restTrack} />
        <Rect x={10} y={56} w={30} h={1} u={u} color={p.restLine} testID="preview-pomo-restline" />
        <Rect x={62} y={55} w={12} h={3} u={u} color={p.restLine} />
        <Rect x={64} y={56} w={8} h={1} u={u} color={p.rest} />
      </View>
    );
  }

  if (item.slot === 'PLANET' && PLANET_SPRITES[item.code]) {
    const sprite = PLANET_SPRITES[item.code];
    const bigSize = 32 * u;
    const railY = 52 * u;
    const x0 = 6 * u;
    const railW = W - 12 * u;
    const nowX = x0 + Math.round(railW * 0.56);
    const doneX = x0 + Math.round(railW * 0.22);
    const todo1X = x0 + Math.round(railW * 0.78);
    const todo2X = x0 + railW;
    return (
      <View
        testID="shop-big-preview"
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${item.name} 궤도선 미리보기`}
        style={[styles.canvas, { width: W, height: H, backgroundColor: c.bg }]}
      >
        <View style={{ position: 'absolute', left: (W - bigSize) / 2, top: 4 * u }}>
          <PixelSprite sprite={sprite} size={bigSize} />
        </View>
        <View style={{ position: 'absolute', left: x0, top: railY, width: railW }}>
          <PixelDots color={c.sub} />
        </View>
        <View style={{ position: 'absolute', left: x0, top: railY, width: nowX - x0, height: 2, backgroundColor: c.accentFill }} />
        <View style={{ position: 'absolute', left: doneX - 5, top: railY - 4, width: 10, height: 10, backgroundColor: c.accentFill }} />
        <View style={{ position: 'absolute', left: todo1X - 5, top: railY - 4, width: 10, height: 10, backgroundColor: c.bg, borderWidth: 2, borderColor: c.pxLine }} />
        <View style={{ position: 'absolute', left: todo2X - 5, top: railY - 4, width: 10, height: 10, backgroundColor: c.bg, borderWidth: 2, borderColor: c.pxLine }} />
        <View style={{ position: 'absolute', left: nowX - 16, top: railY - 15 }}>
          <PixelSprite sprite={sprite} size={32} />
        </View>
        <Text style={[styles.orbitNow, { left: nowX - 14, top: railY - 34, color: c.accentText, fontFamily: fonts.displayBold }]}>
          지금
        </Text>
        <Text style={[styles.orbitEnd, { left: x0, top: railY - 22, color: c.sub, fontFamily: fonts.chrome }]}>
          9시
        </Text>
        <Text style={[styles.orbitEnd, { right: x0, top: railY - 22, color: c.sub, fontFamily: fonts.chrome }]}>
          22시
        </Text>
      </View>
    );
  }

  if (item.slot === 'CELEBRATION') {
    const celeb = celebrationFor(item.code);
    const base = item.code === 'celeb.bonfire' ? 24 : 16;
    const size = base === 24 ? 24 * u : 16 * (u * 2);
    const sparkles: [number, number][] = [[0.22, 0.24], [0.78, 0.3], [0.3, 0.76], [0.72, 0.72]];
    return (
      <View
        testID="shop-big-preview"
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${item.name} 미리보기`}
        style={[styles.canvas, { width: W, height: H, backgroundColor: c.bg }]}
      >
        {sparkles.map(([fx, fy], idx) => {
          const sx = Math.round(W * fx);
          const sy = Math.round(H * fy);
          return (
            <View key={idx} style={StyleSheet.absoluteFill} pointerEvents="none">
              <View style={{ position: 'absolute', left: sx - u, top: sy - 3 * u, width: 2 * u, height: 6 * u, backgroundColor: GOLD }} />
              <View style={{ position: 'absolute', left: sx - 3 * u, top: sy - u, width: 6 * u, height: 2 * u, backgroundColor: GOLD }} />
            </View>
          );
        })}
        <View style={{ position: 'absolute', left: (W - size) / 2, top: (H - size) / 2 }}>
          <Image source={celeb.img} style={{ width: size, height: size }} resizeMode="contain" />
        </View>
      </View>
    );
  }

  // STICKER
  const sticker = STICKER_SPRITES[item.code];
  const bigSticker = 16 * (u * 2);
  return (
    <View
      testID="shop-big-preview"
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${item.name} 미리보기`}
      style={[styles.canvas, { width: W, height: H, backgroundColor: c.bg }]}
    >
      {sticker ? (
        <Image
          source={sticker.img}
          style={{ position: 'absolute', left: (W - bigSticker) / 2, top: 6 * u, width: bigSticker, height: bigSticker }}
          resizeMode="contain"
        />
      ) : null}
      <View style={[styles.stickerTaskWrap, { left: 6 * u, top: 43 * u, width: 84 * u }]}>
        <PixelDots color={c.pxDot} />
        <View style={styles.stickerTaskRow}>
          <PixelFrame color={c.pxLine} style={[styles.fakeCheck, { backgroundColor: c.card }]} />
          <Text numberOfLines={1} style={[styles.fakeTaskTitle, { color: c.fg, fontFamily: fonts.display }]}>
            발표 자료 초안 정리하기
          </Text>
          {sticker ? <Image source={sticker.img} style={styles.stickerSmall} resizeMode="contain" /> : null}
        </View>
        <PixelDots color={c.pxDot} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbCenter: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  thumbBox: { width: 64, height: 64, overflow: 'hidden', position: 'relative' },
  stickerThumb: { width: 48, height: 48 },
  canvas: { position: 'relative', overflow: 'hidden', alignSelf: 'center' },
  orbitNow: { position: 'absolute', fontSize: 12, lineHeight: 16 },
  orbitEnd: { position: 'absolute', fontSize: 12, lineHeight: 16 },
  stickerTaskWrap: { position: 'absolute', gap: 6 },
  stickerTaskRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 4 },
  fakeCheck: { width: 14, height: 14 },
  fakeTaskTitle: { flex: 1, fontSize: 13, lineHeight: 18 },
  stickerSmall: { width: 16, height: 16 },
});
