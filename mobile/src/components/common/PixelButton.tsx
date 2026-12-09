import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';
import { hitSlopFor } from './hit';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
};

const LINE = 16;
const PAD_V = 8;

export default function PixelButton({ label, onPress, disabled, busy, accessibilityLabel }: Props) {
  const { colors, fonts } = useTheme();
  const inactive = disabled || busy;
  return (
    <PixelFrame color={colors.accentFill} style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!inactive, busy: !!busy }}
        onPress={inactive ? undefined : onPress}
        hitSlop={hitSlopFor(0, LINE + PAD_V * 2, 0)}
        style={[
          styles.btn,
          { backgroundColor: colors.accentFill, opacity: disabled ? 0.5 : 1, minHeight: LINE + PAD_V * 2, height: LINE + PAD_V * 2 },
        ]}
      >
        {busy ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={{ fontFamily: fonts.chrome, fontSize: 14, lineHeight: LINE, color: colors.onAccent }}>{label}</Text>
        )}
      </Pressable>
    </PixelFrame>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
  btn: { paddingVertical: PAD_V, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
