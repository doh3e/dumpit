import { useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { DumpKind } from '../../api/types';
import {
  highlightColor,
  leadPart,
  type ClientItem,
  type IdeaEdit,
  type MovedField,
  type TaskEdit,
} from '../../brainDump/items';
import { getCategory } from '../../tasks/constants';
import { formatDueLabel } from '../../tasks/dates';
import { mixHex } from '../../theme/mix';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { PixelCheckbox } from '../common/PixelCheckbox';
import DumpItemEditor, {
  CategoryGlyph,
  EDITOR_HEAD,
  itemTitle,
  KIND_LABEL,
  KindTag,
  type CategorySide,
  type ItemError,
} from './DumpItemEditor';

/**
 * 시안 dump_v1 B3 .phone .it·.ih·.gh 치수.
 * checkTop: 체크 상자(16) 위 끝이 첫 줄 위에서 떨어진 거리(24 줄 가운데). childIndent: 묶음 자식 들여쓰기.
 */
export const ITEM_ROW = {
  padY: 6, // spacing-ok: 두 줄 행 24 + 18 + 6·2 = 54
  padX: 4,
  gap: 8,
  checkCol: 20,
  checkTop: 4,
  icon: 24,
  titleLine: 24,
  metaLine: 18,
  childIndent: 32,
  groupPadY: 8,
} as const;

const BOX = 16;
const LEAD = ITEM_ROW.checkCol + ITEM_ROW.gap;
/** 묶음 연결선(세로)의 x — 체크 상자 가운데. 머리줄·자식 연결선이 모두 이 값에서 나온다. */
export const STEM_X = ITEM_ROW.padX + ITEM_ROW.checkCol / 2 - 1;

/** 행 위 끝에서 체크 상자 가운데까지. 자식 연결선이 이 높이에서 꺾인다. */
export function checkCenterY(variant: 'row' | 'expanded' | 'group'): number {
  if (variant === 'group') return ITEM_ROW.groupPadY + ITEM_ROW.titleLine / 2;
  if (variant === 'expanded') return ITEM_ROW.padY + EDITOR_HEAD / 2;
  return ITEM_ROW.padY + ITEM_ROW.checkTop + BOX / 2;
}

/** 묶음 머리줄 아래로 내려가는 선의 시작 — 체크 상자 테두리 아래 2 */
export const GROUP_STEM_TOP = checkCenterY('group') + BOX / 2 + 4;

const DOT = 2;

/** 묶음 세로 연결선: 2dp 점 + 2dp 간격(--px-dot). 길이는 자리를 잰 뒤에 안다. */
export function DotStem({ style, testID }: { style: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const [height, setHeight] = useState(0);
  const count = Math.max(0, Math.floor((height + DOT) / (DOT * 2)));
  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      style={[styles.stem, style]}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: DOT, height: DOT, backgroundColor: colors.pxDot }} />
      ))}
    </View>
  );
}

type Meta = { due: string | null; rest: string };

function taskMeta(task: TaskEdit, now: Date): Meta {
  const due = task.deadlineMode !== 'NONE' && task.deadline ? formatDueLabel(task.deadline, now) : null;
  const minutes = task.estimatedMinutes ? ` · ${task.estimatedMinutes}분` : '';
  return { due, rest: `${minutes} · ${getCategory(task.category).label}` };
}

function ideaMeta(idea: IdeaEdit): Meta {
  return { due: null, rest: [getCategory(idea.category).label, idea.content].filter(Boolean).join(' · ') };
}

const metaText = ({ due, rest }: Meta, task: boolean) => (task ? `${due ?? '언젠가'}${rest}` : rest);

function MetaLine({ meta, task }: { meta: Meta; task: boolean }) {
  const { colors, fonts } = useTheme();
  return (
    <Text numberOfLines={1} style={[styles.meta, { color: colors.sub, fontFamily: fonts.body }]}>
      {task ? (
        <Text style={{ fontFamily: fonts.chrome, color: meta.due ? colors.warnText : colors.sub }}>{meta.due ?? '언젠가'}</Text>
      ) : null}
      {meta.rest}
    </Text>
  );
}

function RowGlyph({ category }: { category: string | null }) {
  return (
    <View style={styles.icon}>
      <CategoryGlyph category={category} />
    </View>
  );
}

function BothLine({ label, title, category, meta, task }: {
  label: string; title: string; category: string | null; meta: Meta; task: boolean;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.bothLine}>
      <RowGlyph category={category} />
      <View style={styles.main}>
        <View style={styles.bothTitle}>
          <KindTag label={label} />
          <Text numberOfLines={1} style={[styles.title, styles.shrink, { color: colors.fg, fontFamily: fonts.display }]}>{title}</Text>
        </View>
        <MetaLine meta={meta} task={task} />
      </View>
    </View>
  );
}

type Props = {
  item: ClientItem;
  expanded: boolean;
  now: Date;
  clock: () => Date;
  moved: MovedField;
  error: ItemError | null;
  parentTitle: string | null;
  disabled: boolean;
  focusTitle: boolean;
  onFocused: () => void;
  onToggleExpand: () => void;
  onChange: (update: (item: ClientItem) => ClientItem) => void;
  onKind: (kind: DumpKind) => void;
  onOpenCategory: (side: CategorySide) => void;
  onOpenParent: () => void;
  /** 펼친 행을 목록 스크롤로 보이게 한다 */
  onReveal?: (row: View | null) => void;
};

