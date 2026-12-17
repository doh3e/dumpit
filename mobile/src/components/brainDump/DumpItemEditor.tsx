import { useEffect, useRef, type ReactNode, type Ref, type RefObject } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { announce } from '../../a11y/announce';
import type { DumpKind } from '../../api/types';
import { MOVED_NOTICE } from '../../brainDump/flow';
import {
  MAX_IDEA_CONTENT_LENGTH,
  MAX_TASK_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  leadPart,
  minutesFromInput,
  withDeadlineMode,
  type ClientItem,
  type DeadlineMode,
  type IdeaEdit,
  type MovedField,
  type TaskEdit,
} from '../../brainDump/items';
import { getCategory } from '../../tasks/constants';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import PixelMark from '../common/PixelMark';
import { TAB } from '../common/TabStrip';
import DeadlineModeRow from './DeadlineModeRow';

/**
 * 시안 dump_v1 B3-2·B4 .phone .ed: 이름 열 56, 줄 간격 6, 칸 사이 8, 머리줄 아래 10.
 * field: 칸 모양 높이(시안 .fld 32). 누르는 자리는 위아래로 넓혀 48dp다.
 */
export const EDITOR = { labelCol: 56, rowGap: 6, colGap: 8, top: 10, field: 32, frame: 2, subGap: 12 } as const;
const PULL = (MIN_TOUCH - EDITOR.field) / 2;
/** 머리줄 칸(제목 칸 + 테두리 위아래) 높이 */
export const EDITOR_HEAD = EDITOR.field + 2 * EDITOR.frame;

export type ItemError = { field?: string; message: string };
export type CategorySide = 'task' | 'idea';

export const KIND_LABEL: Record<DumpKind, string> = { TASK: '할 일', IDEA: '아이디어', BOTH: '둘 다' };
const KIND_ORDER: DumpKind[] = ['TASK', 'IDEA', 'BOTH'];

// 칸 아래에 붙일 수 있는 서버 검증 칸(DUMP_ITEM_INVALID.field). 그 밖(key·kind, 지금 종류에 없는 칸)은 토글 아래에 둔다.
const TASK_FIELDS = ['task.title', 'task.deadline', 'task.estimatedMinutes', 'task.description', 'task.category'];
const IDEA_FIELDS = ['idea.title', 'idea.content', 'idea.category', 'idea.parentKey'];

function placedFields(kind: DumpKind): string[] {
  if (kind === 'TASK') return TASK_FIELDS;
  if (kind === 'IDEA') return IDEA_FIELDS;
  return [...TASK_FIELDS, ...IDEA_FIELDS];
}

export const itemTitle = (item: ClientItem) => leadPart(item).title;

export function KindTag({ label, testID }: { label: string; testID?: string }) {
  const { colors, fonts } = useTheme();
  return (
    <Text testID={testID} style={[styles.tag, { backgroundColor: colors.chip, color: colors.fg, fontFamily: fonts.chrome }]}>
      {label}
    </Text>
  );
}

