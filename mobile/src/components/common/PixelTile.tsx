import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';

type Props = {
  icon: ReactNode;
  name: string;
  value: string;
  onPress: () => void;
  testID?: string;
  /** 줄 안에서 나눠 쓰는 폭(flex 등) */
  style?: StyleProp<ViewStyle>;
};

/** 바로 가기 타일(스펙 §6.1): 보조 버튼 모양, 아이콘 + 이름 + 값 세로, 최소 96. 웹 .px-tile과 같은 역할이다 */
export default function PixelTile({ icon, name, value, onPress, testID, style }: Props) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${value}`}
      onPress={onPress}
      style={style}
    >
      {({ pressed }) => (
        <PixelFrame
          color={pressed ? colors.fg : colors.pxLine}
          drop={{ color: colors.pxLine, height: 4 }}
          style={[styles.tile, { backgroundColor: colors.card }]}
        >
          {icon}
          <Text numberOfLines={1} style={[styles.name, { color: colors.fg, fontFamily: fonts.displayBold }]}>{name}</Text>
          <Text numberOfLines={1} style={[styles.value, { color: colors.sub, fontFamily: fonts.chrome }]}>{value}</Text>
        </PixelFrame>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { minHeight: 96, padding: 8, gap: 4, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
  value: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
