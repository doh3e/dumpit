import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';

type Props = {
  icon: ReactNode;
  name: string;
  value: string;
  /** 값이 숫자(3 / 12, 420 코인)면 DungGeunMo, 말(기록 보기)이면 본문 글꼴 — 시안 my-band-tap-e1 .v / .v.dgm */
  numeric?: boolean;
  onPress: () => void;
  testID?: string;
  /** 줄 안에서 나눠 쓰는 폭(flex 등) */
  style?: StyleProp<ViewStyle>;
};

/** 바로 가기 타일(스펙 §6.1): 보조 버튼 모양, 아이콘 + 이름 + 값 세로, 최소 96. 웹 .px-tile과 같은 역할이다 */
export default function PixelTile({ icon, name, value, numeric = false, onPress, testID, style }: Props) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${value}`}
      onPress={onPress}
      style={[styles.outer, style]}
    >
      {({ pressed }) => (
        <PixelFrame
          color={pressed ? colors.fg : colors.pxLine}
          drop={{ color: colors.pxLine, height: 4 }}
          style={[styles.tile, { backgroundColor: colors.card }]}
        >
          {icon}
          <Text numberOfLines={1} style={[styles.name, { color: colors.fg, fontFamily: fonts.displayBold }]}>{name}</Text>
          <Text numberOfLines={1} style={[styles.value, { color: colors.sub, fontFamily: numeric ? fonts.chrome : fonts.body }]}>{value}</Text>
        </PixelFrame>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 웹 .px-tile margin 2 2 4와 같다: 계단 테두리 2가 상자 밖에 그려져 보이는 가장자리가 칸 선에 오고,
  // 이웃 타일과 보이는 간격 = 2 + gap + 2 − 2·2 = gap. 아래 4는 받침(4) 자리
  outer: { marginTop: 2, marginHorizontal: 2, marginBottom: 4 }, // spacing-ok: 바깥 2px 계단 테두리 자리
  tile: { minHeight: 96, padding: 8, gap: 4, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
  value: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
