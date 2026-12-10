import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { announce } from '../../a11y/announce';
import type { DumpKind } from '../../api/types';
import { MOVED_NOTICE } from '../../brainDump/flow';
import { buildTree, parentOptions, switchKind, type ClientItem, type MovedField, type TreeNode } from '../../brainDump/items';
import PixelDots from '../common/PixelDots';
import { CategorySheet } from './CategorySheet';
import DumpGroupHeader from './DumpGroupHeader';
import type { CategorySide, ItemError } from './DumpItemEditor';
import DumpItemRow, { checkCenterY, DotStem, ITEM_ROW, STEM_X } from './DumpItemRow';
import { ParentSheet } from './ParentSheet';

function containsKey(nodes: TreeNode[], key: string | null): boolean {
  return key !== null && nodes.some((node) => node.item.key === key || containsKey(node.children, key));
}

type SheetTarget = { kind: 'category'; key: string; side: CategorySide } | { kind: 'parent'; key: string } | null;
type Update = (item: ClientItem) => ClientItem;

type Props = {
  items: ClientItem[];
  expandedKey: string | null;
  onExpand: (key: string | null) => void;
  onChange: (key: string, update: Update) => void;
  /** 확정 검증이 이 목록의 항목을 가리킬 때만 온다 */
  error: (ItemError & { itemKey: string }) | null;
  /** 구제해 펼친 항목 — 제목 칸에 TalkBack 초점을 준다 */
  focusKey: string | null;
  onFocused: () => void;
  /** useDumpFlow 시계 */
  clock: () => Date;
  disabled: boolean;
  onReveal?: (row: View | null) => void;
};

/**
 * 결과 항목 목록. buildTree 결과를 그린다 — 자식은 실효 부모 아래 32 들여 쓰고 └ 점선으로 잇고,
 * 머리글을 해제하거나 아이디어를 빼면 연결선 없이 뿌리 자리로 간다(설계 §6, 묶음 (나)).
 * 카테고리·머리글 시트는 행 밖에 둔다 — 펼친 행은 접히면 언마운트된다.
 */
