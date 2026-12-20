import type { Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PixelIconName } from '../../assets/pixel/icons.generated';
import { SHELL } from '../../layout/homeMetrics';
import { useContentFrame } from '../../layout/useContentFrame';
import { useTheme } from '../../theme/useTheme';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import { TiledImage } from '../common/TiledImage';

const TAB_META: Record<string, { icon: PixelIconName; tone?: 'mono'; label: string }> = {
  index: { icon: 'home', label: '홈' },
  routine: { icon: 'routine', tone: 'mono', label: '루틴' },
  ideas: { icon: 'idea', label: '아이디어' },
  my: { icon: 'user', label: 'MY' },
};

// 위 선까지 합친 줄 높이가 SHELL.tabBar여야 한 화면 규칙 계산과 맞는다
const LINE = 2;
const ROW = SHELL.tabBar - LINE;
// 글자를 키워도 아이콘(1.5배 기기에서 32) + 0 + 13 × 1.4 = 50.2가 칸(54) 안에 든다.
// 시안 줄 높이 15는 32 + 0 + 15 × 1.4 = 53이라 여유가 1뿐이다 — 글자 줄 높이는 13으로 둔다
const LABEL_MAX_SCALE = 1.4;

/** @react-navigation/bottom-tabs BottomTabBarProps 중 사용하는 최소 형태 (타입 미호이스팅 대응) */
type TabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: {
    emit(event: { type: 'tabPress'; target: string; canPreventDefault: true }): { defaultPrevented: boolean };
    navigate(name: string): void;
  };
};

type Props = TabBarProps & {
  onFabPress: () => void;
  fabOpen: boolean;
  /** 명령창이 항목 없이 닫힐 때 TalkBack 포커스를 돌려받는 ＋ */
  fabRef?: Ref<View>;
};

/** 4탭 + 가운데 ＋. 탭 순서: 홈 · 루틴 · ＋ · 아이디어 · MY (2:2 대칭) */
export function PixelTabBar({ state, navigation, onFabPress, fabOpen, fabRef }: Props) {
  const { colors, fonts, chromeDeco } = useTheme();
  const insets = useSafeAreaInsets();
  const contentFrameStyle = useContentFrame(4);
  const spin = useAnimatedStyle(
    () => ({ transform: [{ rotate: withTiming(fabOpen ? '45deg' : '0deg', { duration: 120 }) }] }),
    [fabOpen],
  );

  const renderTab = (routeName: string) => {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return null;
    const meta = TAB_META[routeName];
    const focused = state.routes[state.index]?.name === routeName;
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
    };
    return (
      <Pressable
        key={routeName}
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityLabel={meta.label}
        accessibilityState={{ selected: focused }}
        style={({ pressed }) => [styles.cell, styles.tab, pressed ? { backgroundColor: colors.chip } : null]}
      >
        {({ pressed }) => {
          // chip 위에서는 sub·accentText가 4.5:1을 못 지키는 테마가 있다(TaskRow와 같은 교체)
          const tint = focused ? (pressed ? colors.fg : colors.accentText) : pressed ? colors.subOnChip : colors.sub;
          return (
            <>
              <PixelGlyph name={meta.icon} tone={meta.tone} size={24} color={tint} />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={LABEL_MAX_SCALE}
                style={[styles.label, { fontFamily: fonts.chrome, color: tint }]}
              >
                {meta.label}
              </Text>
            </>
          );
        }}
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: colors.chromeBg, borderTopColor: colors.pxLine, paddingBottom: insets.bottom },
        contentFrameStyle,
      ]}
    >
      {/* CHROME 스킨 장식 타일 — 웹 .app-sidebar background-image 대응 */}
      {chromeDeco && <TiledImage source={chromeDeco} />}
      {renderTab('index')}
      {renderTab('routine')}
      <Pressable
        ref={fabRef}
        onPress={onFabPress}
        accessibilityRole="button"
        accessibilityLabel={fabOpen ? '닫기' : '추가'}
        accessibilityState={{ expanded: fabOpen }}
        style={styles.cell}
      >
        <PixelFrame
          color={colors.accentFill}
          drop={{ color: colors.accentDrop, height: 5 }}
          style={[styles.fab, { backgroundColor: colors.accentFill }]}
        >
          <Animated.View style={spin}>
            <PixelGlyph name="plus" size={24} color={colors.onAccent} />
          </Animated.View>
        </PixelFrame>
      </Pressable>
      {renderTab('ideas')}
      {renderTab('my')}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: LINE },
  cell: { flex: 1, height: ROW, alignItems: 'center', justifyContent: 'center' },
  tab: { gap: 0 },
  label: { fontSize: 12, lineHeight: 13 },
  // 시안 .fab margin-top:-14 — 가운데 정렬과 합쳐 상자 위가 탭바 위 선에 걸친다
  fab: { width: 44, height: 44, marginTop: -14, alignItems: 'center', justifyContent: 'center' }, // spacing-ok: FAB 위쪽이 탭바 위 선에 걸치게 하는 음수 margin(레이아웃 겹침, 간격 아님)
});
