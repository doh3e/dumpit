import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from './PixelFrame';
import PixelMark from './PixelMark';
import { MIN_TOUCH } from './hit';

type CheckboxProps = {
  checked: boolean;
  onChange?: (next: boolean, event: GestureResponderEvent) => void;
  label: string;
  disabled?: boolean;
  /** 기본은 대표색(accent), 설정 알림 시점·루틴 옵션 등 빨강 절약 화면은 본문색(fg) 채움 */
  tone?: 'accent' | 'fg';
  testID?: string;
};

const BOX = 16;

// 터치 영역은 48dp Pressable 자신이다(hitSlop은 조상이 자르면 안 먹는다). 16dp 상자는 그 안 가운데에 둔다.
export function PixelCheckbox({ checked, onChange, label, disabled, tone = 'accent', testID }: CheckboxProps) {
  const { colors } = useTheme();
  const [pressed, setPressed] = useState(false);
  const fill = tone === 'fg' ? colors.fg : colors.accentFill;
  const checkInk = tone === 'fg' ? colors.bg : colors.onAccent;
  const frame = checked ? fill : colors.pxLine;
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
        style={{ width: BOX, height: BOX, backgroundColor: checked ? fill : colors.card, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}
      >
        <View testID="check-mark" style={{ opacity: mark }}>
          <PixelMark name="check" size={12} color={checked ? checkInk : fill} />
        </View>
      </PixelFrame>
    </Pressable>
  );
}

type BigProps = {
  /** 화면에 보이는 글자. 접근성 이름이 항상 이것으로 시작한다(WCAG 2.5.3) */
  visibleLabel?: string;
  /** 보이는 글자 뒤에 덧붙는 대상 설명(예: 태스크 제목) */
  label?: string;
  done?: boolean;
  disabled?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  box?: number;
  /** TalkBack 초점을 이 버튼으로 돌려보낼 때 쓴다(sendAccessibilityEvent) */
  ref?: Ref<View>;
};

// 누르는 범위는 상자와 보이는 글자를 함께 감싼 Pressable이다.
export function BigCheckButton({ visibleLabel = '완료하기', label, done = false, disabled, onPress, box = 44, ref }: BigProps) {
  const { colors, fonts } = useTheme();
  const [pressed, setPressed] = useState(false);
  const mark = done ? 1 : pressed ? 0.5 : 0.16;
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label ? `${visibleLabel} ${label}` : visibleLabel}
      accessibilityState={{ disabled: !!disabled, busy: false, checked: done }}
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
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 12, lineHeight: 18, color: colors.accentText }}>{visibleLabel}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  big: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  // 테두리가 상자 밖으로 2 나오므로 위·옆에 2를 둔다. 받침 6은 글자 사이 13(시안) 안에 든다.
  // 아래 1은 열 높이를 시안 78(테두리 3 + 상자 44 + 13 + 글자 18)에 맞춘다 — 테두리가 2라 1 모자란다.
  bigInner: { alignItems: 'center', gap: 13, paddingTop: 2, paddingHorizontal: 2, paddingBottom: 1 },
});
