import { describe, expect, it } from 'vitest'
import cases from '../../../backend/src/test/resources/dump-v2/dump-item-cases.json'
import { CAT_DUOTONE } from '../assets/pixel/icons.generated'
import {
  buildTree,
  citedSegments,
  clearPastDeadlines,
  counts,
  effectiveParentKey,
  firstSource,
  hasIdea,
  hasTask,
  highlightColor,
  insertRescued,
  isClientItem,
  isDimmed,
  leadPart,
  MAX_IDEA_CONTENT_LENGTH,
  MAX_TASK_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  minutesFromInput,
  parentOptions,
  rescueItem,
  sortByFirstSource,
  switchKind,
  toClientItems,
  toConfirmItems,
  todayDeadline,
  withDeadlineMode,
} from './dumpItems'

const { mock } = cases
const NOW = new Date(mock.now)

const fresh = () => toClientItems(mock.items, NOW)
const byKeyOf = (items) => new Map(items.map((item) => [item.key, item]))
const find = (items, key) => items.find((item) => item.key === key)
const update = (items, key, change) => items.map((item) => (item.key === key ? change(item) : item))
const switched = (items, key, kind) => update(items, key, (item) => switchKind(item, kind).item)
const deselected = (items, key) => update(items, key, (item) => ({ ...item, selected: false }))
const segment = (n) => mock.segments.find((s) => s.n === n)
const serverItem = (key) => find(mock.items, key)

function placement(nodes, parent = null, out = new Map()) {
  for (const node of nodes) {
    out.set(node.item.key, parent)
    placement(node.children, node.item.key, out)
  }
  return out
}

const depthFirst = (nodes) => nodes.flatMap((node) => [node.item, ...depthFirst(node.children)])

function caseItems(parentCase) {
  return parentCase.items.map(({ key, kind, parentKey, selected = true }) => ({
    key,
    kind,
    sourceSegments: [],
    selected,
    task: kind === 'IDEA' ? null : {
      title: key, description: null, deadline: null, deadlineMode: 'NONE',
      estimatedMinutes: null, priorityScore: null, category: 'OTHER',
    },
    idea: kind === 'TASK' ? null : { title: key, content: '', category: 'OTHER', parentKey },
  }))
}

function expectParentRules(items, expected) {
  const byKey = byKeyOf(items)
  for (const [key, parent] of Object.entries(expected.parentOf)) {
    expect(effectiveParentKey(byKey.get(key), byKey), `effectiveParentKey ${key}`).toBe(parent)
  }

  const body = toConfirmItems(items, NOW)
  const bodyParents = Object.fromEntries(body.filter((b) => b.idea).map((b) => [b.key, b.idea.parentKey]))
  expect(bodyParents).toEqual(expected.parentOf)

  const tree = buildTree(items)
  const placed = placement(tree)
  expect(placed.size).toBe(items.length)
  for (const [key, parent] of Object.entries(expected.parentOf)) {
    expect(placed.get(key), `buildTree ${key}`).toBe(parent)
  }
  const saveOrder = depthFirst(tree)
    .filter((item) => item.selected && item.kind !== 'TASK')
    .map((item) => item.key)
  expect(saveOrder).toEqual(expected.saveOrder)
}

function applyEdits(items, edits) {
  return edits.reduce((acc, { key, kind, selected }) => {
    if (kind !== undefined) return switched(acc, key, kind)
    return update(acc, key, (item) => ({ ...item, selected }))
  }, items)
}

function findNode(nodes, key) {
  for (const node of nodes) {
    if (node.item.key === key) return node
    const found = findNode(node.children, key)
    if (found) return found
  }
  return null
}