export default function DumpItemList({
  items, expandedKey, onExpand, onChange, error, focusKey, onFocused, clock, disabled, onReveal,
}: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  // 종류를 바꾼 알림은 다음 편집 때 사라진다.
  const [moved, setMoved] = useState<{ key: string; what: MovedField } | null>(null);
  const [sheet, setSheet] = useState<SheetTarget>(null);
  const categoryRef = useRef<BottomSheetModal>(null);
  const parentRef = useRef<BottomSheetModal>(null);
  const tree = useMemo(() => buildTree(items), [items]);
  const now = clock();

  const change = (key: string, update: Update) => {
    setMoved(null);
    onChange(key, update);
  };
  const switchTo = (item: ClientItem, kind: DumpKind) => {
    const { moved: what } = switchKind(item, kind);
    setMoved(what ? { key: item.key, what } : null);
    if (what) announce(MOVED_NOTICE[what]);
    onChange(item.key, (current) => switchKind(current, kind).item);
  };
  const toggleExpand = (key: string) => onExpand(expandedKey === key ? null : key);
  const toggleCollapse = (key: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const openCategory = (key: string, side: CategorySide) => {
    setSheet({ kind: 'category', key, side });
    categoryRef.current?.present();
  };
  const openParent = (key: string) => {
    setSheet({ kind: 'parent', key });
    parentRef.current?.present();
  };

  const sheetItem = sheet ? items.find((item) => item.key === sheet.key) ?? null : null;
  const categorySide = sheet?.kind === 'category' ? sheet.side : null;
  const categoryValue = (categorySide && sheetItem?.[categorySide]?.category) || 'OTHER';
  const parentValue = sheet?.kind === 'parent' ? sheetItem?.idea?.parentKey ?? null : null;
  const parentChoices = sheet?.kind === 'parent' && sheetItem ? parentOptions(sheetItem, items) : [];

  const titleOf = (key: string | null | undefined) => (key ? items.find((item) => item.key === key)?.idea?.title ?? null : null);

  function renderRow(node: TreeNode, asGroup: boolean, hidden: boolean): ReactNode {
    const { item } = node;
    if (asGroup) {
      return (
        <DumpGroupHeader
          node={node}
          collapsed={hidden}
          disabled={disabled}
          onToggleCollapse={() => toggleCollapse(item.key)}
          onToggleExpand={() => toggleExpand(item.key)}
          onChange={(update) => change(item.key, update)}
        />
      );
    }
    const expanded = item.key === expandedKey;
    return (
      <DumpItemRow
        item={item}
        expanded={expanded}
        now={now}
        clock={clock}
        moved={moved?.key === item.key ? moved.what : null}
        error={error?.itemKey === item.key ? error : null}
        parentTitle={expanded ? titleOf(item.idea?.parentKey) : null}
        disabled={disabled}
        focusTitle={expanded && focusKey === item.key}
        onFocused={onFocused}
        onToggleExpand={() => toggleExpand(item.key)}
        onChange={(update) => change(item.key, update)}
        onKind={(kind) => switchTo(item, kind)}
        onOpenCategory={(side) => openCategory(item.key, side)}
        onOpenParent={() => openParent(item.key)}
        onReveal={onReveal}
      />
    );
  }

  function renderNodes(nodes: TreeNode[], depth: number): ReactNode[] {
    return nodes.map((node, index) => {
      const { item } = node;
      const hasKids = node.children.length > 0;
      const asGroup = hasKids && item.key !== expandedKey;
      // 펼친 자식(오류로 펼친 항목 등)이 접힌 묶음 안에 숨지 않게 한다.
      const hidden = asGroup && collapsed.has(item.key) && !containsKey(node.children, expandedKey);
      const row = renderRow(node, asGroup, hidden);
      const kids = hasKids && !hidden ? renderNodes(node.children, depth + 1) : null;
      if (depth === 0) {
        return (
          <Fragment key={item.key}>
            {index > 0 ? <PixelDots /> : null}
            {row}
            {kids}
          </Fragment>
        );
      }
      // └ 연결선: 위 형제에서 내려와 이 행의 체크 높이에서 꺾는다. 마지막 자식에서 끝난다.
      const turn = checkCenterY(asGroup ? 'group' : item.key === expandedKey ? 'expanded' : 'row');
      const last = index === nodes.length - 1;
      return (
        <View key={item.key} testID={`dump-child-${item.key}`} style={styles.child}>
          {row}
          {kids}
          <DotStem testID="dump-tree-v" style={[styles.stem, last ? { height: turn + 1 } : styles.stemFull]} />
          <View testID="dump-tree-h" pointerEvents="none" style={[styles.branch, { top: turn - 1 }]}>
            <PixelDots />
          </View>
        </View>
      );
    });
  }

  return (
    <View testID="dump-list">
      {renderNodes(tree, 0)}
      <CategorySheet
        ref={categoryRef}
        value={categoryValue}
        onChange={(category) => {
          if (sheet?.kind !== 'category') return;
          const { side } = sheet;
          change(sheet.key, (current) => (current[side] ? { ...current, [side]: { ...current[side], category } } : current));
        }}
      />
      <ParentSheet
        ref={parentRef}
        value={parentValue}
        options={parentChoices}
        onChange={(parentKey) => {
          if (sheet?.kind !== 'parent') return;
          change(sheet.key, (current) => (current.idea ? { ...current, idea: { ...current.idea, parentKey } } : current));
        }}
      />
    </View>
  );
}

const CHILD_X = STEM_X - ITEM_ROW.childIndent;

const styles = StyleSheet.create({
  child: { marginLeft: ITEM_ROW.childIndent },
  stem: { position: 'absolute', left: CHILD_X, top: 0 },
  stemFull: { bottom: 0 },
  // 자식 체크 상자 테두리 앞(x=2)까지
  branch: { position: 'absolute', left: CHILD_X, width: ITEM_ROW.padX - 2 - CHILD_X },
});