/**
 * 항목 한 줄(시안 B3·B3-2·B4). 접힘: 체크 · 아이콘 · 제목+요약 · 종류 꼬리표(둘 다는 할 일·아이디어 두 줄).
 * 펼침: 카테고리 색 바탕 위 편집. 체크는 맨 뒤에 그려 이웃 누름 칸과 겹치는 자리를 이긴다.
 */
export default function DumpItemRow({
  item, expanded, now, clock, moved, error, parentTitle, disabled, focusTitle, onFocused,
  onToggleExpand, onChange, onKind, onOpenCategory, onOpenParent, onReveal,
}: Props) {
  const { colors, fonts, scheme } = useTheme();
  const rowRef = useRef<View>(null);
  const title = itemTitle(item);
  const category = leadPart(item).category;
  const tint = mixHex(highlightColor(category, scheme === 'dark'), colors.bg, scheme === 'dark' ? 0.11 : 0.13);

  useLayoutEffect(() => {
    if (expanded) onReveal?.(rowRef.current);
  }, [expanded, onReveal]);

  const check = (
    <View style={[styles.check, { top: checkCenterY(expanded ? 'expanded' : 'row') - MIN_TOUCH / 2 }]}>
      <PixelCheckbox
        checked={item.selected}
        label={`${title} 고르기`}
        disabled={disabled}
        onChange={(selected) => onChange((current) => ({ ...current, selected }))}
      />
    </View>
  );

  if (expanded) {
    return (
      <View ref={rowRef} testID={`dump-item-${item.key}`} style={[styles.row, { backgroundColor: tint }]}>
        <DumpItemEditor
          item={item}
          disabled={disabled}
          moved={moved}
          error={error}
          now={now}
          clock={clock}
          parentTitle={parentTitle}
          focusTitle={focusTitle}
          onFocused={onFocused}
          onChange={onChange}
          onKind={onKind}
          onCollapse={onToggleExpand}
          onOpenCategory={onOpenCategory}
          onOpenParent={onOpenParent}
        />
        {check}
      </View>
    );
  }

  let main;
  let label;
  if (item.kind === 'BOTH' && item.task && item.idea) {
    const tMeta = taskMeta(item.task, now);
    const iMeta = ideaMeta(item.idea);
    label = `할 일 ${item.task.title}, ${metaText(tMeta, true)}, 아이디어 ${item.idea.title}, ${metaText(iMeta, false)}, 둘 다`;
    main = (
      <View style={[styles.main, styles.bothLines]}>
        <BothLine label="할 일" title={item.task.title} category={item.task.category} meta={tMeta} task />
        <BothLine label="아이디어" title={item.idea.title} category={item.idea.category} meta={iMeta} task={false} />
      </View>
    );
  } else {
    const meta = item.task ? taskMeta(item.task, now) : ideaMeta(item.idea!);
    label = `${title}, ${KIND_LABEL[item.kind]}, ${metaText(meta, item.task !== null)}`;
    main = (
      <>
        <RowGlyph category={category} />
        <View style={styles.main}>
          <Text numberOfLines={1} style={[styles.title, { color: colors.fg, fontFamily: fonts.display }]}>{title}</Text>
          <MetaLine meta={meta} task={item.task !== null} />
        </View>
      </>
    );
  }

  return (
    <View ref={rowRef} testID={`dump-item-${item.key}`} style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="편집"
        accessibilityState={{ expanded: false, disabled }}
        onPress={disabled ? undefined : onToggleExpand}
        style={styles.body}
      >
        {main}
        <View style={styles.tagBox}>
          <KindTag testID="dump-kind-tag" label={KIND_LABEL[item.kind]} />
        </View>
      </Pressable>
      {check}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: ITEM_ROW.padY, paddingHorizontal: ITEM_ROW.padX },
  // 행 전체(체크 칸 밖)가 펼치기 자리다 — 위아래 여백까지 덮는다
  body: {
    minHeight: MIN_TOUCH,
    marginLeft: LEAD,
    // spacing-ok: 본문 안쪽·바깥 ±(padY + 1) = ±7 — 한 줄 행 상자 6·2 + (48 − 7·2) = 46(+ 구분선 2 = 48), 두 줄 6·2 + 42 = 54(+ 2 = 56)
    marginVertical: -(ITEM_ROW.padY + 1),
    paddingVertical: ITEM_ROW.padY + 1,
    marginRight: -ITEM_ROW.padX,
    paddingRight: ITEM_ROW.padX,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: ITEM_ROW.gap,
  },
  check: { position: 'absolute', left: ITEM_ROW.padX + ITEM_ROW.checkCol / 2 - MIN_TOUCH / 2 },
  icon: { marginTop: 0 },
  main: { flex: 1, minWidth: 0 },
  title: { fontSize: 14.5, lineHeight: ITEM_ROW.titleLine },
  shrink: { flexShrink: 1 },
  meta: { fontSize: 12.5, lineHeight: ITEM_ROW.metaLine },
  tagBox: { marginTop: 4 },
  bothLines: { gap: 4 },
  bothLine: { flexDirection: 'row', alignItems: 'flex-start', gap: ITEM_ROW.gap },
  bothTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  stem: { width: DOT, gap: DOT, overflow: 'hidden' },
});