function expectScenario(items, expected) {
  const byKey = byKeyOf(items)
  const tree = buildTree(items)
  if (expected.parentOf) {
    const body = byKeyOf(toConfirmItems(items, NOW))
    for (const [key, parent] of Object.entries(expected.parentOf)) {
      expect(effectiveParentKey(byKey.get(key), byKey), `effectiveParentKey ${key}`).toBe(parent)
      if (body.has(key) && body.get(key).idea) expect(body.get(key).idea.parentKey, `본문 ${key}`).toBe(parent)
    }
  }
  if (expected.roots) expect(tree.map((node) => node.item.key)).toEqual(expected.roots)
  for (const [key, children] of Object.entries(expected.children ?? {})) {
    expect(findNode(tree, key).children.map((node) => node.item.key), `children ${key}`).toEqual(children)
  }
  for (const [key, options] of Object.entries(expected.parentOptions ?? {})) {
    expect(parentOptions(byKey.get(key), items))
      .toEqual(options.map((option) => ({ key: option, title: byKey.get(option).idea.title })))
  }
}

describe('toClientItems', () => {
  it('서버 항목을 모두 고른 상태로 옮긴다', () => {
    const items = fresh()
    expect(items.map((item) => item.key)).toEqual(mock.items.map((item) => item.key))
    expect(items.every((item) => item.selected)).toBe(true)
  })

  it('오늘 23:59:00 마감은 TODAY, 그 밖은 CUSTOM이다', () => {
    const items = fresh()
    expect(find(items, 'i9').task.deadlineMode).toBe('TODAY')
    expect(find(items, 'i9').task.deadline).toBe(serverItem('i9').task.deadline)
    expect(find(items, 'i8').task.deadlineMode).toBe('CUSTOM')
    expect(find(items, 'i1').task.deadlineMode).toBe('CUSTOM')
    expect(find(items, 'i1').task.deadline).toBe(serverItem('i1').task.deadline)
  })

  it('마감이 없으면 NONE이다', () => {
    const source = serverItem('i2')
    const [item] = toClientItems([{ ...source, task: { ...source.task, deadline: null } }], NOW)
    expect(item.task.deadlineMode).toBe('NONE')
  })

  it('아이디어 항목은 할 일이 없다', () => {
    const i3 = find(fresh(), 'i3')
    expect(i3.task).toBeNull()
    expect(i3.idea).toEqual(serverItem('i3').idea)
  })
})

