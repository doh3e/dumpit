import { router, type Href } from 'expo-router';
import { Fragment, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import type { RoutineResponse } from '../../api/types';
import { useRoutines, useToggleRoutine } from '../../query/routineHooks';
import { repeatSummary, timeSummary } from '../../routines/repeatSummary';
import { getCategory } from '../../tasks/constants';
import { parseDate } from '../../tasks/dates';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import { PixelIcon } from '../common/PixelIcon';
import PixelMark from '../common/PixelMark';
import { PixelSwitch } from '../common/PixelSwitch';
import { useToast } from '../common/ToastProvider';

function nextRunLabel(nextRunAt: string | null): string | null {
  const d = parseDate(nextRunAt);
  if (!d) return null;
  return `다음 실행 ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function buildMeta(r: RoutineResponse): string {
  const parts: string[] = [];
  if (r.category) parts.push(getCategory(r.category).label);
  parts.push(repeatSummary(r));
  parts.push(timeSummary(r));
  if (r.endDate) parts.push(`~${r.endDate}`);
  return parts.join(' · ');
}

/** 루틴 목록(routine_v2) — 점선 행, 켜기·끄기 도트 스위치(fg 채움), 꺼진 루틴 접기 묶음 */
export function RoutineListCard() {
  const { colors, fonts } = useTheme();
  const toast = useToast();
  const routines = useRoutines();
  const toggle = useToggleRoutine();
  const [showDisabled, setShowDisabled] = useState(false);

  const list = useMemo(() => routines.data ?? [], [routines.data]);
  const activeRoutines = useMemo(() => list.filter((r) => r.enabled), [list]);
  const disabledRoutines = useMemo(() => list.filter((r) => !r.enabled), [list]);

  const onToggle = (r: RoutineResponse) => {
    toggle.mutate(
      { routineId: r.routineId, enabled: !r.enabled },
      { onError: (e) => toast.error(getApiErrorMessage(e, '루틴 상태를 바꾸지 못했어요.')) },
    );
  };

  const renderRow = (r: RoutineResponse, index: number) => {
    const next = r.enabled ? nextRunLabel(r.nextRunAt) : null;
    const category = r.category ? getCategory(r.category) : null;
    return (
      <Fragment key={r.routineId}>
        {index > 0 ? <PixelDots /> : null}
        <View style={styles.rowWrap}>
          <Pressable
            onPress={() => router.push({ pathname: '/routine-edit', params: { routineId: r.routineId } } as never)}
            accessibilityRole="button"
            accessibilityLabel={`${r.name} 편집`}
            style={({ pressed }) => [
              styles.rowMain,
              { backgroundColor: pressed ? colors.chip : 'transparent' },
            ]}
          >
            <View style={styles.iconCol}>
              {category ? <PixelIcon name={category.icon} size={16} /> : <PixelIcon name="loop" size={16} />}
            </View>
            <View style={styles.rowText}>
              <Text
                numberOfLines={1}
                style={[styles.name, { color: r.enabled ? colors.fg : colors.sub, fontFamily: fonts.display }]}
              >
                {r.name}
              </Text>
              <Text style={[styles.meta, { color: colors.sub, fontFamily: fonts.body }]}>
                {buildMeta(r)}
              </Text>
              {next ? (
                <Text style={[styles.nextRun, { color: colors.fg, fontFamily: fonts.chrome }]}>
                  {next}
                </Text>
              ) : null}
            </View>
          </Pressable>
          <PixelSwitch
            value={r.enabled}
            onValueChange={() => onToggle(r)}
            accessibilityLabel={`${r.name} 활성 스위치`}
          />
        </View>
      </Fragment>
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.headingWrap}>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            루틴
          </Text>
          {routines.data ? (
            <Text style={[styles.count, { color: colors.sub, fontFamily: fonts.chrome }]}>
              {list.length}
            </Text>
          ) : null}
        </View>
        <PixelButton
          label="+ 새 루틴"
          onPress={() => router.push('/routine-edit' as Href)}
        />
      </View>

      {routines.isLoading ? (
        <View style={styles.loadingWrap} accessibilityLabel="루틴을 불러오는 중">
          <PixelDots />
          {[0, 1, 2].map((i) => (
            <Fragment key={i}>
              {i > 0 ? <PixelDots /> : null}
              <View style={styles.skeletonRow}>
                <View style={styles.skeletonCol}>
                  <View style={[styles.skeletonTitle, { backgroundColor: colors.chip }]} />
                  <View style={[styles.skeletonSub, { backgroundColor: colors.chip }]} />
                </View>
                <View style={[styles.skeletonSwitch, { backgroundColor: colors.chip }]} />
              </View>
            </Fragment>
          ))}
        </View>
      ) : routines.isError ? (
        <View style={styles.stateBox} accessibilityRole="alert">
          <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            루틴을 불러오지 못했어요.
          </Text>
          <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
            연결을 확인한 뒤 다시 시도해 주세요.
          </Text>
          <PixelButton
            label="다시 시도"
            secondary
            onPress={() => { void routines.refetch(); }}
            style={styles.retryBtn}
          />
        </View>
      ) : list.length === 0 ? (
        <View style={styles.stateBox}>
          <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            등록된 루틴이 없어요.
          </Text>
          <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
            정한 주기에 맞춰 할 일이 자동으로 생겨요.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {activeRoutines.length > 0 ? (
            <>
              <PixelDots />
              {activeRoutines.map((r, idx) => renderRow(r, idx))}
              <PixelDots />
            </>
          ) : null}

          {disabledRoutines.length > 0 ? (
            <View style={styles.disabledSection}>
              <Pressable
                onPress={() => setShowDisabled((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showDisabled }}
                accessibilityLabel={`꺼진 루틴 ${disabledRoutines.length}개`}
                style={({ pressed }) => [
                  styles.collapseBtn,
                  { backgroundColor: pressed ? colors.chip : 'transparent' },
                ]}
              >
                <PixelMark
                  name="chevron"
                  size={12}
                  color={colors.sub}
                  rotate={showDisabled ? 0 : 270}
                />
                <Text style={[styles.collapseLabel, { color: colors.sub, fontFamily: fonts.display }]}>
                  꺼진 루틴 {disabledRoutines.length}개
                </Text>
              </Pressable>
              {showDisabled ? (
                <View>
                  <PixelDots />
                  {disabledRoutines.map((r, idx) => renderRow(r, idx))}
                  <PixelDots />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
  },
  headingWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 },
  heading: { fontSize: 18, lineHeight: 24 },
  count: { fontSize: 14, lineHeight: 20 },
  list: { gap: 0 },
  // 켜진 루틴은 이름·주기·다음 실행 3줄 행이라 48/56 규칙 밖이다: 21 + 4 + 17 + 4 + 17 + 4·2 = 71
  rowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 54,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderRadius: 0,
  },
  iconCol: { width: 20, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 15, lineHeight: 21 },
  meta: { fontSize: 12, lineHeight: 17 },
  nextRun: { fontSize: 12, lineHeight: 17 },
  disabledSection: { marginTop: 8 },
  collapseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 2,
    borderRadius: 0,
  },
  collapseLabel: { fontSize: 13, lineHeight: 18 },
  stateBox: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 16, gap: 8 },
  stateTitle: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  stateSub: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  retryBtn: { alignSelf: 'center', marginTop: 8 },
  loadingWrap: { gap: 0 },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    gap: 16,
  },
  skeletonCol: { flex: 1, gap: 8 },
  skeletonTitle: { height: 16, width: '48%' },
  skeletonSub: { height: 12, width: '74%' },
  skeletonSwitch: { width: 40, height: 20 },
});
