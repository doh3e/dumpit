import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';
import { MIN_TOUCH } from './hit';

type Props = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  testID?: string;
};

const TRACK_W = 40;
const TRACK_H = 20;
const THUMB = 12;

/**
 * 도트 스위치(설계 §4 · parts_v1 기준).
 * 40×20 트랙 + 12×12 손잡이.
 * 켜짐은 빨강이 아니라 본문색(colors.fg) 채움 + 바탕색(colors.bg) 손잡이(한 화면 빨강 하나 규칙).
 */
export function PixelSwitch({ value, onValueChange, accessibilityLabel, disabled = false, testID }: Props) {
  const { colors } = useTheme();
  const trackBg = value ? colors.fg : colors.card;
  const frameColor = value ? colors.fg : colors.pxLine;
  const thumbColor = value ? colors.bg : colors.pxLine;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      onPress={disabled ? undefined : () => onValueChange(!value)}
      style={styles.target}
    >
      <PixelFrame
        testID="pixel-switch-track"
        color={frameColor}
        style={[
          styles.track,
          { backgroundColor: trackBg, opacity: disabled ? 0.5 : 1 },
        ]}
      >
        <View
          testID="pixel-switch-thumb"
          style={[
            styles.thumb,
            {
              left: value ? TRACK_W - THUMB - 4 : 4,
              backgroundColor: thumbColor,
            },
          ]}
        />
      </PixelFrame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: 0,
    position: 'relative',
  },
  thumb: {
    position: 'absolute',
    top: 4,
    width: THUMB,
    height: THUMB,
    borderRadius: 0,
  },
});
