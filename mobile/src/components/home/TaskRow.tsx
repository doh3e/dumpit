import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import type { TaskResponse, TaskStatus } from '../../api/types';
import { getCategory } from '../../tasks/constants';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { formatDeadline } from '../../tasks/dates';
import { calcCompletionCoins } from '../../tasks/rewards';
import { useTheme } from '../../theme/useTheme';
import { CoinIcon } from '../common/CoinIcon';
import { PixelIcon } from '../common/PixelIcon';
import { RetroBadge } from '../retro/RetroBadge';

export type TogglePos = { x: number; y: number };

type Props = {
  task: TaskResponse;
  overdue?: boolean;
  child?: boolean;
  onToggle: (task: TaskResponse, next: TaskStatus, pos?: TogglePos) => void;
  onPress: (task: TaskResponse) => void;
};

export const TaskRow = memo(function TaskRow({ task, overdue = false, child = false, onToggle, onPress }: Props) {
  const { colors, fonts } = useTheme();
  const done = task.status === 'DONE';
  const category = getCategory(task.category);
  // 레거시 category=ROUTINE 태스크는 카테고리 칩이 이미 '루틴'이라 뱃지를 생략한다
  const showRoutineBadge = !!task.routineId && task.category !== 'ROUTINE';
  const coins = calcCompletionCoins(task);
  const deadlineLabel = formatDeadline(task.deadline);
  // 행이 accessible이면 자식 텍스트는 따로 읽히지 않는다
  const a11yParts = [
    task.title,
    child ? '서브 태스크' : null,
    showRoutineBadge ? '루틴' : null,
    overdue ? '마감 지남' : null,
    task.status === 'IN_PROGRESS' ? '진행 중' : null,
    deadlineLabel ? `마감 ${deadlineLabel}` : null,
    task.estimatedMinutes != null ? `${task.estimatedMinutes}분` : null,
    `우선순위 ${Math.round((task.effectivePriority ?? 0) * 100)}`,
    coins > 0 && !done ? `코인 ${coins}` : null,
    category.label,
  ].filter(Boolean).join(', ');

  const handleToggle = (e: GestureResponderEvent) => {
    onToggle(task, done ? 'TODO' : 'DONE', { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  };

  return (
    <View
      style={[
        styles.row,
        child && { marginLeft: 22, borderLeftWidth: 3, borderLeftColor: colors.accent2, paddingLeft: 9 },
      ]}
    >
      <Pressable
        onPress={handleToggle}
        accessibilityRole="checkbox"
        accessibilityLabel={`${task.title} ${done ? '완료 해제' : '완료'}`}
        accessibilityState={{ checked: done }}
        style={({ pressed }) => [
          styles.checkboxTarget,
          { backgroundColor: pressed ? colors.chip : 'transparent' },
        ]}
      >
        <View style={[styles.checkbox, { borderColor: colors.sub, backgroundColor: done ? colors.accentFill : colors.card }]}>
          {done && <Text style={[styles.check, { color: colors.onAccent, fontFamily: fonts.chrome }]}>✓</Text>}
        </View>
      </Pressable>

      <Pressable
        onPress={() => onPress(task)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={a11yParts}
        accessibilityHint="상세 보기"
        style={({ pressed }) => [styles.body, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
      >
        <View style={styles.titleRow}>
          {child && <RetroBadge text="↳ 서브" tone="accent2" />}
          {showRoutineBadge && <RetroBadge text="루틴" tone="sub" icon={<PixelIcon name="loop" size={10} />} />}
          {overdue && <RetroBadge text="마감 지남" tone="accent" />}
          {task.status === 'IN_PROGRESS' && <RetroBadge text="진행 중" tone="accent2" />}
          {task.stickerCode && STICKER_SPRITES[task.stickerCode] && (
            <Image
              source={STICKER_SPRITES[task.stickerCode].img}
              style={styles.sticker}
              resizeMode="contain"
              accessibilityLabel={`스티커 ${STICKER_SPRITES[task.stickerCode].name}`}
            />
          )}
        </View>
        <Text
          style={[
            styles.title,
            { color: done ? colors.sub : colors.fg, fontFamily: fonts.display },
            done && styles.done,
          ]}
          numberOfLines={2}
        >
          {task.title}
        </Text>
        <View style={styles.meta}>
          {deadlineLabel && (
            <Text style={[styles.metaText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
              {deadlineLabel}
            </Text>
          )}
          {task.estimatedMinutes != null && (
            <Text style={[styles.metaText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
              {task.estimatedMinutes}분
            </Text>
          )}
          <Text style={[styles.metaText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
            P {Math.round((task.effectivePriority ?? 0) * 100)}
          </Text>
          {coins > 0 && !done && (
            <Text style={[styles.metaText, { color: colors.fg, fontFamily: fonts.chrome }]}>
              <CoinIcon size={10} /> +{coins}
            </Text>
          )}
          <Text style={[styles.metaText, { color: colors.subOnChip, fontFamily: fonts.body }]}>
            <PixelIcon name={category.icon} size={10} /> {category.label}
          </Text>
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingVertical: 8, alignItems: 'flex-start' },
  checkboxTarget: {
    width: 48, height: 48,
    borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  checkbox: {
    width: 22, height: 22, borderWidth: 2, borderRadius: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  check: { fontSize: 13, lineHeight: 15 },
  body: { flex: 1, minHeight: 48, gap: 3, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap', alignItems: 'center' },
  sticker: { width: 16, height: 16 },
  title: { fontSize: 15, lineHeight: 21 },
  done: { textDecorationLine: 'line-through' },
  meta: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  metaText: { fontSize: 10 },
});
