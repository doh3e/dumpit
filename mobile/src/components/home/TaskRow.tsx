import { Fragment, memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TaskResponse, TaskStatus } from '../../api/types';
import { HOME } from '../../layout/homeMetrics';
import { getCategory } from '../../tasks/constants';
import { calcCompletionCoins } from '../../tasks/rewards';
import { SpriteImage } from '../shop/SpriteImage';
import { STICKER_SPRITES } from '../../tasks/stickers';
import { minutesText, rowDueText } from '../../tasks/taskTabs';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH, pressOrigin, type PressOrigin } from '../common/hit';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelGlyph from '../common/PixelGlyph';

const INSET = 16;
const CHILD_INDENT = 24;
const CHECK_SLOT = 18;
const CONTENT = HOME.rowTitleLine + HOME.rowMetaLine;
const BODY_BLEED = 4;

type Props = {
  task: TaskResponse;
  overdue?: boolean;
  child?: boolean;
  onToggle: (task: TaskResponse, next: TaskStatus, pos?: PressOrigin) => void;
  onPress: (task: TaskResponse) => void;
  /** 마감 글자 기준 시각. 홈은 useMinuteClock 값을 넘긴다(렌더 중 new Date()는 React Compiler 캐시로 멈춰 보인다) */
  now?: Date;
};

export const TaskRow = memo(function TaskRow({ task, overdue = false, child = false, onToggle, onPress, now }: Props) {
  const { colors, fonts } = useTheme();
  const [pressed, setPressed] = useState(false);
  const done = task.status === 'DONE';
  const inProgress = !done && !overdue && task.status === 'IN_PROGRESS';
  const category = getCategory(task.category);
  // 레거시 category=ROUTINE 태스크는 카테고리 이름이 이미 '루틴'이다
  const routine = !!task.routineId && task.category !== 'ROUTINE';
  const minutes = minutesText(task.estimatedMinutes);
  // 끝낸 행은 서버가 실제 지급한 금액(일일 점감 반영), 끝나지 않은 행은 예상 보상이다(웹 TaskRow와 같다)
  const coins = done ? task.coinsGranted : calcCompletionCoins(task);
  const due = rowDueText(task, now);
  const sticker = task.stickerCode ? STICKER_SPRITES[task.stickerCode] : undefined;

  // 눌림 바탕 chip 위에서 sub는 4.5:1에 못 미치고(subOnChip으로), accentText도 일부 배경 스킨에서 모자란다(fg로).
  const quiet = pressed ? colors.subOnChip : colors.sub;
  // 좁은 폭에서는 카테고리·분 글자만 준다 — 상태 낱말과 코인이 "…"로 잘리면 뜻을 잃는다
  const meta = [
    { text: category.label, color: quiet, shrink: true },
    routine ? { text: '루틴', color: quiet, shrink: false } : null,
    minutes ? { text: minutes, color: quiet, shrink: true } : null,
    inProgress ? { text: '진행 중', color: pressed ? colors.fg : colors.accentText, shrink: false } : null,
    overdue ? { text: '마감 지남', color: colors.dangerText, shrink: false } : null,
  ].filter((part) => part !== null);

  // 본문 Pressable이 accessible이라 자식 글자는 따로 읽히지 않는다 — 보이는 글자를 모두 이름에 담는다.
  const label = [
    child ? '서브 태스크' : null,
    task.title,
    routine ? '루틴' : null,
    overdue ? '마감 지남' : null,
    inProgress ? '진행 중' : null,
    !done && task.deadline ? `마감 ${due}` : due,
    minutes,
    coins > 0 ? (done ? `받은 코인 ${coins}개` : `완료하면 코인 ${coins}개`) : null,
    category.label,
  ].filter(Boolean).join(', ');

  return (
    <View
      testID={`task-row-${task.taskId}`}
      pointerEvents="box-none"
      style={[styles.row, child && styles.child]}
    >
      <View testID="task-check-slot" style={styles.checkSlot}>
        <PixelCheckbox
          checked={done}
          label={`${task.title} ${done ? '완료 해제' : '완료'}`}
          onChange={(_next, event) => onToggle(task, done ? 'TODO' : 'DONE', pressOrigin(event) ?? undefined)}
        />
      </View>
      <View testID="task-cat" pointerEvents="none">
        <PixelGlyph name={category.catKey} cat={category.catKey} size={24} />
      </View>
      <Pressable
        onPress={() => onPress(task)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="상세 보기"
        style={[styles.body, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
      >
        <View style={styles.main}>
          <View style={styles.titleLine}>
            <Text
              numberOfLines={1}
              style={[
                styles.title,
                { fontFamily: fonts.display, color: done ? quiet : colors.fg },
                done && styles.struck,
              ]}
            >
              {task.title}
            </Text>
            {sticker ? <SpriteImage sprite={sticker} size={16} /> : null}
          </View>
          <View testID="task-meta" style={styles.meta}>
            {meta.map((part, i) => (
              <Fragment key={part.text}>
                {i > 0 ? <Text style={[styles.metaText, { fontFamily: fonts.body, color: quiet }]}>·</Text> : null}
                <Text
                  numberOfLines={1}
                  style={[styles.metaText, part.shrink ? styles.word : styles.fixed, { fontFamily: fonts.body, color: part.color }]}
                >
                  {part.text}
                </Text>
              </Fragment>
            ))}
            {coins > 0 ? (
              <View testID="task-coin" style={styles.coin}>
                <View style={styles.coinGlyph}>
                  <PixelGlyph name="coin" size={24} />
                </View>
                <Text style={[styles.coinText, { fontFamily: fonts.chrome, color: quiet }]}>{`+${coins}`}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.due, { fontFamily: fonts.chrome, color: done ? quiet : overdue ? colors.dangerText : colors.fg }]}
        >
          {due}
        </Text>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: HOME.rowPadV, minHeight: HOME.rowMinHeight, paddingLeft: INSET },
  child: { paddingLeft: INSET + CHILD_INDENT },
  // 48dp 누름 상자를 18dp 칸·44dp 줄 안에 음수 여백으로 넣는다 — 행 높이·간격은 그대로다.
  // 16dp 상자 왼쪽은 INSET + 2라 바깥 테두리 2가 16 선에 온다. 누름 상자를 1 오른쪽으로 옮기고 칸이 차지하는 폭은 18 그대로다.
  checkSlot: {
    marginLeft: (CHECK_SLOT - MIN_TOUCH) / 2 + 1,
    marginRight: (CHECK_SLOT - MIN_TOUCH) / 2 - 1,
    marginVertical: (CONTENT - MIN_TOUCH) / 2,
  },
  body: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TOUCH,
    marginVertical: (CONTENT - MIN_TOUCH) / 2,
    marginLeft: -BODY_BLEED,
    paddingLeft: BODY_BLEED,
    paddingRight: INSET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  main: { flex: 1, minWidth: 0 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, fontSize: 15, lineHeight: HOME.rowTitleLine },
  struck: { textDecorationLine: 'line-through' },
  // 낱말 간격 4 + 가운뎃점 + 4. 코인은 점 없이 marginLeft 8을 띄운다.
  meta: { height: HOME.rowMetaLine, flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, lineHeight: 17 },
  word: { flexShrink: 1 },
  fixed: { flexShrink: 0 },
  coin: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 8, flexShrink: 0 },
  coinGlyph: { marginVertical: -8 },
  coinText: { fontSize: 14, lineHeight: 21 },
  due: { flexShrink: 0, fontSize: 14, lineHeight: 21 },
});
