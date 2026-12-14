import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActiveHoursCard } from '../../src/components/routine/ActiveHoursCard';
import { RoutineListCard } from '../../src/components/routine/RoutineListCard';
import { useContentFrame } from '../../src/layout/useContentFrame';
import { useRoutines, useUserSettings } from '../../src/query/routineHooks';
import { useTheme } from '../../src/theme/useTheme';

export default function RoutineScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const routines = useRoutines();
  const settings = useUserSettings();

  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([routines.refetch(), settings.refetch()]).finally(() => setPulling(false));
  }, [routines, settings]);

  return (
    <View style={styles.screen}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[colors.accent]} tintColor={colors.accent} />
        }
        contentContainerStyle={[styles.body, frame, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 }]}
      >
        <ActiveHoursCard />
        <RoutineListCard />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: 16, gap: 12 },
});
