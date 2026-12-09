import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  color: string;
  thickness?: number;
  /** 웹 `0 Npx 0 0` 받침과 같은 아래쪽 하드 그림자 */
  drop?: { color: string; height: number; opacity?: number };
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
};

// 바깥 여백이 없다 — 웹 .px-frame처럼 막대가 이웃 위로 thickness만큼 겹친다. 모서리 한 칸은 비운다.
export default function PixelFrame({ color, thickness = 2, drop, style, children, testID }: Props) {
  const t = thickness;
  return (
    <View style={style} testID={testID}>
      {children}
      {drop ? (
        <View
          pointerEvents="none"
          style={[styles.bar, { left: 0, right: 0, bottom: -drop.height, height: drop.height, backgroundColor: drop.color, opacity: drop.opacity }]}
        />
      ) : null}
      <View pointerEvents="none" style={[styles.bar, { left: 0, right: 0, top: -t, height: t, backgroundColor: color }]} />
      <View pointerEvents="none" style={[styles.bar, { left: 0, right: 0, bottom: -t, height: t, backgroundColor: color }]} />
      <View pointerEvents="none" style={[styles.bar, { top: 0, bottom: 0, left: -t, width: t, backgroundColor: color }]} />
      <View pointerEvents="none" style={[styles.bar, { top: 0, bottom: 0, right: -t, width: t, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({ bar: { position: 'absolute' } });
