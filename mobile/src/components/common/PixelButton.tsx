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
  /** 'lg'는 화면의 핵심 동작용 큰 주 버튼(보이는 52 = 누르는 52, 글꼴 16). 기본 md는 보이는 44(누르는 48) */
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

// 띠 최소 높이 + 바깥 테두리 2×2 = 보이는 44(md)·52(lg). 웹 .px-btn·.px-btn-lg(min-height 40·48 + 테두리)와 같이 바꾼다.
// 누르는 상자: md는 48 안에 보이는 44가 가운데(위아래 2), lg는 보이는 52와 같은 상자라 테두리가 상자 밖으로 나가지 않는다.
// 위아래 여백 8 + 아이콘 24 = 40 ≤ 띠 최소 높이라 아이콘이 붙어도 높이가 그대로다.
// 함정: PixelGlyph 24는 crispDp로 배율 0.75·1.5에서 32dp가 되어 md 띠는 8 + 32 + 8 = 48로 자란다(lg는 그대로).
const LINE = 20;
const PAD_V = 8;
export const BUTTON_SIZES = {
  md: { band: 40, target: MIN_TOUCH, font: 15 },
  lg: { band: 48, target: 52, font: 16 },
} as const;
const DROP = 4;

export default function PixelButton({
  label, onPress, disabled, busy, accessibilityLabel, accessibilityHint, block, icon, leadingIcon, busyIndicator, labelFont,
  size = 'md', secondary, dangerText, danger, pomo, palette, style,
}: Props) {
  const { colors, fonts, pomo: timer } = useTheme();
  const inactive = disabled || busy;
  const raised = secondary || dangerText;
  const { band, target, font } = BUTTON_SIZES[size];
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
      style={[styles.target, { minHeight: target }, block && styles.block, style]}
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
              { minHeight: band, paddingVertical: PAD_V, backgroundColor: fill },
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
  // 터치 영역은 자기 박스가 48dp 이상이어야 한다(hitSlop은 부모 밖에서 안 먹는다). 띠는 글자 크기에 따라 자란다.
  target: { alignSelf: 'flex-start', minWidth: MIN_TOUCH, justifyContent: 'center' },
  block: { alignSelf: 'stretch' },
  band: { paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  withIcon: { flexDirection: 'row', gap: 8 },
});
