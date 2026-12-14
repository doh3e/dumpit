import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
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
  /** 시안 .pxb.sec: 카드 바탕 + 계단 테두리 + 본문색 글자 */
  secondary?: boolean;
  /** 시안 .pxb.dgr: 카드 바탕 + 위험색 계단 테두리 + 위험색 글자 */
  danger?: boolean;
  pomo?: boolean;
  style?: StyleProp<ViewStyle>;
};

const LINE = 16;
const PAD_V = 8;
const BAND_MIN = LINE + PAD_V * 2;

export default function PixelButton({ label, onPress, disabled, busy, accessibilityLabel, block, icon, secondary, danger, pomo, style }: Props) {
  const { colors, fonts, pomo: timer } = useTheme();
  const inactive = disabled || busy;
  const fill = danger || secondary ? colors.card : pomo ? timer.focus : colors.accentFill;
  const ink = danger ? colors.dangerText : secondary ? colors.fg : pomo ? timer.onFocus : colors.onAccent;
  const frameColor = danger ? colors.dangerText : secondary ? colors.pxLine : fill;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      onPress={inactive ? undefined : onPress}
      style={[styles.target, block && styles.block, style]}
    >
      {({ pressed }) => (
        <PixelFrame color={pressed && !inactive ? colors.fg : frameColor} style={{ opacity: disabled ? 0.5 : 1 }}>
          <View style={[styles.band, icon ? styles.withIcon : null, { backgroundColor: fill }]}>
            {busy ? (
              <ActivityIndicator color={ink} />
            ) : (
              <>
                <Text style={{ fontFamily: fonts.chrome, fontSize: 14, lineHeight: LINE, color: ink }}>{label}</Text>
                {icon}
              </>
            )}
          </View>
        </PixelFrame>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 터치 영역은 자기 박스가 48dp여야 한다(hitSlop은 부모 밖에서 안 먹는다). 띠는 글자 크기에 따라 자란다.
  target: { alignSelf: 'flex-start', minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center' },
  block: { alignSelf: 'stretch' },
  band: { minHeight: BAND_MIN, paddingVertical: PAD_V, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  withIcon: { flexDirection: 'row', gap: 6 },
});
