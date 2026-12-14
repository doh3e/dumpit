import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoutineStatsPeriod, RoutineStatsResponse } from '../api/types';
import { MIN_TOUCH } from '../components/common/hit';
import Highlighter from '../components/common/Highlighter';
import PixelDots from '../components/common/PixelDots';
import PixelGlyph from '../components/common/PixelGlyph';
import TabStrip from '../components/common/TabStrip';
import { useTheme } from '../theme/useTheme';
import { PixelProgressCells } from './PixelProgressCells';
import { routineRateRows } from './stats';

const PERIOD_TABS: readonly { id: RoutineStatsPeriod; label: string }[] = [
  { id: '30d', label: '30일' },
  { id: 'all', label: '전체' },
];

type Props = {
  period: RoutineStatsPeriod;
  onPeriodChange: (p: RoutineStatsPeriod) => void;
  data: RoutineStatsResponse | undefined;
  isPending: boolean;
  isError: boolean;
  onRetry?: () => void;
};

/**
 * 루틴 기록 섹션 (mypage_v2 F1·F2 도트 스타일).
 * 제목·기간 탭 띠는 로딩·실패와 무관하게 항상 남겨 기간 전환·재시도 경로가 끊기지 않는다.
 */
export function RoutineRecordCard({ period, onPeriodChange, data, isPending, isError, onRetry }: Props) {
  const { colors, fonts } = useTheme();
  const rows = data ? routineRateRows(data.routines) : [];
  const periodScopeLabel = period === '30d' ? '최근 30일' : '전체 기간';
  const avgRateText = data?.periodSuccessRate == null
    ? '–'
    : `${Math.round(data.periodSuccessRate * 100)}%`;

  let body = null;
  if (isError && !data) {
    body = (
      <View accessibilityRole="alert" style={styles.errorRow}>
        <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.body }]}>
          루틴 기록을 불러오지 못했어요.
        </Text>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="루틴 기록 다시 시도"
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: pressed ? colors.chip : 'transparent' },
            ]}
          >
            <Text style={[styles.retryText, { color: colors.fg, fontFamily: fonts.display }]}>
              다시 시도
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  } else if (isPending && !data) {
    body = (
      <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.body }]}>
        불러오는 중...
      </Text>
    );
  } else if (data && rows.length === 0) {
    body = (
      <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.body }]}>
        아직 루틴 기록이 없어요.
      </Text>
    );
  } else if (data && rows.length > 0) {
    body = (
      <>
        <View style={styles.summaryRow}>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: colors.sub, fontFamily: fonts.body }]}>
              총 완수 · 전체 누적
            </Text>
            <View style={styles.summaryVal}>
              <Highlighter
                testID="routine-total-completed"
                text={`${data.totalCompleted}회`}
                fontFamily={fonts.chrome}
                fontSize={22}
                lineHeight={28}
                color={colors.fg}
              />
            </View>
          </View>
          <View style={styles.vDots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: 12 }, (_, i) => (
              <View key={i} style={[styles.vDot, { backgroundColor: colors.pxDot }]} />
            ))}
          </View>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: colors.sub, fontFamily: fonts.body }]}>
              평균 성공률 · {periodScopeLabel}
            </Text>
            <View style={styles.summaryVal}>
              <Highlighter
                testID="routine-avg-rate"
                text={avgRateText}
                fontFamily={fonts.chrome}
                fontSize={22}
                lineHeight={28}
                color={colors.fg}
              />
            </View>
          </View>
        </View>

        <View style={styles.list}>
          {rows.map((r) => (
            <Fragment key={r.routineId}>
              <PixelDots />
              <View
                testID={`routine-stat-row-${r.routineId}`}
                accessible
                accessibilityLabel={`${r.name}${r.enabled ? '' : ', 꺼짐'}, ${r.categoryLabel}, 성공률 ${r.rateText}, ${r.countText}`}
                style={styles.row}
              >
                <View style={styles.rowTop}>
                  <PixelGlyph name={r.categoryCatKey} cat={r.categoryCatKey} size={24} />
                  <View style={styles.titleWrap}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.name,
                        { color: r.dimmed ? colors.sub : colors.fg, fontFamily: fonts.display },
                      ]}
                    >
                      {r.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.catLabel, { color: colors.sub, fontFamily: fonts.body }]}
                    >
                      {r.categoryLabel}
                    </Text>
                    {!r.enabled ? (
                      <View style={[styles.offTag, { backgroundColor: colors.chip }]}>
                        <Text style={[styles.offTagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
                          꺼짐
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.rate,
                      { color: r.dimmed ? colors.sub : colors.fg, fontFamily: fonts.chrome },
                    ]}
                  >
                    {r.rateText}
                  </Text>
                </View>

                <View style={styles.rowBottom}>
                  <PixelProgressCells
                    testID={`routine-bar-${r.routineId}`}
                    filled={r.filled}
                    label={`${r.name} 성공률 ${r.rateText}`}
                    valueNow={Math.round(r.ratio * 100)}
                    valueMax={100}
                    dimmed={r.dimmed}
                    style={styles.bar}
                  />
                  <Text style={[styles.countText, { color: colors.sub, fontFamily: fonts.body }]}>
                    {r.countText}
                  </Text>
                </View>
              </View>
            </Fragment>
          ))}
        </View>
      </>
    );
  }

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
        루틴 기록
      </Text>
      <TabStrip tabs={PERIOD_TABS} value={period} onChange={onPeriodChange} label="기간" />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  title: { fontSize: 17, lineHeight: 24 },
  note: { fontSize: 13, lineHeight: 20, paddingVertical: 6 },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 4,
  },
  retryBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 0,
  },
  retryText: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 14,
    paddingVertical: 4,
  },
  summaryCol: { flex: 1, minWidth: 0, gap: 4 },
  summaryLabel: { fontSize: 12, lineHeight: 18 },
  summaryVal: { marginLeft: -6 },
  vDots: { justifyContent: 'space-between', paddingVertical: 2, gap: 2 },
  vDot: { width: 2, height: 2 },
  list: { gap: 0 },
  row: { paddingVertical: 12, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
  catLabel: { flexShrink: 0, fontSize: 12, lineHeight: 16 },
  offTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 0, flexShrink: 0 },
  offTagText: { fontSize: 12, lineHeight: 16 },
  rate: { flexShrink: 0, fontSize: 15, lineHeight: 20 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 34 },
  bar: { flex: 1 },
  countText: { flexShrink: 0, fontSize: 12, lineHeight: 16 },
});