describe('firstSource · sortByFirstSource', () => {
  it('첫 근거는 가장 작은 문장 번호이고, 근거가 없으면 Infinity다', () => {
    expect(firstSource(find(fresh(), 'i1'))).toBe(Math.min(...serverItem('i1').sourceSegments))
    expect(firstSource({ sourceSegments: [] })).toBe(Infinity)
  })

  it('첫 근거가 같으면 원래 순서를 지킨다', () => {
    const items = [
      { key: 'a', sourceSegments: [] },
      { key: 'b', sourceSegments: [3] },
      { key: 'c', sourceSegments: [] },
      { key: 'd', sourceSegments: [3, 1] },
    ]
    expect(sortByFirstSource(items).map((item) => item.key)).toEqual(['d', 'b', 'a', 'c'])
    expect(items.map((item) => item.key)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('switchKind', () => {
  it('switchKind_아이디어에서_할일', () => {
    const before = find(fresh(), 'i10')
    const { item, moved } = switchKind(before, 'TASK')
    expect(moved).toBe('toDescription')
    expect(item.kind).toBe('TASK')
    expect(item.idea).toBeNull()
    expect(item.task).toEqual({
      title: before.idea.title,
      description: serverItem('i10').idea.content,
      deadline: null,
      deadlineMode: 'NONE',
      estimatedMinutes: null,
      priorityScore: null,
      category: serverItem('i10').idea.category,
    })
    expect(before.kind).toBe('IDEA')
    expect(before.task).toBeNull()
  })

  it('내용_1200자는_설명_1000자로', () => {
    const base = find(fresh(), 'i10')
    const { item } = switchKind({ ...base, idea: { ...base.idea, content: '가'.repeat(1200) } }, 'TASK')
    expect(item.task.description).toBe('가'.repeat(1000))
  })

  it('1000자 경계의 이모지는 반쪽으로 자르지 않는다', () => {
    const base = find(fresh(), 'i10')
    const content = `${'가'.repeat(999)}😀끝`
    const { item } = switchKind({ ...base, idea: { ...base.idea, content } }, 'TASK')
    expect(item.task.description).toBe('가'.repeat(999))
  })

  it('빈 내용은 설명 null이 된다', () => {
    const { item } = switchKind(find(fresh(), 'i3'), 'TASK')
    expect(item.task.description).toBeNull()
  })

  it('할 일에서 아이디어로는 설명을 내용으로 옮기고 머리글은 없다', () => {
    const before = find(fresh(), 'i1')
    const { item, moved } = switchKind(before, 'IDEA')
    expect(moved).toBe('toContent')
    expect(item.task).toBeNull()
    expect(item.idea).toEqual({
      title: before.task.title,
      content: before.task.description,
      category: before.task.category,
      parentKey: null,
    })
  })

  it('설명이 null인 할 일은 빈 내용이 된다', () => {
    const base = find(fresh(), 'i1')
    const { item } = switchKind({ ...base, task: { ...base.task, description: null } }, 'IDEA')
    expect(item.idea.content).toBe('')
  })

  it('둘다에서_할일로는_할일만', () => {
    const before = find(fresh(), 'i7')
    const { item, moved } = switchKind(before, 'TASK')
    expect(moved).toBeNull()
    expect(item.kind).toBe('TASK')
    expect(item.task).toEqual(before.task)
    expect(item.idea).toBeNull()
  })

  it('둘 다에서 아이디어로는 아이디어만 남는다', () => {
    const before = find(fresh(), 'i7')
    const { item, moved } = switchKind(before, 'IDEA')
    expect(moved).toBeNull()
    expect(item.idea).toEqual(before.idea)
    expect(item.task).toBeNull()
  })

  it('할일에서_둘다로는_제목_복사', () => {
    const before = find(fresh(), 'i1')
    const { item, moved } = switchKind(before, 'BOTH')
    expect(moved).toBe('filled')
    expect(item.kind).toBe('BOTH')
    expect(item.task).toEqual(before.task)
    expect(item.idea).toEqual({
      title: before.task.title,
      content: before.task.description,
      category: before.task.category,
      parentKey: null,
    })
  })

  it('아이디어에서 둘 다로는 할 일 칸을 채우고 머리글을 지킨다', () => {
    const before = find(fresh(), 'i4')
    const { item, moved } = switchKind(before, 'BOTH')
    expect(moved).toBe('filled')
    expect(item.idea).toEqual(before.idea)
    expect(item.task).toMatchObject({
      title: before.idea.title,
      description: before.idea.content,
      deadline: null,
      deadlineMode: 'NONE',
      category: before.idea.category,
    })
  })

  it('같은 종류로는 바꾸지 않는다', () => {
    const before = find(fresh(), 'i7')
    expect(switchKind(before, 'BOTH')).toEqual({ item: before, moved: null })
  })
})

describe('부모 규칙 — 공유 경우(dump-item-cases.json)', () => {
  it.each(cases.parentCases.map((c) => [c.name, c]))('%s', (_name, parentCase) => {
    expectParentRules(caseItems(parentCase), parentCase.expected)
  })

  it('시안 항목', () => {
    expectParentRules(fresh(), mock.expected)
  })
})

describe('parentOptions — 공유 경우(dump-item-cases.json)', () => {
  it.each(cases.parentOptionCases.map((c) => [c.name, c]))('%s', (_name, optionCase) => {
    const items = caseItems(optionCase)
    const target = find(items, optionCase.target)
    expect(parentOptions(target, items).map((option) => option.key)).toEqual(optionCase.expected)
  })
})

describe('시안 편집 — 공유 경우(dump-item-cases.json scenarios)', () => {
  it.each(cases.scenarios.map((c) => [c.name, c]))('%s', (_name, scenario) => {
    expectScenario(applyEdits(fresh(), scenario.edits), scenario.expected)
  })
})

describe('minutesFromInput — 공유 경우(dump-item-cases.json minutesCases)', () => {
  it.each(cases.minutesCases.map((c) => [c.name, c]))('%s', (_name, minutesCase) => {
    expect(minutesFromInput(minutesCase.input)).toBe(minutesCase.expected)
  })
})

describe('toClientItems — 공유 경우(dump-item-cases.json clientItemCases)', () => {
  it.each(cases.clientItemCases.map((c) => [c.name, c]))('%s', (_name, itemCase) => {
    const [item] = toClientItems([itemCase.server], NOW)
    expect(item).toMatchObject(itemCase.expected)
    expect(isClientItem(JSON.parse(JSON.stringify(item)))).toBe(true)
  })
})

describe('leadPart', () => {
  it('할_일이_있으면_할_일_없으면_아이디어', () => {
    const items = fresh()
    expect(leadPart(find(items, 'i7'))).toBe(find(items, 'i7').task)
    expect(leadPart(find(items, 'i3'))).toBe(find(items, 'i3').idea)
  })
})

describe('withDeadlineMode', () => {
  const task = () => find(fresh(), 'i2').task

  it('오늘까지는_고른_날_23시59분', () => {
    expect(withDeadlineMode(task(), 'TODAY', NOW)).toEqual({ ...task(), deadlineMode: 'TODAY', deadline: todayDeadline(NOW) })
    expect(todayDeadline(NOW)).toBe('2026-12-10T23:59:00')
  })

  it('언젠가는_마감을_비우고_직접_입력은_그대로', () => {
    expect(withDeadlineMode(task(), 'NONE', NOW)).toMatchObject({ deadlineMode: 'NONE', deadline: null })
    const today = withDeadlineMode(task(), 'TODAY', NOW)
    expect(withDeadlineMode(today, 'CUSTOM', NOW)).toEqual({ ...today, deadlineMode: 'CUSTOM' })
  })

  it('오늘까지로_고른_뒤_다음_날_복원하면_지난_마감으로_비운다', () => {
    const items = update(fresh(), 'i2', (item) => ({ ...item, task: withDeadlineMode(item.task, 'TODAY', NOW) }))
    const nextDay = new Date(2026, 11, 11, 0, 0, 1)
    expect(clearPastDeadlines(items, nextDay).items.find((item) => item.key === 'i2').task)
      .toMatchObject({ deadlineMode: 'NONE', deadline: null })
  })
})

describe('종류·한도', () => {
  it('hasTask_hasIdea', () => {
    expect(['TASK', 'IDEA', 'BOTH'].map((kind) => [hasTask(kind), hasIdea(kind)]))
      .toEqual([[true, false], [false, true], [true, true]])
  })

  it('한도는_서버_확정_검증과_같다', () => {
    expect([MAX_TITLE_LENGTH, MAX_TASK_DESCRIPTION_LENGTH, MAX_IDEA_CONTENT_LENGTH]).toEqual([200, 1000, 5000])
  })
})

describe('rescueItem', () => {
  const noise = segment(2)

  it('잡담 문장으로 c1 아이디어 항목을 만든다', () => {
    expect(rescueItem(noise, mock.text, 1)).toEqual({
      key: 'c1',
      kind: 'IDEA',
      sourceSegments: [noise.n],
      selected: true,
      task: null,
      idea: {
        title: mock.text.slice(noise.start, noise.end).trim(),
        content: '',
        category: 'OTHER',
        parentKey: null,
      },
    })
    expect(rescueItem(segment(12), mock.text, 2).key).toBe('c2')
  })

  it('정렬하면 i1 다음에 온다', () => {
    const keys = sortByFirstSource([...fresh(), rescueItem(noise, mock.text, 1)]).map((item) => item.key)
    expect(keys.indexOf('c1')).toBe(keys.indexOf('i1') + 1)
  })

  it('insertRescued는_문장_순서_자리에_넣고_앞선_항목_순서는_그대로', () => {
    const items = insertRescued(fresh(), rescueItem(noise, mock.text, 1))
    expect(items.map((item) => item.key)).toEqual(['i1', 'c1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i10'])
    const twice = insertRescued(items, rescueItem(segment(12), mock.text, 2))
    expect(twice.map((item) => item.key).slice(-3)).toEqual(['i9', 'c2', 'i10'])
  })

  it('같은_문장을_근거로_둔_항목_뒤에_온다', () => {
    const sameSource = { ...rescueItem(noise, mock.text, 1), key: 'c1' }
    const again = { ...sameSource, key: 'c2' }
    const keys = insertRescued(insertRescued(fresh(), sameSource), again).map((item) => item.key)
    expect(keys.slice(0, 3)).toEqual(['i1', 'c1', 'c2'])
  })

  it('머리글 줄과 잡담이 아닌 문장은 구제하지 않는다', () => {
    expect(segment(9)).toMatchObject({ label: 'NOISE', heading: true })
    expect(rescueItem(segment(9), mock.text, 1)).toBeNull()
    expect(rescueItem(segment(1), mock.text, 1)).toBeNull()
  })

  it('제목은 앞뒤를 정리하고 200자까지다', () => {
    const text = `  ${'나'.repeat(250)}  `
    const item = rescueItem({ n: 1, start: 0, end: text.length, label: 'NOISE', heading: false }, text, 1)
    expect(item.idea.title).toBe('나'.repeat(200))
  })
})

describe('citedSegments · isDimmed', () => {
  it('항목 근거를 모두 모은다 — 시안은 잡담 아닌 문장이 모두 근거다', () => {
    const cited = citedSegments(fresh())
    const nonNoise = mock.segments.filter((s) => s.label !== 'NOISE').map((s) => s.n)
    expect([...cited].sort((a, b) => a - b)).toEqual(nonNoise)
  })

  it('머리글 잡담은 흐리지 않고, 근거 없는 잡담은 흐리고, 구제하면 흐리지 않는다', () => {
    const items = fresh()
    expect(isDimmed(segment(9), citedSegments(items))).toBe(false)
    expect(isDimmed(segment(12), citedSegments(items))).toBe(true)
    expect(isDimmed(segment(4), citedSegments(items))).toBe(false)

    const rescued = [...items, rescueItem(segment(12), mock.text, 1)]
    expect(isDimmed(segment(12), citedSegments(rescued))).toBe(false)
  })
})

describe('counts', () => {
  const expected = {
    tasks: mock.items.filter((item) => item.task).length,
    ideas: mock.items.filter((item) => item.idea).length,
    selected: mock.items.length,
  }

  it('시안은 둘 다를 양쪽에 센다', () => {
    expect(counts(fresh())).toEqual(expected)
  })

  it('i10을 할 일로 바꾸면 할 일 하나가 늘고 아이디어 하나가 준다', () => {
    expect(counts(switched(fresh(), 'i10', 'TASK')))
      .toEqual({ ...expected, tasks: expected.tasks + 1, ideas: expected.ideas - 1 })
  })

  it('고르지 않은 항목은 세지 않는다', () => {
    expect(counts(deselected(fresh(), 'i7')))
      .toEqual({ tasks: expected.tasks - 1, ideas: expected.ideas - 1, selected: expected.selected - 1 })
  })
})

describe('toConfirmItems', () => {
  const bodyOf = (items, now = NOW) => byKeyOf(toConfirmItems(items, now))

  it('고르지 않은 항목은 빠진다', () => {
    const body = toConfirmItems(deselected(fresh(), 'i2'), NOW)
    expect(body.map((item) => item.key)).toEqual(mock.items.map((item) => item.key).filter((key) => key !== 'i2'))
  })

  it('TODAY는 오늘 23:59:00, NONE은 null, CUSTOM은 고른 마감이다', () => {
    const items = update(fresh(), 'i2', (item) => ({ ...item, task: { ...item.task, deadlineMode: 'NONE' } }))
    const body = bodyOf(items)
    expect(todayDeadline(NOW)).toBe(`${mock.now.slice(0, 10)}T23:59:00`)
    expect(body.get('i9').task.deadline).toBe(todayDeadline(NOW))
    expect(body.get('i2').task.deadline).toBeNull()
    expect(body.get('i1').task.deadline).toBe(serverItem('i1').task.deadline)
  })

  it('설계 §4.2 모양으로 보낸다 — 편집용 deadlineMode는 싣지 않는다', () => {
    const body = bodyOf(fresh())
    for (const item of body.values()) {
      expect(Object.keys(item).sort()).toEqual(['idea', 'key', 'kind', 'task'])
    }
    expect(Object.keys(body.get('i7').task).sort())
      .toEqual(['category', 'deadline', 'description', 'estimatedMinutes', 'priorityScore', 'title'])
    expect(Object.keys(body.get('i7').idea).sort()).toEqual(['category', 'content', 'parentKey', 'title'])
    expect(body.get('i1').idea).toBeNull()
    expect(body.get('i3').task).toBeNull()
  })

  it('제목·설명·내용은 앞뒤를 정리하고, 빈 설명·내용은 null이다', () => {
    const items = update(fresh(), 'i7', (item) => ({
      ...item,
      task: { ...item.task, title: '  공지 쓰기  ', description: '   ' },
      idea: { ...item.idea, title: ' 모임 ', content: '' },
    }))
    const { task, idea } = bodyOf(items).get('i7')
    expect(task.title).toBe('공지 쓰기')
    expect(task.description).toBeNull()
    expect(idea.title).toBe('모임')
    expect(idea.content).toBeNull()
  })
})

describe('clearPastDeadlines', () => {
  it('지금 시각에는 지난 마감이 없다', () => {
    const items = fresh()
    const result = clearPastDeadlines(items, NOW)
    expect(result.cleared).toBe(0)
    expect(result.items).toEqual(items)
  })

  it('다음 날 10:00에는 그 시각까지의 마감을 비운다(같은 시각도 지난 것)', () => {
    const restoredAt = new Date(NOW)
    restoredAt.setDate(restoredAt.getDate() + 1)
    restoredAt.setHours(10, 0, 0, 0)
    const past = mock.items
      .filter((item) => item.task?.deadline && new Date(item.task.deadline) <= restoredAt)
      .map((item) => item.key)

    const { items, cleared } = clearPastDeadlines(fresh(), restoredAt)

    expect(cleared).toBe(past.length)
    for (const item of items.filter((i) => i.task)) {
      const wasPast = past.includes(item.key)
      expect(item.task.deadlineMode === 'NONE', item.key).toBe(wasPast)
      if (wasPast) expect(item.task.deadline).toBeNull()
    }
    expect(find(items, 'i8').task).toMatchObject({ deadlineMode: 'NONE', deadline: null })
    expect(new Date(serverItem('i1').task.deadline).getTime()).toBe(restoredAt.getTime())
    expect(find(items, 'i1').task.deadlineMode).toBe('NONE')
  })
})

describe('highlightColor', () => {
  it('라이트는 카테고리 선 색, 다크는 옅은 채움 색이다', () => {
    expect(highlightColor('WORK', false)).toBe(CAT_DUOTONE.work.line)
    expect(highlightColor('WORK', true)).toBe(CAT_DUOTONE.work.fill)
    expect(highlightColor('UNKNOWN', false)).toBe(CAT_DUOTONE.other.line)
  })
})

describe('isClientItem', () => {
  it('서버_항목에서_만든_항목과_구제_항목은_모양이_맞다', () => {
    expect(fresh().every(isClientItem)).toBe(true)
    expect(isClientItem(rescueItem(segment(2), mock.text, 1))).toBe(true)
    expect(isClientItem(switchKind(find(fresh(), 'i10'), 'BOTH').item)).toBe(true)
  })

  it('종류와_맞지_않거나_칸이_깨진_항목은_아니다', () => {
    const i1 = find(fresh(), 'i1')
    expect(isClientItem({ ...i1, kind: 'IDEA' })).toBe(false)
    expect(isClientItem({ ...i1, task: { ...i1.task, deadlineMode: 'SOON' } })).toBe(false)
    expect(isClientItem({ ...i1, task: { ...i1.task, estimatedMinutes: '30' } })).toBe(false)
    expect(isClientItem({ ...i1, sourceSegments: ['1'] })).toBe(false)
    expect(isClientItem({ ...i1, selected: 1 })).toBe(false)
    expect(isClientItem({ ...i1, key: '' })).toBe(false)
    expect(isClientItem(null)).toBe(false)
  })
})
