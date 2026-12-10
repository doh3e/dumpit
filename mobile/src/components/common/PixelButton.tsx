import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';
import { MIN_TOUCH } from './hit';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  /** 칸 너비 전체를 쓴다 */
  block?: boolean;
  /** 글 뒤에 붙는 도트 아이콘(시안 pxbtn의 ▶) */
  icon?: ReactNode;
};

const LINE = 16;
const PAD_V = 8;
const BAND_MIN = LINE + PAD_V * 2;

export default function PixelButton({ label, onPress, disabled, busy, accessibilityLabel, block, icon }: Props) {
  const { colors, fonts } = useTheme();
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      onPress={inactive ? undefined : onPress}
      style={[styles.target, block && styles.block]}
    >
      <PixelFrame color={colors.accentFill} style={{ opacity: disabled ? 0.5 : 1 }}>
        <View style={[styles.band, icon ? styles.withIcon : null, { backgroundColor: colors.accentFill }]}>
          {busy ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <>
              <Text style={{ fontFamily: fonts.chrome, fontSize: 14, lineHeight: LINE, color: colors.onAccent }}>{label}</Text>
              {icon}
            </>
          )}
        </View>
      </PixelFrame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 터치 영역은 자기 박스가 48dp여야 한다(hitSlop은 부모 밖에서 안 먹는다). 띠는 글자 크기에 따라 자란다.
  target: { alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center' },
  block: { alignSelf: 'stretch' },
  band: { minHeight: BAND_MIN, paddingVertical: PAD_V, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  withIcon: { flexDirection: 'row', gap: 6 },
});
