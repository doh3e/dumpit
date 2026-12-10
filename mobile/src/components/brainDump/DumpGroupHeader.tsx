import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ClientItem, TreeNode } from '../../brainDump/items';
import { getCategory } from '../../tasks/constants';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelGlyph from '../common/PixelGlyph';
import PixelMark from '../common/PixelMark';
import { KindTag } from './DumpItemEditor';
import { checkCenterY, DotStem, GROUP_STEM_TOP, ITEM_ROW, STEM_X } from './DumpItemRow';

const LEAD = ITEM_ROW.checkCol + ITEM_ROW.gap;
const FOLD_SLOT = 28;

type Props = {
  node: TreeNode;
  /** 자식을 접어 숨겼는지 */
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onToggleExpand: () => void;
  onChange: (update: (item: ClientItem) => ClientItem) => void;
};

/**
 * 묶음 머리줄(시안 B3, 묶음 모양 (나) 확정): 체크 · 아이콘 · 제목 · "아이디어 · n개" · 접기.
 * 자식이 있고 펼치지 않은 아이디어·둘 다에만 쓴다. n은 실효 자식 수(buildTree)다.
 * 자식이 보이면 체크 가운데에서 아래로 연결선이 내려간다.
 */
export default function DumpGroupHeader({ node, collapsed, disabled, onToggleCollapse, onToggleExpand, onChange }: Props) {
  const { colors, fonts } = useTheme();
  const { item } = node;
  const idea = item.idea!;
  const { catKey } = getCategory(idea.category);
  const count = `아이디어 · ${node.children.length}개`;
  return (
    <View testID={`dump-group-${item.key}`} style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${idea.title}, ${count}`}
        accessibilityHint="편집"
        accessibilityState={{ expanded: false, disabled }}
        onPress={disabled ? undefined : onToggleExpand}
        style={styles.body}
      >
        <PixelGlyph name={catKey} cat={catKey} size={ITEM_ROW.icon} />
        <Text numberOfLines={1} style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>{idea.title}</Text>
        <KindTag label={count} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${idea.title} 묶음`}
        accessibilityState={{ expanded: !collapsed }}
        onPress={onToggleCollapse}
        style={styles.fold}
      >
        <PixelMark name="chevron" size={12} color={colors.sub} rotate={collapsed ? 0 : 180} />
      </Pressable>
      {collapsed ? null : <DotStem testID="dump-tree-stem" style={styles.stem} />}
      <View style={styles.check}>
        <PixelCheckbox
          checked={item.selected}
          label={`${idea.title} 고르기`}
          disabled={disabled}
          onChange={(selected) => onChange((current) => ({ ...current, selected }))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: ITEM_ROW.groupPadY,
    paddingLeft: ITEM_ROW.padX + LEAD,
    paddingRight: ITEM_ROW.padX,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ITEM_ROW.gap,
  },
  // 제목 줄(24)을 위아래로 넓혀 48dp로 누른다
  body: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TOUCH,
    marginVertical: (ITEM_ROW.titleLine - MIN_TOUCH) / 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ITEM_ROW.gap,
  },
  title: { flexShrink: 1, fontSize: 14.5, lineHeight: ITEM_ROW.titleLine },
  fold: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    marginHorizontal: (FOLD_SLOT - MIN_TOUCH) / 2,
    marginVertical: (ITEM_ROW.titleLine - MIN_TOUCH) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stem: { position: 'absolute', left: STEM_X, top: GROUP_STEM_TOP, bottom: 0 },
  check: {
    position: 'absolute',
    left: ITEM_ROW.padX + ITEM_ROW.checkCol / 2 - MIN_TOUCH / 2,
    top: checkCenterY('group') - MIN_TOUCH / 2,
  },
});
