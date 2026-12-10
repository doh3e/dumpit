import { ExpandIcon, HeadLine } from './DumpItemRow'
import { PixelCheckbox } from '../common/PixelCheckbox'
import PixelMark from '../common/PixelMark'
import { highlightColor } from '../../utils/dumpItems'

/**
 * 묶음 머리줄(시안 A3, 묶음 모양 (나) 확정): 체크 · 아이콘 · 제목 · "아이디어 · n개" · 접기.
 * 자식이 있고 펼치지 않은 아이디어·둘 다에만 쓴다. 종류 토글은 펼친 편집 칸에만 있다.
 * n은 실효 자식 수(buildTree)다.
 */
export default function DumpGroupHeader({
  node, collapsed, onToggleCollapse, sep, dark, onChange, onToggleExpand, onHover,
}) {
  const { item } = node
  const { idea } = item
  return (
    // 가리키기·초점은 원문 칠하기를 미리 보이기만 한다. 행의 조작은 안쪽 단추가 맡는다.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className={`dump-it dump-gh${sep ? ' dump-sep' : ''}`}
      style={{ '--c': highlightColor(idea.category, dark) }}
      onMouseEnter={() => onHover(item.key, 'mouse')}
      onMouseLeave={() => onHover(null, 'mouse')}
      onFocus={() => onHover(item.key, 'focus')}
      onBlur={() => onHover(null, 'focus')}
    >
      <HeadLine className="dump-ghr" onToggle={onToggleExpand}>
        <PixelCheckbox
          checked={item.selected}
          label={`${idea.title} 고르기`}
          onChange={(selected) => onChange((current) => ({ ...current, selected }))}
        />
        <ExpandIcon title={idea.title} category={idea.category} expanded={false} onToggle={onToggleExpand} />
        <span className="dump-ght font-galmuri">{idea.title}</span>
        <span className="dump-tag font-dungeon">{`아이디어 · ${node.children.length}개`}</span>
        <span className="dump-gsp" />
        <button
          type="button"
          aria-label={`${idea.title} 묶음`}
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="dump-gchev px-hit"
        >
          <PixelMark name="chevron" size={12} />
        </button>
      </HeadLine>
    </div>
  )
}
