import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchRoutineStats, fetchStats } from '../src/api/profile';
import type { RoutineStatsPeriod } from '../src/api/types';
import Highlighter, { HIGHLIGHT_PAD } from '../src/components/common/Highlighter';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import PixelGlyph from '../src/components/common/PixelGlyph';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useContentFrame } from '../src/layout/useContentFrame';
import { RoutineRecordCard } from '../src/my/RoutineRecordCard';
import {
  buildEmptyHeatmap,
  categoryBars,
  formatFocusTotal,
  heatLevel,
  heatmapMonthLabels,
  heatmapWeeks,
} from '../src/my/stats';
import { keys } from '../src/query/keys';
import { toLocalDateString } from '../src/tasks/dates';
import { mixHex } from '../src/theme/mix';
import { useTheme } from '../src/theme/useTheme';

const HEAT_CELL = 11;
const HEAT_GAP = 2;
const HEAT_COL_STEP = HEAT_CELL + HEAT_GAP;

type StatItem = {
  label: string;
  value: string;
  sub?: string;
  coin?: boolean;
};

function VerticalDots({ count = 12 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.vDots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.vDot, { backgroundColor: colors.pxDot }]} />
      ))}
    </View>
  );
}

function StatsSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={styles.skeletonWrap} accessibilityLabel="통계를 불러오는 중">
      {[0, 1, 2].map((row) => (
        <Fragment key={row}>
          {row > 0 ? <PixelDots /> : null}
          <View style={styles.statPairRow}>
            {[0, 1].map((col) => (
              <Fragment key={col}>
                {col > 0 ? <VerticalDots count={10} /> : null}
                <View style={styles.statCell}>
                  <View style={[styles.skelBar, { width: 72, height: 12, backgroundColor: colors.chip }]} />
                  <View style={[styles.skelBar, { width: 56, height: 24, backgroundColor: colors.line }]} />
                </View>
              </Fragment>
            ))}
          </View>
        </Fragment>
      ))}
      <PixelDots />
      <View style={[styles.skelBar, { width: 96, height: 18, backgroundColor: colors.line }]} />
      <View style={[styles.skelBar, { height: 96, backgroundColor: colors.chip }]} />
      <PixelDots />
      <View style={[styles.skelBar, { width: 112, height: 18, backgroundColor: colors.line }]} />
      {[0, 1, 2].map((i) => (
        <Fragment key={i}>
          <PixelDots />
          <View style={styles.skelRow}>
            <View style={[styles.skelIcon, { backgroundColor: colors.line }]} />
            <View style={[styles.skelBar, { flex: 1, height: 14, backgroundColor: colors.line }]} />
          </View>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * 분리된 통계 스택 화면 (← 통계, mypage_v2 F1·F2 · 결정 4).
 * 숫자 6개(형광펜) · 완료 기록(0px 히트맵) · 카테고리별 완료(루틴 제외 안내) · 루틴 기록.
 */
export default function StatsScreen() {
  const { colors, fonts } = useTheme();
  const frame = useContentFrame();
  const insets = useSafeAreaInsets();
  const heatScroll = useRef<ScrollView>(null);

  // React Compiler 안전: 시간이 바뀌는 오늘 키는 state로 보관하고 포커스 시 갱신한다
  const [todayKey, setTodayKey] = useState(() => toLocalDateString(new Date()));
  const [routinePeriod, setRoutinePeriod] = useState<RoutineStatsPeriod>('30d');

  const stats = useQuery({ queryKey: keys.stats, queryFn: fetchStats });
  const routineStats = useQuery({
    queryKey: keys.routineStats(routinePeriod),
    queryFn: () => fetchRoutineStats(routinePeriod),
    placeholderData: keepPreviousData,
  });

  useFocusEffect(
    useCallback(() => {
      setTodayKey(toLocalDateString(new Date()));
      stats.refetch();
      routineStats.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(() => {
    setPulling(true);
    setTodayKey(toLocalDateString(new Date()));
    Promise.all([stats.refetch(), routineStats.refetch()]).finally(() => setPulling(false));
  }, [stats, routineStats]);

  const heatColors = [
    colors.chip,
    mixHex(colors.starlight, colors.chip, 0.35),
    mixHex(colors.starlight, colors.chip, 0.65),
    colors.starlight,
  ] as const;

  const s = stats.data;
  const rawHeatmap = s?.heatmap && Object.keys(s.heatmap).length > 0
    ? s.heatmap
    : buildEmptyHeatmap(todayKey);
  const weeks = heatmapWeeks(rawHeatmap, todayKey);
  const monthLabels = heatmapMonthLabels(weeks);
  const heatTotal = Object.values(rawHeatmap).reduce((sum, c) => sum + (Number(c) || 0), 0);

  const bars = s ? categoryBars(s.categoryBreakdown) : [];
  const catTotal = bars.reduce((sum, b) => sum + b.count, 0);

  const statPairs: [StatItem, StatItem][] = s
    ? [
        [
          { label: '완료한 할 일', value: String(s.totalDone) },
          { label: '브레인덤프', value: String(s.brainDumpCount) },
        ],
        [
          { label: '아이디어', value: String(s.ideaCount) },
          {
            label: '뽀모도로 집중',
            value: `${s.pomodoroTotalSessions}회`,
            sub: `누적 ${formatFocusTotal(s.pomodoroTotalMinutes)}`,
          },
        ],
        [
          { label: '연속 달성', value: `${s.streak}일`, sub: '오늘 기준' },
          { label: '보유 코인', value: String(s.coinBalance), coin: true },
        ],
      ]
    : [];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="통계" />
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[colors.accent]} tintColor={colors.accent} />
        }
        contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 40 }]}
      >
        {stats.isLoading && !s ? (
          <StatsSkeleton />
        ) : stats.isError && !s ? (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Text style={[styles.errorTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              통계를 불러오지 못했어요.
            </Text>
            <Text style={[styles.errorSub, { color: colors.sub, fontFamily: fonts.body }]}>
              연결을 확인한 뒤 다시 시도해 주세요.
            </Text>
            <PixelButton
              label="다시 시도"
              secondary
              onPress={() => {
                stats.refetch();
                routineStats.refetch();
              }}
            />
          </View>
        ) : s ? (
          <>
            {/* 숫자로 본 기록 — 색 타일·테마 부제 제거, 점선 구분 + 숫자 형광펜 */}
            <View accessibilityLabel="숫자로 본 기록" style={styles.statGrid}>
              {statPairs.map(([left, right], rowIdx) => (
                <Fragment key={left.label}>
                  {rowIdx > 0 ? <PixelDots /> : null}
                  <View style={styles.statPairRow}>
                    {[left, right].map((item, colIdx) => (
                      <Fragment key={item.label}>
                        {colIdx > 0 ? <VerticalDots count={12} /> : null}
                        <View style={styles.statCell}>
                          <Text style={[styles.statLabel, { color: colors.sub, fontFamily: fonts.body }]}>
                            {item.label}
                          </Text>
                          <View style={styles.statValueRow}>
                            {item.coin ? <PixelGlyph name="coin" size={20} /> : null}
                            <View style={item.coin ? undefined : styles.hlOffset}>
                              <Highlighter
                                testID={`stat-hl-${item.label}`}
                                text={item.value}
                                fontFamily={fonts.chrome}
                                fontSize={24}
                                lineHeight={30}
                                color={colors.fg}
                              />
                            </View>
                          </View>
                          {item.sub ? (
                            <Text style={[styles.statSub, { color: colors.sub, fontFamily: fonts.body }]}>
                              {item.sub}
                            </Text>
                          ) : null}
                        </View>
                      </Fragment>
                    ))}
                  </View>
                </Fragment>
              ))}
            </View>

            <PixelDots />

            {/* 완료 기록 — 0px 픽셀 히트맵 (글로우 없음, 합계 형광펜) */}
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                  완료 기록
                </Text>
                <View style={styles.sectionTotalRow}>
                  <Text style={[styles.sectionTotalSub, { color: colors.sub, fontFamily: fonts.body }]}>
                    최근 28주 ·{' '}
                  </Text>
                  <Highlighter
                    testID="heat-total-hl"
                    text={String(heatTotal)}
                    fontFamily={fonts.chrome}
                    fontSize={16}
                    lineHeight={22}
                    color={colors.fg}
                  />
                  <Text style={[styles.sectionTotalSub, { color: colors.sub, fontFamily: fonts.body }]}>
                    개
                  </Text>
                </View>
              </View>

              <ScrollView
                ref={heatScroll}
                horizontal
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={() => heatScroll.current?.scrollToEnd({ animated: false })}
              >
                <View>
                  {monthLabels.length > 0 ? (
                    <View
                      style={[styles.monthRow, { width: weeks.length * HEAT_COL_STEP }]}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      {monthLabels.map(({ col, label }) => (
                        <Text
                          key={`${col}-${label}`}
                          style={[
                            styles.monthLabel,
                            { left: col * HEAT_COL_STEP, color: colors.sub, fontFamily: fonts.chrome },
                          ]}
                        >
                          {label}
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={`최근 28주 완료 기록, 총 ${heatTotal}개 완료`}
                    style={styles.heatRow}
                  >
                    {weeks.map((week, wi) => (
                      <View key={wi} style={styles.heatCol}>
                        {week.map((cell) => (
                          <View
                            key={cell.date}
                            testID={cell.isToday ? 'heat-cell-today' : undefined}
                            style={[
                              styles.heatCell,
                              {
                                backgroundColor: heatColors[heatLevel(cell.count)],
                                borderWidth: cell.isToday ? 2 : 0,
                                borderColor: colors.pxLine,
                              },
                            ]}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>
              </ScrollView>

              <View style={styles.heatLegend}>
                {[
                  { label: '없음', level: 0 as const },
                  { label: '1개', level: 1 as const },
                  { label: '2개', level: 2 as const },
                  { label: '3개 이상', level: 3 as const },
                ].map((item) => (
                  <View key={item.label} style={styles.legendItem}>
                    <View style={[styles.legendSwatch, { backgroundColor: heatColors[item.level] }]} />
                    <Text style={[styles.legendText, { color: colors.sub, fontFamily: fonts.body }]}>
                      {item.label}
                    </Text>
                  </View>
                ))}
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.legendSwatch,
                      { backgroundColor: heatColors[0], borderWidth: 2, borderColor: colors.pxLine },
                    ]}
                  />
                  <Text style={[styles.legendText, { color: colors.sub, fontFamily: fonts.body }]}>
                    오늘
                  </Text>
                </View>
              </View>
            </View>

            <PixelDots />

            {/* 카테고리별 완료 — '학습'→'학업', 루틴 제외 + 안내 1줄 + 합계 형광펜 */}
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                  카테고리별 완료
                </Text>
                {catTotal > 0 ? (
                  <View style={styles.sectionTotalRow}>
                    <Highlighter
                      testID="category-total-hl"
                      text={String(catTotal)}
                      fontFamily={fonts.chrome}
                      fontSize={16}
                      lineHeight={22}
                      color={colors.fg}
                    />
                    <Text style={[styles.sectionTotalSub, { color: colors.sub, fontFamily: fonts.body }]}>
                      개
                    </Text>
                  </View>
                ) : null}
              </View>

              {bars.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.sub, fontFamily: fonts.body }]}>
                  할 일을 끝내면 여기에 카테고리별로 모여요.
                </Text>
              ) : (
                <>
                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={`카테고리별 완료 — ${bars.map((b) => `${b.label} ${b.count}개`).join(', ')}`}
                    style={styles.catBarTrack}
                  >
                    {bars.map((b) => (
                      <View
                        key={b.category}
                        style={[styles.catBarSeg, { flex: b.count, backgroundColor: b.color }]}
                      />
                    ))}
                  </View>

                  <View style={styles.catLegendGrid}>
                    {bars.map((b) => (
                      <View key={b.category} style={styles.catLegendItem}>
                        <View style={[styles.legendSwatch, { backgroundColor: b.color }]} />
                        <Text numberOfLines={1} style={[styles.catLegendName, { color: colors.fg, fontFamily: fonts.body }]}>
                          {b.label}
                        </Text>
                        <Text style={[styles.catLegendCount, { color: colors.fg, fontFamily: fonts.chrome }]}>
                          {b.count}
                        </Text>
                        <Text style={[styles.catLegendPct, { color: colors.sub, fontFamily: fonts.chrome }]}>
                          {Math.round((b.count * 100) / catTotal)}%
                        </Text>
                      </View>
                    ))}
                  </View>

                  <Text style={[styles.catNote, { color: colors.sub, fontFamily: fonts.body }]}>
                    루틴으로 끝낸 일은 그 루틴의 카테고리로 들어가요.
                  </Text>
                </>
              )}
            </View>

            <PixelDots />

            {/* 루틴 기록 */}
            <RoutineRecordCard
              period={routinePeriod}
              onPeriodChange={setRoutinePeriod}
              data={routineStats.data}
              isPending={routineStats.isPending}
              isError={routineStats.isError}
              onRetry={() => { void routineStats.refetch(); }}
            />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 24,
  },
  skeletonWrap: { gap: 16 },
  skelBar: { borderRadius: 0 },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  skelIcon: { width: 24, height: 24, borderRadius: 0 },
  errorBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 16, lineHeight: 22, textAlign: 'center' },
  errorSub: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 6 }, // spacing-ok: 6 + gap 8 + 다시 시도 안쪽 2 = 보이는 16
  statGrid: { gap: 0 },
  statPairRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 16,
    paddingVertical: 8,
  },
  statCell: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  statLabel: { fontSize: 12, lineHeight: 18 },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hlOffset: { marginLeft: -HIGHLIGHT_PAD },
  statSub: { fontSize: 12, lineHeight: 17 },
  vDots: { justifyContent: 'space-between', paddingVertical: 2, gap: 2 }, // spacing-ok: 도트 점선 — 점 2·간격 2(PixelDots 기본 간격), 양 끝도 한 간격 비운다
  vDot: { width: 2, height: 2 },
  section: { gap: 16 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 32,
  },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  sectionTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexShrink: 0,
  },
  sectionTotalSub: { fontSize: 12, lineHeight: 18 },
  monthRow: {
    position: 'relative',
    height: 16,
    marginBottom: 4,
  },
  monthLabel: {
    position: 'absolute',
    top: 0,
    fontSize: 12,
    lineHeight: 15,
  },
  heatRow: { flexDirection: 'row', gap: HEAT_GAP },
  heatCol: { gap: HEAT_GAP },
  heatCell: { width: HEAT_CELL, height: HEAT_CELL, borderRadius: 0 },
  heatLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendSwatch: { width: 12, height: 12, borderRadius: 0 },
  legendText: { fontSize: 12, lineHeight: 16 },
  emptyText: { fontSize: 13, lineHeight: 20, paddingVertical: 4 },
  catBarTrack: {
    flexDirection: 'row',
    height: 16,
    gap: 2, // spacing-ok: 막대 그림의 칸 사이 — 웹 카테고리 막대 gap-[2px]와 같다
    borderRadius: 0,
  },
  catBarSeg: {
    height: 16,
    minWidth: 4,
    borderRadius: 0,
  },
  catLegendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catLegendItem: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catLegendName: { flex: 1, fontSize: 13, lineHeight: 18 },
  catLegendCount: { fontSize: 13, lineHeight: 18 },
  catLegendPct: { fontSize: 12, lineHeight: 16, width: 34, textAlign: 'right' },
  catNote: { fontSize: 12, lineHeight: 18 },
});
