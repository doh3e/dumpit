import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from './hit';

type Props = {
  label: string;
  onPress: () => void;
  danger?: boolean;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** 바깥 주소(약관·출처)를 여는 글자 링크는 'link' */
  role?: 'button' | 'link';
  /** 펼치고 접는 글자 링크('전체 보기' 등)의 펼침 상태 */
  expanded?: boolean;
  /** 놓는 자리 조정용(alignSelf·터치 보정 음수 margin) */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** 글자를 가장자리 선에 맞출 때 쓰는 음수 margin 크기 — 누르는 상자 안쪽 좌우 여백과 같다 */
export const TEXT_LINK_PAD = 8;
/** 비활성 흐림 — 링크 옆에 붙는 보조 글자도 같은 값으로 흐린다 */
export const TEXT_LINK_DISABLED_OPACITY = 0.5;
const LINE = 20;
const RULE = 2;
/** 보이는 높이: 글자 줄 + 밑줄 */
export const TEXT_LINK_INK = LINE + RULE;

/** 낮은 강조 동작(스펙 §6.1 글자 링크): Galmuri 14 + 점선색 2 밑줄, 누르는 상자 48. 웹 .px-tbtn과 같은 역할이다 */
export default function TextLink({
  label, onPress, danger = false, accessibilityLabel, disabled = false, role = 'button', expanded, style, testID,
}: Props) {
  const { colors, fonts } = useTheme();
  const ink = danger ? colors.dangerText : colors.fg;
  const rule = danger ? colors.dangerText : colors.pxDot;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={expanded === undefined ? { disabled } : { disabled, expanded }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={[styles.target, disabled && styles.disabled, style]}
    >
      {({ pressed }) => (
        <View style={{ backgroundColor: pressed && !disabled ? colors.chip : 'transparent' }}>
          <Text style={[styles.label, { color: ink, fontFamily: fonts.display }]}>{label}</Text>
          <View
            testID={testID ? `${testID}-underline` : undefined}
            style={[styles.underline, { backgroundColor: pressed && !disabled ? ink : rule }]}
          />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 자기 박스가 48dp여야 한다(hitSlop은 부모 밖에서 안 먹는다)
  target: {
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: TEXT_LINK_PAD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: TEXT_LINK_DISABLED_OPACITY },
  label: { fontSize: 14, lineHeight: LINE },
  underline: { height: RULE },
});
