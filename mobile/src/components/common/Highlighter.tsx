import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

/** 글자 좌우 안쪽 여백. 이 값을 쓰는 화면이 첫 글자를 라벨에 맞추려고 음수 margin으로 상쇄한다 */
export const HIGHLIGHT_PAD = 4;

type Props = {
  text: string;
  fontFamily: string;
  fontSize?: number;
  lineHeight?: number;
  color: string;
  testID?: string;
};

export default function Highlighter({ text, fontFamily, fontSize = 16, lineHeight = 24, color, testID }: Props) {
  const { colors } = useTheme();
  const top = Math.round(fontSize * 0.5625);
  const height = Math.round(fontSize * 0.75);
  const bg = colors.highlight;
  return (
    <View style={styles.wrap} testID={testID}>
      <View testID={testID ? `${testID}-mid` : undefined} style={[styles.bar, { left: 2, right: 2, top, height, backgroundColor: bg }]} />
      <View testID={testID ? `${testID}-left` : undefined} style={[styles.bar, { left: 0, width: 2, top: top + 2, height: height - 4, backgroundColor: bg }]} />
      <View testID={testID ? `${testID}-right` : undefined} style={[styles.bar, { right: 0, width: 2, top: top + 2, height: height - 4, backgroundColor: bg }]} />
      <Text numberOfLines={1} style={{ fontFamily, fontSize, lineHeight, color, paddingHorizontal: HIGHLIGHT_PAD, includeFontPadding: false }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', maxWidth: '100%' },
  bar: { position: 'absolute' },
});