/** 종류 토글 — 탭 규격(TabStrip TAB) 띠, 누르는 칸은 48dp다. 값 고르기라 TabStrip(tab) 대신 radio로 둔다 */
export function KindToggle({ title, kind, disabled, onKind }: {
  title: string; kind: DumpKind; disabled: boolean; onKind: (kind: DumpKind) => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={`${title} 종류`} style={styles.toggle}>
      <View pointerEvents="none" style={[styles.toggleBand, { backgroundColor: colors.chip }]} />
      {KIND_ORDER.map((value) => {
        const label = KIND_LABEL[value];
        const selected = value === kind;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ selected, disabled }}
            onPress={disabled ? undefined : () => onKind(value)}
            style={styles.toggleItem}
          >
            <View style={[styles.toggleVisual, { backgroundColor: selected ? colors.accentSoft : 'transparent' }]}>
              <Text
                style={[styles.toggleText, {
                  color: selected ? colors.onAccentSoft : colors.fg,
                  fontFamily: selected ? fonts.displayBold : fonts.display,
                }]}
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

type TextFieldProps = {
  ref?: Ref<TextInput>;
  label: string;
  value: string;
  onValue: (value: string) => void;
  invalid: boolean;
  disabled: boolean;
  placeholder?: string;
  maxLength?: number;
  variant?: 'title' | 'body' | 'number';
};

function TextField({ ref, label, value, onValue, invalid, disabled, placeholder, maxLength, variant = 'body' }: TextFieldProps) {
  const { colors, fonts } = useTheme();
  const font = variant === 'title' ? fonts.displayBold : variant === 'number' ? fonts.chrome : fonts.body;
  return (
    <PixelFrame
      color={invalid ? colors.dangerText : colors.line}
      style={[styles.fieldBox, variant === 'number' ? styles.numberBox : styles.grow, { backgroundColor: colors.card }]}
    >
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        value={value}
        onChangeText={onValue}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor={colors.sub}
        maxLength={maxLength}
        keyboardType={variant === 'number' ? 'number-pad' : 'default'}
        style={[
          styles.input,
          {
            color: colors.fg,
            fontFamily: font,
            fontSize: variant === 'title' ? 14.5 : 14,
            textAlign: variant === 'number' ? 'right' : 'left',
          },
        ]}
      />
    </PixelFrame>
  );
}

function SelectField({ label, value, glyph, grow, invalid, disabled, onPress }: {
  label: string; value: string; glyph?: ReactNode; grow: boolean; invalid: boolean; disabled: boolean; onPress: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <PixelFrame
      color={invalid ? colors.dangerText : colors.line}
      style={[styles.fieldBox, grow ? styles.grow : styles.shrink, { backgroundColor: colors.card }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        accessibilityState={{ disabled }}
        onPress={disabled ? undefined : onPress}
        style={[styles.select, glyph ? styles.selectGlyph : null]}
      >
        {glyph}
        <Text numberOfLines={1} style={[styles.selectText, grow && styles.grow, { color: colors.fg, fontFamily: fonts.body }]}>
          {value}
        </Text>
        <PixelMark name="chevron" size={12} color={colors.sub} />
      </Pressable>
    </PixelFrame>
  );
}

function FieldError({ ref, message, wide = false }: { ref?: Ref<Text>; message: string | null; wide?: boolean }) {
  const { colors, fonts } = useTheme();
  if (!message) return null;
  return (
    <Text ref={ref} style={[styles.error, !wide && styles.errorIndent, { color: colors.dangerText, fontFamily: fonts.bodyBold }]}>
      {message}
    </Text>
  );
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.fieldRow}>
      {/* 칸이 같은 이름을 갖는다 — 이름표는 TalkBack에서 숨긴다. 펼친 항목은 카테고리 색 바탕이라 fg다(U37) */}
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.label, { color: colors.fg, fontFamily: fonts.bodyBold }]}
      >
        {label}
      </Text>
      <View style={styles.value}>{children}</View>
    </View>
  );
}

/** 카테고리 도트 아이콘(24). 접힌 행·편집 머리줄·선택 칸이 함께 쓴다. */
export function CategoryGlyph({ category }: { category: string | null }) {
  const { catKey } = getCategory(category);
  return <PixelGlyph name={catKey} cat={catKey} size={24} />;
}

type Props = {
  item: ClientItem;
  disabled: boolean;
  moved: MovedField;
  error: ItemError | null;
  /** 이번 그림의 시각(마감 최소값) */
  now: Date;
  /** 누른 때의 시각 — useDumpFlow 시계 */
  clock: () => Date;
  /** 머리글 칸에 보일 제목(없으면 null) */
  parentTitle: string | null;
  focusTitle: boolean;
  onFocused: () => void;
  onChange: (update: (item: ClientItem) => ClientItem) => void;
  onKind: (kind: DumpKind) => void;
  onCollapse: () => void;
  onOpenCategory: (side: CategorySide) => void;
  onOpenParent: () => void;
};

/**
 * 펼친 항목의 편집(시안 B3-2·B4): 머리줄(아이콘 · 제목 칸) → 종류 토글 → 알림 → 칸들.
 * 둘 다는 할 일 묶음 → 점선 → [아이디어 꼬리표 + 제목 칸] → 아이디어 칸이고, 카테고리 칸도 묶음마다 있다.
 * 체크 상자는 부르는 행이 그린다.
 */
export default function DumpItemEditor({
  item, disabled, moved, error, now, clock, parentTitle, focusTitle, onFocused,
  onChange, onKind, onCollapse, onOpenCategory, onOpenParent,
}: Props) {
  const { colors } = useTheme();
  const headRef = useRef<TextInput>(null);
  const ideaTitleRef = useRef<TextInput>(null);
  const minutesRef = useRef<TextInput>(null);
  const descriptionRef = useRef<TextInput>(null);
  const contentRef = useRef<TextInput>(null);
  const errorRef = useRef<Text>(null);
  const title = itemTitle(item);
  const both = item.kind === 'BOTH';
  const headSide = item.kind === 'IDEA' ? 'idea' : 'task';
  const errorOf = (field: string) => (error?.field === field ? error.message : null);
  const topError = error && !placedFields(item.kind).includes(error.field ?? '') ? error.message : null;

  // 확정 검증이 막은 칸으로 간다. 글 칸은 입력 초점을, 그 밖은 칸 아래 문구에 TalkBack 초점을 준다.
  // 오류가 새로 올 때만 — 다른 칸을 고치는 동안 초점을 뺏지 않는다(그 항목을 고치면 오류는 거둬진다).
  // 입력 초점은 칸 이름만 읽혀 글 칸 오류는 문구를 따로 알린다. 화면은 항목 오류를 알리지 않으므로 한 번만 읽힌다.
  useEffect(() => {
    if (!error) return;
    const inputs: Record<string, RefObject<TextInput | null>> = {
      [`${headSide}.title`]: headRef,
      'task.estimatedMinutes': minutesRef,
      'task.description': descriptionRef,
      'idea.content': contentRef,
      ...(both ? { 'idea.title': ideaTitleRef } : {}),
    };
    const target = error.field ? inputs[error.field]?.current : null;
    if (target) {
      target.focus();
      announce(error.message);
    } else if (errorRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(errorRef.current, 'focus');
    }
  }, [error, headSide, both]);

  // 구제한 항목은 제목 칸에 TalkBack 초점만 준다 — 입력 초점은 키보드를 올려 화면을 가린다.
  useEffect(() => {
    if (!focusTitle) return;
    if (headRef.current) AccessibilityInfo.sendAccessibilityEvent(headRef.current, 'focus');
    onFocused();
  }, [focusTitle, onFocused]);

  const setTask = (patch: Partial<TaskEdit>) => onChange((current) => ({ ...current, task: { ...current.task!, ...patch } }));
  const setIdea = (patch: Partial<IdeaEdit>) => onChange((current) => ({ ...current, idea: { ...current.idea!, ...patch } }));
  const changeMode = (mode: DeadlineMode) => onChange((current) => ({
    ...current,
    task: withDeadlineMode(current.task!, mode, clock()),
  }));
  const changeMinutes = (raw: string) => setTask({ estimatedMinutes: minutesFromInput(raw) });

  const categoryField = (side: CategorySide, category: string | null) => (
    <SelectField
      label={both ? (side === 'task' ? '할 일 카테고리' : '아이디어 카테고리') : '카테고리'}
      value={getCategory(category).label}
      glyph={<CategoryGlyph category={category} />}
      grow
      invalid={errorOf(`${side}.category`) !== null}
      disabled={disabled}
      onPress={() => onOpenCategory(side)}
    />
  );

  const taskFields = (task: TaskEdit) => (
    <>
      <FieldRow label="마감">
        {/* 칸 너비를 정해 두어야 세 칸과 직접 입력 칸이 좁은 폭에서 줄을 바꾼다 */}
        <View style={styles.grow}>
          <DeadlineModeRow
            mode={task.deadlineMode}
            onModeChange={changeMode}
            deadline={task.deadline}
            onDeadlineChange={(deadline) => setTask({ deadline })}
            minimumDate={now}
            disabled={disabled}
          />
        </View>
      </FieldRow>
      <FieldError ref={errorRef} message={errorOf('task.deadline')} />
      <FieldRow label="예상 시간">
        <TextField
          ref={minutesRef}
          label="예상 시간"
          variant="number"
          value={task.estimatedMinutes == null ? '' : String(task.estimatedMinutes)}
          onValue={changeMinutes}
          placeholder="—"
          invalid={errorOf('task.estimatedMinutes') !== null}
          disabled={disabled}
        />
        <UnitText />
      </FieldRow>
      <FieldError ref={errorRef} message={errorOf('task.estimatedMinutes')} />
      <FieldRow label="설명">
        <TextField
          ref={descriptionRef}
          label="설명"
          value={task.description ?? ''}
          onValue={(description) => setTask({ description })}
          placeholder="설명 (선택)"
          maxLength={MAX_TASK_DESCRIPTION_LENGTH}
          invalid={errorOf('task.description') !== null}
          disabled={disabled}
        />
      </FieldRow>
      <FieldError ref={errorRef} message={errorOf('task.description')} />
      <FieldRow label="카테고리">{categoryField('task', task.category)}</FieldRow>
      <FieldError ref={errorRef} message={errorOf('task.category')} />
    </>
  );

  const ideaFields = (idea: IdeaEdit) => (
    <>
      <FieldRow label="내용">
        <TextField
          ref={contentRef}
          label="내용"
          value={idea.content}
          onValue={(content) => setIdea({ content })}
          placeholder="내용 (선택)"
          maxLength={MAX_IDEA_CONTENT_LENGTH}
          invalid={errorOf('idea.content') !== null}
          disabled={disabled}
        />
      </FieldRow>
      <FieldError ref={errorRef} message={errorOf('idea.content')} />
      <FieldRow label="카테고리">{categoryField('idea', idea.category)}</FieldRow>
      <FieldError ref={errorRef} message={errorOf('idea.category')} />
      <FieldRow label="머리글">
        <SelectField
          label="머리글"
          value={parentTitle ?? '없음'}
          grow={false}
          invalid={errorOf('idea.parentKey') !== null}
          disabled={disabled}
          onPress={onOpenParent}
        />
      </FieldRow>
      <FieldError ref={errorRef} message={errorOf('idea.parentKey')} />
    </>
  );

  const headCategory = leadPart(item).category;
  return (
    <View testID="dump-editor">
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 접기`}
          accessibilityState={{ expanded: true }}
          onPress={onCollapse}
          style={styles.iconButton}
        >
          <CategoryGlyph category={headCategory} />
        </Pressable>
        {both ? <KindTag label="할 일" /> : null}
        <TextField
          ref={headRef}
          label={headSide === 'idea' ? '아이디어 제목' : '할 일 제목'}
          variant="title"
          value={item[headSide]!.title}
          onValue={(value) => (headSide === 'idea' ? setIdea({ title: value }) : setTask({ title: value }))}
          maxLength={MAX_TITLE_LENGTH}
          invalid={errorOf(`${headSide}.title`) !== null}
          disabled={disabled}
        />
      </View>
      <FieldError ref={errorRef} message={errorOf(`${headSide}.title`)} wide />
      <View style={styles.fields}>
        <KindToggle title={title} kind={item.kind} disabled={disabled} onKind={onKind} />
        {moved ? (
          <Text testID="dump-moved" style={[styles.moved, { color: colors.fg }]}>{MOVED_NOTICE[moved]}</Text>
        ) : null}
        <FieldError ref={errorRef} message={topError} wide />
        {item.task ? taskFields(item.task) : null}
        {item.kind === 'IDEA' && item.idea ? ideaFields(item.idea) : null}
      </View>
      {both && item.idea ? (
        <>
          <PixelDots style={styles.subDots} />
          <View style={[styles.head, styles.subHead]}>
            <View style={styles.subIcon}>
              <CategoryGlyph category={item.idea.category} />
            </View>
            <KindTag label="아이디어" />
            <TextField
              ref={ideaTitleRef}
              label="아이디어 제목"
              variant="title"
              value={item.idea.title}
              onValue={(value) => setIdea({ title: value })}
              maxLength={MAX_TITLE_LENGTH}
              invalid={errorOf('idea.title') !== null}
              disabled={disabled}
            />
          </View>
          <FieldError ref={errorRef} message={errorOf('idea.title')} wide />
          <View style={styles.fields}>{ideaFields(item.idea)}</View>
        </>
      ) : null}
    </View>
  );
}

function UnitText() {
  const { colors, fonts } = useTheme();
  return (
    <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.unit, { color: colors.fg, fontFamily: fonts.bodyBold }]}>
      분
    </Text>
  );
}

const LEAD = 28;

const styles = StyleSheet.create({
  head: { minHeight: EDITOR_HEAD, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: LEAD },
  subHead: { paddingTop: EDITOR.subGap },
  subDots: { marginTop: EDITOR.subGap },
  subIcon: { width: 24, alignItems: 'center' },
  iconButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    marginHorizontal: (24 - MIN_TOUCH) / 2,
    marginVertical: (EDITOR_HEAD - MIN_TOUCH) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: { flexShrink: 0, fontSize: 12, lineHeight: 16, paddingVertical: 1, paddingHorizontal: 5 },
  fields: { marginTop: EDITOR.top, gap: EDITOR.rowGap },
  toggle: { height: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2, gap: 2 },
  toggleBand: { position: 'absolute', left: 0, right: 0, top: (MIN_TOUCH - TAB.band) / 2, height: TAB.band },
  toggleItem: { flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' },
  toggleVisual: { paddingVertical: TAB.padV, paddingHorizontal: TAB.padH, alignItems: 'center' },
  toggleText: { fontSize: TAB.fontSize, lineHeight: TAB.lineHeight },
  moved: { fontSize: 12.5, lineHeight: 18, paddingVertical: 2 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: EDITOR.colGap },
  label: { width: EDITOR.labelCol, fontSize: 12, lineHeight: 16 },
  value: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  fieldBox: { height: EDITOR.field, margin: EDITOR.frame, justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, maxWidth: '100%' },
  numberBox: { width: 56 },
  input: {
    height: MIN_TOUCH,
    marginVertical: -PULL,
    paddingVertical: 0,
    paddingHorizontal: 10,
    textAlignVertical: 'center',
  },
  select: {
    minHeight: MIN_TOUCH,
    marginVertical: -PULL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 10,
    paddingRight: 10,
  },
  selectGlyph: { gap: 6, paddingLeft: 6 },
  selectText: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  unit: { fontSize: 12, lineHeight: 16 },
  error: { fontSize: 12.5, lineHeight: 18 },
  errorIndent: { marginLeft: EDITOR.labelCol + EDITOR.colGap },
});
