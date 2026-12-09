import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';
import PixelMark from './PixelMark';
import { MIN_TOUCH } from './hit';

type CheckboxProps = {
  checked: boolean;
  onChange?: (next: boolean, event: GestureResponderEvent) => void;
  label: string;
  disabled?: boolean;
  testID?: string;
};

const BOX = 16;

// 터치 영역은 48dp Pressable 자신이다(hitSlop은 조상이 자르면 안 먹는다). 16dp 상자는 그 안 가운데에 둔다.
export function PixelCheckbox({ checked, onChange, label, disabled, testID }: CheckboxProps) {
  const { colors } = useTheme();
  const [pressed, setPressed] = useState(false);
  const frame = checked ? colors.accentFill : colors.pxLine;
  const mark = checked ? 1 : pressed ? 0.45 : 0;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={label}
      onPress={disabled ? undefined : (e) => onChange?.(!checked, e)}
      onPressIn={disabled ? undefined : () => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={styles.target}
    >
      <PixelFrame
        testID="check-box"
        color={frame}
        style={{ width: BOX, height: BOX, backgroundColor: checked ? colors.accentFill : colors.card, alignItems: 'center', justifyContent: 'center' }}
      >
        <View testID="check-mark" style={{ opacity: mark }}>
          <PixelMark name="check" size={12} color={checked ? colors.onAccent : colors.accentFill} />
        </View>
      </PixelFrame>
    </Pressable>
  );
}

type BigProps = {
  /** 접근성 이름. 보이는 글자(children)로 시작해야 한다(WCAG 2.5.3, 웹과 같다) */
  label: string;
  done?: boolean;
  disabled?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  children?: ReactNode;
  box?: number;
};

// 누르는 범위는 상자와 children(라벨)을 함께 감싼 Pressable이다.
export function BigCheckButton({ label, done = false, disabled, onPress, children, box = 44 }: BigProps) {
  const { colors } = useTheme();
  const [pressed, setPressed] = useState(false);
  const mark = done ? 1 : pressed ? 0.5 : 0.16;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: false }}
      onPress={disabled ? undefined : onPress}
      onPressIn={disabled ? undefined : () => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={styles.big}
    >
      <View testID="big-check-wrap" style={[styles.bigInner, { opacity: disabled ? 0.35 : 1 }]}>
        <PixelFrame
          testID="big-check-box"
          color={colors.accentFill}
          drop={{ color: colors.accentDrop, height: 6 }}
          style={{ width: box, height: box, backgroundColor: done ? colors.accentSoft : colors.card, alignItems: 'center', justifyContent: 'center' }}
        >
          <View testID="big-check-mark" style={{ opacity: mark }}>
            <PixelMark name="check" size={box - 14} color={done ? colors.onAccentSoft : colors.accentFill} />
          </View>
        </PixelFrame>
        {children}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  big: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  // 테두리·받침이 상자 밖으로 2·6dp 나오므로 안쪽 여백을 둔다.
  bigInner: { alignItems: 'center', gap: 8, paddingTop: 2, paddingHorizontal: 2, paddingBottom: 6 },
});
