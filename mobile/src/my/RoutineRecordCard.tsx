import { StyleSheet, Text, View } from 'react-native';
import type { RoutineStatsPeriod, RoutineStatsResponse } from '../api/types';
import { PixelIcon } from '../components/common/PixelIcon';
import { Chip } from '../components/retro/Chip';
import { RetroCard } from '../components/retro/RetroCard';
import { useTheme } from '../theme/useTheme';
import { routineRateRows, routineSummaryText } from './stats';

type Props = {
  period: RoutineStatsPeriod;
  onPeriodChange: (p: RoutineStatsPeriod) => void;
  data: RoutineStatsResponse | undefined;
  isPending: boolean;
  isError: boolean;
};

// 제목·기간 토글은 로딩·실패와 무관하게 항상 남겨야 기간 전환·재시도 경로가 끊기지 않는다.
export function RoutineRecordCard({ period, onPeriodChange, data, isPending, isError }: Props) {
  const { colors, fonts } = useTheme();
  const rows = data ? routineRateRows(data.routines) : [];
  const note = (text: string) => (
    <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.body }]}>{text}</Text>
  );

  let body;
  if (data && rows.length > 0) {
    body = (
      <>
        <Text style={[styles.summary, { color: colors.sub, fontFamily: fonts.chrome }]}>{routineSummaryText(data)}</Text>
        {rows.map((r) => (
          <View
            key={r.routineId}
            accessible
            accessibilityLabel={`${r.name} 성공률 ${r.rateText}, ${r.countText}`}
            style={[styles.row, r.dimmed && styles.dimmed]}
          >
            <View style={styles.line}>
              <Text numberOfLines={1} style={[styles.name, { color: colors.fg, fontFamily: fonts.body }]}>
                <PixelIcon name={r.categoryIcon} size={11} /> {r.name}
              </Text>
              <Text style={[styles.rate, { color: colors.fg, fontFamily: fonts.chrome }]}>{r.rateText}</Text>
              <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.chrome }]}>{r.countText}</Text>
            </View>
            <View style={[styles.track, { borderColor: colors.line }]}>
              <View style={{ flex: r.ratio, backgroundColor: colors.accent }} />
              <View style={{ flex: 1 - r.ratio }} />
            </View>
          </View>
        ))}
      </>
    );
  } else if (data) {
    body = note('아직 루틴 기록이 없어요.');
  } else if (isError) {
    body = note('루틴 기록을 불러오지 못했어요.');
  } else if (isPending) {
    body = note('불러오는 중…');
  }

  return (
    <RetroCard appearance="refined" style={styles.card}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          <PixelIcon name="loop" size={13} /> 루틴 기록
        </Text>
        <View style={styles.chips}>
          <Chip appearance="refined" label="30일" selected={period === '30d'} onPress={() => onPeriodChange('30d')} />
          <Chip appearance="refined" label="전체" selected={period === 'all'} onPress={() => onPeriodChange('all')} />
        </View>
      </View>
      {body}
    </RetroCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 14, flexShrink: 1 },
  chips: { flexDirection: 'row', gap: 6 },
  summary: { fontSize: 11 },
  note: { fontSize: 10 },
  row: { gap: 5 },
  dimmed: { opacity: 0.5 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, flexGrow: 1, fontSize: 13 },
  rate: { fontSize: 12 },
  track: { flexDirection: 'row', height: 16, borderRadius: 6, overflow: 'hidden', borderWidth: 1.5 },
});
