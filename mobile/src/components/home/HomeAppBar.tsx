import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MeResponse } from '../../api/auth';
import type { AiUsage } from '../../api/types';
import { HOME } from '../../layout/homeMetrics';
import { contentFrame } from '../../layout/contentFrame';
import { useTheme } from '../../theme/useTheme';
import PixelLogo from '../common/PixelLogo';
import { TiledImage } from '../common/TiledImage';
import { AiBadge } from './AiBadge';
import { CoinBadge } from './CoinBadge';

/** 홈 상단 앱바 — 로고 ×1 · 에너지 · 코인. 그 밖의 글자는 없다 */
export function HomeAppBar({ me, aiUsage }: { me: MeResponse | null; aiUsage: AiUsage | undefined }) {
  const { colors, chromeDeco, chromeEquipped } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const frame = contentFrame(width, insets.left, insets.right, 0);

  return (
    <View
      style={[
        styles.bar,
        {
          height: HOME.appBar + insets.top,
          paddingTop: insets.top,
          paddingLeft: frame.paddingLeft + 16,
          paddingRight: frame.paddingRight + 14,
          backgroundColor: chromeEquipped ? colors.chromeBg : 'transparent',
        },
      ]}
    >
      {/* CHROME 스킨 장식 타일 — 웹 .app-header background-image 대응 */}
      {chromeEquipped && chromeDeco && <TiledImage source={chromeDeco} />}
      <PixelLogo variant="text" scale={1} title="덤핏" />
      <View style={styles.resources}>
        <AiBadge usage={aiUsage} />
        <CoinBadge coins={me?.coins ?? 0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resources: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
});
