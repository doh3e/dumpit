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
  /** 비활성 사유처럼 화면에 보이는 설명을 TalkBack이 버튼에서 함께 읽게 한다 */
  accessibilityHint?: string;
  /** 칸 너비 전체를 쓴다 */
  block?: boolean;
  /** 글 뒤에 붙는 도트 아이콘(시안 pxbtn의 ▶) */
  icon?: ReactNode;
  /** 글 앞에 붙는 아이콘. Google 로그인 브랜딩은 G를 글 왼쪽에 둔다 */
  leadingIcon?: ReactNode;
  /** busy 동안 글 자리에 그린다. 없으면 ActivityIndicator */
  busyIndicator?: ReactNode;
  /** 글자 글꼴. 없으면 버튼 규격 둥근모(fonts.chrome). 로그인은 웹 .land-gbtn처럼 굵은 제목 글꼴을 쓴다 */
  labelFont?: string;
  /** 'lg'는 화면의 핵심 동작용 큰 주 버튼(보이는 48, 글꼴 16) */
  size?: 'md' | 'lg';
  /** 보조 버튼: 카드 바탕 + pxLine 계단 테두리 + 아래 4 그림자 + 본문색 글자 */
  secondary?: boolean;
  /** 위험 버튼: 보조 버튼 모양에 글자만 위험색 — 확인창으로 이어지는 삭제 등 */
  dangerText?: boolean;
  /** 확인창 안의 파괴 동작 전용(스펙 §6.1): 카드 바탕 + 위험색 계단 테두리 + 위험색 글자. 화면에서는 dangerText를 쓴다 */
  danger?: boolean;
  pomo?: boolean;
  /** 테마와 무관한 고정색 바탕(밤하늘 로그인 등)에서 채움·글자·테두리·눌림 테두리 색을 덮어쓴다. 크기·터치 영역은 그대로 */
  palette?: { fill: string; ink: string; frame?: string; pressedFrame?: string; drop?: { color: string; height: number } };
  style?: StyleProp<ViewStyle>;
};

// 띠 = 글자 줄 20 + 위아래 여백, 테두리 2×2를 더해 보이는 높이 40(md)·48(lg)
const LINE = 20;
const SIZES = {
  md: { padV: 8, font: 15 },
  lg: { padV: 12, font: 16 },
} as const;
const DROP = 4;

export default function PixelButton({
  label, onPress, disabled, busy, accessibilityLabel, accessibilityHint, block, icon, leadingIcon, busyIndicator, labelFont,
  size = 'md', secondary, dangerText, danger, pomo, palette, style,
}: Props) {
  const { colors, fonts, pomo: timer } = useTheme();
  const inactive = disabled || busy;
  const raised = secondary || dangerText;
  const { padV, font } = SIZES[size];
  const fill = palette?.fill ?? (danger || raised ? colors.card : pomo ? timer.focus : colors.accentFill);
  const ink = palette?.ink ?? (danger || dangerText ? colors.dangerText : secondary ? colors.fg : pomo ? timer.onFocus : colors.onAccent);
  const frameColor = palette ? (palette.frame ?? fill) : danger ? colors.dangerText : raised ? colors.pxLine : fill;
  const pressedFrame = palette?.pressedFrame ?? colors.fg;
  const drop = palette?.drop ?? (raised ? { color: colors.pxLine, height: DROP } : undefined);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      onPress={inactive ? undefined : onPress}
      style={[styles.target, block && styles.block, style]}
    >
      {({ pressed }) => (
        <PixelFrame
          color={pressed && !inactive ? pressedFrame : frameColor}
          drop={drop}
          style={{ opacity: disabled ? 0.5 : 1 }}
        >
          <View
            style={[
              styles.band,
              { minHeight: LINE + padV * 2, paddingVertical: padV, backgroundColor: fill },
              icon || leadingIcon ? styles.withIcon : null,
            ]}
          >
            {busy ? (
              busyIndicator ?? <ActivityIndicator color={ink} />
            ) : (
              <>
                {leadingIcon}
                <Text style={{ fontFamily: labelFont ?? fonts.chrome, fontSize: font, lineHeight: LINE, color: ink }}>{label}</Text>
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
  band: { paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  withIcon: { flexDirection: 'row', gap: 8 },
});
