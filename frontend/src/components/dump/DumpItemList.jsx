import { Fragment, useMemo, useState } from 'react'
import DumpGroupHeader from './DumpGroupHeader'
import DumpItemRow from './DumpItemRow'
import { announce } from '../../utils/announce'
import { MOVED_NOTICE } from '../../utils/dumpFlow'
import { buildTree, switchKind } from '../../utils/dumpItems'

const hasIdea = (item) => item.kind !== 'TASK' && item.idea != null

function containsKey(nodes, key) {
  return key != null && nodes.some((node) => node.item.key === key || containsKey(node.children, key))
}

// 사용자가 고른 머리글 사슬을 따라 올라가 key에 닿으면 그 항목의 자손이다(머리글로 고르면 순환이 된다).
function isDescendant(item, key, byKey) {
  const seen = new Set()
  for (let parent = item.idea?.parentKey; parent != null && !seen.has(parent); parent = byKey.get(parent)?.idea?.parentKey) {
    if (parent === key) return true
    seen.add(parent)
  }
  return false
}

function parentOptionsFor(item, items, byKey) {
  if (!hasIdea(item)) return []
  return items
    .filter((other) => other.key !== item.key && hasIdea(other) && !isDescendant(other, item.key, byKey))
    .map((other) => ({ key: other.key, title: other.idea.title }))
}

/**
 * 결과 항목 목록. buildTree 결과를 그린다 — 자식은 실효 부모 아래 .dump-kids.dump-tree에 들어가고,
 * 머리글을 해제하거나 아이디어를 빼면 연결선 없이 뿌리 자리로 간다(설계 §6, 묶음 (나)).
 * @param {{ items: object[], expandedKey: string|null, onExpand: (key: string|null) => void,
 *   onHover: (key: string|null, via: 'mouse'|'focus') => void,
 *   onChange: (key: string, update: (item: object) => object) => void,
 *   error?: { itemKey: string, field: string, message: string }|null, focusKey?: string|null,
 *   onFocused?: () => void, dark?: boolean, now?: Date }} props
 */
export default function DumpItemList({
  items, expandedKey, onExpand, onHover, onChange, error = null, focusKey = null, onFocused, dark = false,
  now = new Date(),
}) {
  const [collapsed, setCollapsed] = useState(() => new Set())
  // 종류를 바꾼 알림은 다음 편집 때 사라진다.
  const [moved, setMoved] = useState(null)
  const tree = useMemo(() => buildTree(items), [items])
  const byKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items])

  const change = (key, update) => {
    setMoved(null)
    onChange(key, update)
  }
  const switchTo = (item, kind) => {
    const { moved: what } = switchKind(item, kind)
    setMoved(what ? { key: item.key, what } : null)
    if (what) announce(MOVED_NOTICE[what])
    onChange(item.key, (current) => switchKind(current, kind).item)
  }
  const toggleExpand = (key) => onExpand(expandedKey === key ? null : key)
  const toggleCollapse = (key) => setCollapsed((current) => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })

  function renderNodes(nodes, nested) {
    return nodes.map((node, index) => {
      const { item } = node
      const sep = !nested && index > 0
      const hasKids = node.children.length > 0
      const asGroup = hasKids && item.key !== expandedKey
      // 펼친 자식(오류로 펼친 항목 등)이 접힌 묶음 안에 숨지 않게 한다.
      const hidden = asGroup && collapsed.has(item.key) && !containsKey(node.children, expandedKey)
      const row = asGroup ? (
        <DumpGroupHeader
          node={node}
          collapsed={hidden}
          onToggleCollapse={() => toggleCollapse(item.key)}
          sep={sep}
          dark={dark}
          onChange={(update) => change(item.key, update)}
          onToggleExpand={() => toggleExpand(item.key)}
          onHover={onHover}
        />
      ) : (
        <DumpItemRow
          item={item}
          expanded={item.key === expandedKey}
          sep={sep}
          dark={dark}
          now={now}
          moved={moved?.key === item.key ? moved.what : null}
          error={error?.itemKey === item.key ? error : null}
          parentOptions={item.key === expandedKey ? parentOptionsFor(item, items, byKey) : []}
          focusTitle={focusKey === item.key && item.key === expandedKey}
          onFocused={onFocused}
          onToggleExpand={() => toggleExpand(item.key)}
          onChange={(update) => change(item.key, update)}
          onKind={(kind) => switchTo(item, kind)}
          onHover={onHover}
        />
      )
      return (
        <Fragment key={item.key}>
          {row}
          {hasKids && !hidden && <div className="dump-kids dump-tree">{renderNodes(node.children, true)}</div>}
        </Fragment>
      )
    })
  }

  return <div className="dump-rows">{renderNodes(tree, false)}</div>
}
