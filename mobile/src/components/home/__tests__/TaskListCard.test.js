const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Image, StyleSheet, Text } = require('react-native');

let mockTheme;

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS, CHROME_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { HOME } = require('../../../layout/homeMetrics');
const { CATEGORIES } = require('../../../tasks/constants');
const { rowDueText } = require('../../../tasks/taskTabs');
const { touchExtent } = require('../../../test/touch');
const { default: PixelDots } = require('../../common/PixelDots');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { default: PixelGlyph } = require('../../common/PixelGlyph');
const { TaskListCard } = require('../TaskListCard');
const { TaskRow } = require('../TaskRow');

global.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date(2026, 11, 9, 10, 0, 0);
const pad = (n) => String(n).padStart(2, '0');
const at = (h, m = 0, day = 9) => `2026-12-${pad(day)}T${pad(h)}:${pad(m)}:00`;

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

function task(overrides = {}) {
  return {
    taskId: 'task-1',
    parentTaskId: null,
    title: '아주 길어져도 잘리지 않아야 하는 발표 자료 최종 검토',
    description: null,
    status: 'TODO',
    category: 'WORK',
    aiPriorityScore: 0.7,
    userPriorityScore: null,
    effectivePriority: 0.7,
    deadline: null,
    estimatedMinutes: 30,
    startTime: null,
    endTime: null,
    isLocked: false,
    routineId: null,
    routineScheduledDate: null,
    syncSource: 'LOCAL',
    createdAt: '2026-12-01T09:00:00',
    completedAt: null,
    stickerCode: null,
    coinsGranted: 0,
    ...overrides,
  };
}

function sections(overrides = {}) {
  return { overdue: [], today: [], tomorrow: [], next7Days: [], later: [], someday: [], recentDone: [], ...overrides };
}

async function render(element) {
  let tree;
  await act(async () => { tree = create(element); });
  return tree;
}

function renderList(props = {}) {
  return render(
    <TaskListCard
      sections={sections()}
      onToggle={jest.fn()}
      onPressTask={jest.fn()}
      onOpenCalendar={jest.fn()}
      now={NOW}
      {...props}
    />,
  );
}

function renderRow(props = {}) {
  return render(<TaskRow task={task()} now={NOW} onToggle={jest.fn()} onPress={jest.fn()} {...props} />);
}

const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const styleOf = (node, pressed = false) =>
  StyleSheet.flatten(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style) || {};
const textOf = (node) => [].concat(node.props.children).join('');
const texts = (node) => node.findAll((n) => n.type === Text).map(textOf);
const textNode = (root, value) => root.find((n) => n.type === Text && textOf(n) === value);
const byTestID = (root, id) => root.find((n) => n.props.testID === id);
const byLabel = (tree, label) =>
  tree.root.find((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
const bodies = (root) =>
  root.findAll((n) => n.props.accessibilityHint === '상세 보기' && typeof n.props.onPress === 'function');
const checkboxes = (root) =>
  root.findAll((n) => n.props.accessibilityRole === 'checkbox' && typeof n.props.onPress === 'function');
const tabsOf = (tree) =>
  tree.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
const rowIds = (tree) =>
  tree.root
    .findAll((n) => typeof n.type === 'string' && /^task-row-/.test(n.props.testID ?? ''))
    .map((n) => n.props.testID.slice('task-row-'.length));
const heading = (tree) => tree.root.find((n) => n.props.accessibilityRole === 'header');

async function pressTab(tree, label) {
  const tab = tabsOf(tree).find((n) => texts(n).join('') === label);
  await act(async () => tab.props.onPress());
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  setTheme();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('할 일 목록', () => {
  it('머리줄은 해야 할 일 + 열린 행 개수, 달력 보기 48dp 버튼', async () => {
    const onOpenCalendar = jest.fn();
    const tree = await renderList({
      onOpenCalendar,
      sections: sections({
        overdue: [task({ taskId: 'o1', title: '지난 일', deadline: at(9, 0, 8) })],
        today: [
          task({ taskId: 't1', title: '오늘 일', deadline: at(18) }),
          task({ taskId: 't2', title: '끝낸 일', status: 'DONE', deadline: at(9), completedAt: at(9, 30) }),
        ],
      }),
    });
    const { colors, fonts } = mockTheme;

    const root = byTestID(tree.root, 'home-tasks');
    expect(flat(root)).toEqual(expect.objectContaining({ marginHorizontal: -16 }));
    expect(flat(root).backgroundColor).toBeUndefined();

    const head = byTestID(tree.root, 'home-tasks-head');
    expect(flat(head)).toEqual(expect.objectContaining({
      height: 48,
      marginTop: HOME.listHeadTop - 8,
      marginBottom: -8,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    }));
    expect(48 + flat(head).marginBottom - 8).toBe(HOME.listHeadHeight);
    // 머리줄 아래는 탭 띠 스크롤러와 겹친다 — 달력 버튼이 위에 오고 나머지 머리줄은 탭에 넘긴다
    expect(flat(head).zIndex).toBe(1);
    expect(head.props.pointerEvents).toBe('box-none');

    const title = heading(tree);
    expect(title.props.accessible).toBe(true);
    expect(title.props.accessibilityLabel).toBe('해야 할 일 2');
    expect(flat(textNode(title, '해야 할 일'))).toEqual(expect.objectContaining({
      fontFamily: fonts.displayBold, fontSize: 16, lineHeight: 21, color: colors.fg,
    }));
    expect(flat(textNode(title, '2'))).toEqual(expect.objectContaining({
      fontFamily: fonts.chrome, fontSize: 16, lineHeight: 21, color: colors.sub, marginLeft: 8,
    }));

    const calendar = byLabel(tree, '달력 보기');
    expect(calendar.props.accessibilityRole).toBe('button');
    expect(touchExtent({ props: { style: styleOf(calendar) } })).toEqual({ width: 48, height: 48 });
    expect(styleOf(calendar).marginRight).toBe(-8);
    expect(styleOf(calendar, true).backgroundColor).toBe(colors.chip);
    expect(calendar.props.hitSlop).toBeUndefined();
    expect(calendar.findByType(PixelGlyph).props).toEqual(expect.objectContaining({ name: 'calendar', size: 24 }));
    for (let p = calendar.parent; p; p = p.parent) expect(flat(p).overflow ?? 'visible').not.toBe('hidden');

    await act(async () => calendar.props.onPress());
    expect(onOpenCalendar).toHaveBeenCalledTimes(1);
    expect(texts(tree.root)).not.toContain('태스크 전체 보기 →');
    act(() => tree.unmount());
  });

  it('탭 다섯 개, 선택 탭 selected, 탭을 바꾸면 행이 바뀐다', async () => {
    const tree = await renderList({
      sections: sections({
        today: [task({ taskId: 't1', title: '오늘 일', deadline: at(18) })],
        tomorrow: [task({ taskId: 'm1', title: '내일 일', deadline: at(12, 0, 10) })],
        next7Days: [task({ taskId: 'w1', title: '주중 일', deadline: at(12, 0, 13) })],
        later: [task({ taskId: 'l1', title: '나중 일', deadline: at(12, 0, 30) })],
        someday: [task({ taskId: 's1', title: '언젠가 일' })],
      }),
    });

    const wrap = byTestID(tree.root, 'home-tabs');
    expect(flat(wrap)).toEqual(expect.objectContaining({
      marginTop: HOME.tabTop - 8, marginBottom: HOME.tabBottom - 8, marginHorizontal: 16,
    }));
    const list = wrap.find((n) => n.props.accessibilityRole === 'tablist');
    expect(list.props.accessibilityLabel).toBe('할 일 날짜 필터');

    const tabs = tabsOf(tree);
    expect(tabs.map((n) => texts(n).join(''))).toEqual(['오늘', '내일', '일주일', '언젠가', '전부']);
    expect(tabs.map((n) => n.props.accessibilityState.selected)).toEqual([true, false, false, false, false]);
    expect(rowIds(tree)).toEqual(['t1']);

    await pressTab(tree, '내일');
    expect(tabsOf(tree).map((n) => n.props.accessibilityState.selected)).toEqual([false, true, false, false, false]);
    expect(rowIds(tree)).toEqual(['m1']);
    await pressTab(tree, '일주일');
    expect(rowIds(tree)).toEqual(['t1', 'm1', 'w1']);
    await pressTab(tree, '언젠가');
    expect(rowIds(tree)).toEqual(['s1']);
    await pressTab(tree, '전부');
    expect(rowIds(tree)).toEqual(['t1', 'm1', 'w1', 'l1', 's1']);
    expect(heading(tree).props.accessibilityLabel).toBe('해야 할 일 5');
    act(() => tree.unmount());
  });

  it('기한 초과 행은 모든 탭 맨 위에 마감 지남', async () => {
    const tree = await renderList({
      sections: sections({
        overdue: [task({ taskId: 'o1', title: '지난 일', deadline: at(9, 0, 8) })],
        today: [task({ taskId: 't1', title: '오늘 일', deadline: at(18) })],
        tomorrow: [task({ taskId: 'm1', title: '내일 일', deadline: at(12, 0, 10) })],
        someday: [task({ taskId: 's1', title: '언젠가 일' })],
      }),
    });
    const { colors } = mockTheme;

    for (const label of ['오늘', '내일', '일주일', '언젠가', '전부']) {
      await pressTab(tree, label);
      expect(rowIds(tree)[0]).toBe('o1');
      const [first, ...rest] = bodies(tree.root);
      expect(flat(textNode(first, '마감 지남')).color).toBe(colors.dangerText);
      expect(flat(textNode(first, '12/8(화) 09:00')).color).toBe(colors.dangerText);
      expect(first.props.accessibilityLabel).toContain('마감 지남');
      for (const body of rest) {
        expect(texts(body)).not.toContain('마감 지남');
        expect(body.props.accessibilityLabel).not.toContain('마감 지남');
      }
    }
    act(() => tree.unmount());
  });

  it('행: 체크 44×48, 카테고리 두 색 아이콘, 제목 한 줄, 보조 줄 낱말, 코인, 마감 HH:MM', async () => {
    const { colors, fonts } = mockTheme;
    const current = task({
      taskId: 'r1', title: '책 20쪽 읽기', category: 'STUDY', estimatedMinutes: 25, deadline: at(18), effectivePriority: 0.7,
    });
    const tree = await renderRow({ task: current });

    const row = byTestID(tree.root, 'task-row-r1');
    const rowStyle = flat(row);
    expect(rowStyle).toEqual(expect.objectContaining({
      flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: HOME.rowPadV, paddingLeft: 16,
    }));
    // 행 자신은 터치를 받지 않는다 — 위아래 여백이 이웃(탭 띠·끝낸 일 버튼)의 누름 영역을 덮지 않게
    expect(row.props.pointerEvents).toBe('box-none');

    const [check] = checkboxes(tree.root);
    expect(check.props.accessibilityLabel).toBe('책 20쪽 읽기 완료');
    expect(check.props.accessibilityState).toEqual(expect.objectContaining({ checked: false }));
    expect(check.props.hitSlop).toBeUndefined();
    const ext = touchExtent(check);
    expect(ext.width).toBeGreaterThanOrEqual(44);
    expect(ext.height).toBeGreaterThanOrEqual(48);
    for (let p = check.parent; p; p = p.parent) expect(flat(p).overflow ?? 'visible').not.toBe('hidden');
    // 48dp 체크는 음수 여백으로 18dp 칸·44dp 줄 높이 안에 놓인다(행 높이를 늘리지 않는다)
    const slot = byTestID(row, 'task-check-slot');
    expect(ext.width + flat(slot).marginLeft + flat(slot).marginRight).toBe(18);
    expect(ext.height + 2 * flat(slot).marginVertical).toBe(HOME.rowTitleLine + HOME.rowMetaLine);
    expect(check.findByType(PixelFrame).props.style).toEqual(expect.objectContaining({ width: 16, height: 16 }));
    // 16dp 상자 왼쪽은 행 왼쪽 16 + 2(바깥 테두리 2가 16 선에 온다)
    expect(rowStyle.paddingLeft + flat(slot).marginLeft + (ext.width - 16) / 2).toBe(18);

    const icon = byTestID(row, 'task-cat');
    expect(icon.props.pointerEvents).toBe('none');
    expect(icon.findByType(PixelGlyph).props).toEqual(expect.objectContaining({ name: 'study', cat: 'study', size: 24 }));

    const [body] = bodies(tree.root);
    const bodyStyle = styleOf(body);
    expect(touchExtent({ props: { style: bodyStyle } }).height).toBeGreaterThanOrEqual(48);
    expect(bodyStyle.marginVertical * 2 + bodyStyle.minHeight).toBe(HOME.rowTitleLine + HOME.rowMetaLine);
    // 체크 누름 영역 오른쪽 끝이 본문 누름 영역 왼쪽 끝을 넘지 않는다
    const checkRight = rowStyle.paddingLeft + flat(slot).marginLeft + ext.width;
    const bodyLeft = rowStyle.paddingLeft + 18 + rowStyle.gap + 24 + rowStyle.gap + (bodyStyle.marginLeft ?? 0);
    expect(checkRight).toBeLessThanOrEqual(bodyLeft);

    const title = textNode(body, '책 20쪽 읽기');
    expect(title.props.numberOfLines).toBe(1);
    expect(flat(title)).toEqual(expect.objectContaining({
      fontFamily: fonts.display, fontSize: 15, lineHeight: HOME.rowTitleLine, color: colors.fg,
    }));
    expect(flat(title).textDecorationLine).toBeUndefined();

    const meta = byTestID(body, 'task-meta');
    expect(flat(meta)).toEqual(expect.objectContaining({ height: HOME.rowMetaLine, flexDirection: 'row', alignItems: 'center' }));
    expect(texts(meta)).toEqual(['학업', '·', '25분 소요', '+38']);
    for (const word of ['학업', '·', '25분 소요']) {
      expect(flat(textNode(meta, word))).toEqual(expect.objectContaining({
        fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.sub,
      }));
    }
    const coin = byTestID(meta, 'task-coin');
    const coinGlyph = coin.findByType(PixelGlyph);
    expect(coinGlyph.props).toEqual(expect.objectContaining({ name: 'coin', size: 24 }));
    expect(flat(coinGlyph.parent)).toEqual(expect.objectContaining({ marginVertical: -8 }));
    // 코인 그림과 +n 사이 2(시안)
    expect(flat(coin)).toEqual(expect.objectContaining({ flexDirection: 'row', gap: 2 }));
    expect(flat(textNode(coin, '+38'))).toEqual(expect.objectContaining({
      fontFamily: fonts.chrome, fontSize: 14, lineHeight: 21, color: colors.sub,
    }));

    expect(flat(textNode(body, '18:00'))).toEqual(expect.objectContaining({
      fontFamily: fonts.chrome, fontSize: 14, lineHeight: 21, color: colors.fg,
    }));
    expect(body.props.accessibilityLabel).toBe('책 20쪽 읽기, 마감 18:00, 25분 소요, 완료하면 코인 38개, 학업');

    // 옛 UI(뱃지·우선순위·PNG 아이콘·글자 체크)는 없다
    const all = texts(tree.root);
    for (const gone of ['✓', '↳ 서브', 'P 70', '진행 중', '마감 지남']) expect(all).not.toContain(gone);
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('마감 지난 행은 진행 중 상태여도 진행 중을 meta와 접근성 라벨에서 뺀다', async () => {
    const current = task({ taskId: 'r7', title: '밀린 일', category: 'WORK', status: 'IN_PROGRESS', deadline: at(9, 0, 8) });
    const overdueTree = await renderRow({ task: current, overdue: true });
    const [overdueBody] = bodies(overdueTree.root);
    expect(texts(byTestID(overdueBody, 'task-meta'))).toContain('마감 지남');
    expect(texts(byTestID(overdueBody, 'task-meta'))).not.toContain('진행 중');
    expect(overdueBody.props.accessibilityLabel).not.toContain('진행 중');
    expect(overdueBody.props.accessibilityLabel).toContain('마감 지남');
    act(() => overdueTree.unmount());

    const liveTree = await renderRow({ task: current, overdue: false });
    const [liveBody] = bodies(liveTree.root);
    expect(texts(byTestID(liveBody, 'task-meta'))).toContain('진행 중');
    expect(liveBody.props.accessibilityLabel).toContain('진행 중');
    act(() => liveTree.unmount());
  });

  it('360dp 전날 마감 행 — 마감 지남·루틴·코인 +n은 줄지 않고 카테고리·분 글자만 준다', async () => {
    const shrinkOf = (node) => flat(node).flexShrink ?? 0;
    const current = task({
      taskId: 'r8', title: '어제 끝냈어야 할 보고서', category: 'WORK', routineId: 'rt1', status: 'IN_PROGRESS',
      deadline: at(9, 0, 8), estimatedMinutes: 30,
    });
    const tree = await renderRow({ task: current, overdue: true });
    const [body] = bodies(tree.root);
    const meta = byTestID(body, 'task-meta');
    expect(texts(meta)).toEqual(['업무', '·', '루틴', '·', '30분 소요', '·', '마감 지남', '+5']);
    for (const word of ['업무', '30분 소요']) {
      expect([word, shrinkOf(textNode(meta, word)), textNode(meta, word).props.numberOfLines]).toEqual([word, 1, 1]);
    }
    for (const word of ['루틴', '마감 지남', '·']) {
      for (const node of meta.findAll((n) => n.type === Text && textOf(n) === word)) {
        expect([word, shrinkOf(node)]).toEqual([word, 0]);
      }
    }
    const coin = byTestID(meta, 'task-coin');
    expect(shrinkOf(coin)).toBe(0);
    expect(shrinkOf(textNode(coin, '+5'))).toBe(0);
    const due = rowDueText(current, NOW);
    expect(due).toMatch(/^12\/8\(.\) 09:00$/);
    expect(shrinkOf(textNode(body, due))).toBe(0);
    act(() => tree.unmount());

    // 흔한 기한 초과 행(카테고리·분·마감 지남·코인)은 360dp에서 줄지 않는 몫이 보조 줄 폭 안에 든다
    const plain = task({ taskId: 'r9', category: 'WORK', deadline: at(9, 0, 8), estimatedMinutes: 30 });
    const plainTree = await renderRow({ task: plain, overdue: true });
    const row = flat(byTestID(plainTree.root, 'task-row-r9'));
    const [plainBody] = bodies(plainTree.root);
    const bodyStyle = styleOf(plainBody);
    const plainMeta = byTestID(plainBody, 'task-meta');
    expect(texts(plainMeta)).toEqual(['업무', '·', '30분 소요', '·', '마감 지남', '+5']);
    // 둥근모는 ASCII 반각·그 밖 전각(chromeTextWidth와 같은 규칙). Pretendard는 한글 1em·그 밖 0.6em으로 넉넉히 잡는다
    const chromeW = (s, size) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) < 0x80 ? 0.5 : 1) * size, 0);
    const bodyW = (s) => [...s].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 1 : 0.6) * 12, 0);
    const mainW = 360 - (row.paddingLeft + 18 + row.gap + 24 + row.gap)
      - bodyStyle.paddingRight - bodyStyle.gap - chromeW(rowDueText(plain, NOW), 14);
    const coinStyle = flat(byTestID(plainMeta, 'task-coin'));
    const children = 6;
    const fixed = (children - 1) * flat(plainMeta).gap + 2 * bodyW('·') + bodyW('마감 지남')
      + coinStyle.marginLeft + 24 + coinStyle.gap + chromeW('+5', 14);
    expect(fixed).toBeLessThanOrEqual(mainW);
    act(() => plainTree.unmount());
  });

  it('서브 태스크는 들여쓰기와 읽기 이름만, 마감 지남·스티커', async () => {
    const { colors } = mockTheme;
    const current = task({
      taskId: 'r2', parentTaskId: 'p1', title: '하위 일', category: 'HEALTH', status: 'IN_PROGRESS',
      deadline: at(9, 0, 8), estimatedMinutes: 0, stickerCode: 'sticker.star',
    });
    const tree = await renderRow({ task: current, overdue: true, child: true });

    expect(flat(byTestID(tree.root, 'task-row-r2')).paddingLeft).toBe(16 + 24);
    const [body] = bodies(tree.root);
    const meta = byTestID(body, 'task-meta');
    // 서브 태스크는 코인이 없다(calcCompletionCoins 0)
    expect(texts(meta)).toEqual(['건강', '·', '마감 지남']);
    expect(flat(textNode(meta, '마감 지남')).color).toBe(colors.dangerText);
    const due = rowDueText(current, NOW);
    expect(flat(textNode(body, due)).color).toBe(colors.dangerText);
    expect(body.props.accessibilityLabel).toBe(`서브 태스크, 하위 일, 마감 지남, 마감 ${due}, 건강`);
    expect(texts(tree.root).some((t) => t.includes('↳'))).toBe(false);

    const sticker = body.findByType(Image);
    expect(flat(sticker)).toEqual(expect.objectContaining({ width: 16, height: 16 }));
    act(() => tree.unmount());
  });

  it('행 사이에만 점선', async () => {
    const tree = await renderList({
      sections: sections({
        today: [
          task({ taskId: 'a', title: '가', deadline: at(12) }),
          task({ taskId: 'b', title: '나', deadline: at(13) }),
          task({ taskId: 'c', title: '다', deadline: at(14) }),
        ],
      }),
    });
    const seq = byTestID(tree.root, 'home-tasks')
      .findAll((n) => n.type === PixelDots || (typeof n.type === 'string' && /^task-row-/.test(n.props.testID ?? '')))
      .map((n) => (n.type === PixelDots ? 'dots' : 'row'));
    expect(seq).toEqual(['row', 'dots', 'row', 'dots', 'row']);
    for (const dots of tree.root.findAllByType(PixelDots)) {
      expect(dots.props.color).toBeUndefined();
      expect(flat(dots)).toEqual(expect.objectContaining({ marginHorizontal: 16 }));
    }
    act(() => tree.unmount());

    const single = await renderList({ sections: sections({ today: [task({ taskId: 'a', deadline: at(12) })] }) });
    expect(single.root.findAllByType(PixelDots)).toHaveLength(0);
    act(() => single.unmount());
  });

  it('빈 탭 문구, 오늘 끝낸 일 n개 보기 expanded 토글, 끝낸 행 받은 코인', async () => {
    const { colors, fonts } = mockTheme;
    const doneTask = task({
      taskId: 'd1', title: '끝낸 일', status: 'DONE', category: 'CHORE', deadline: at(9), completedAt: at(9, 30), coinsGranted: 12,
    });
    const oldDone = task({ taskId: 'd0', title: '어제 끝낸 일', status: 'DONE', completedAt: at(20, 0, 8), coinsGranted: 30 });
    const onToggle = jest.fn();
    const tree = await renderList({ onToggle, sections: sections({ recentDone: [doneTask, oldDone] }) });

    const empty = textNode(tree.root, '이 칸엔 할 일이 없어요.');
    expect(flat(empty)).toEqual(expect.objectContaining({ fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.sub }));
    expect(flat(empty.parent)).toEqual(expect.objectContaining({ paddingVertical: 16, paddingHorizontal: 16 }));
    expect(heading(tree).props.accessibilityLabel).toBe('해야 할 일 0');

    const more = byLabel(tree, '오늘 끝낸 일 1개 보기');
    expect(more.props.accessibilityRole).toBe('button');
    expect(more.props.accessibilityState).toEqual({ disabled: false, expanded: false });
    expect(touchExtent({ props: { style: styleOf(more) } }).height).toBeGreaterThanOrEqual(48);
    // 글자 링크(TextLink): 글자 x는 행 안쪽 18과 같다(상자 안쪽 8 + 바깥 10)
    expect(styleOf(more).marginLeft + styleOf(more).paddingHorizontal).toBe(16);
    expect(flat(textNode(more, '오늘 끝낸 일 1개 보기'))).toEqual(expect.objectContaining({
      fontFamily: fonts.display, fontSize: 14, lineHeight: 20, color: colors.fg,
    }));
    expect(rowIds(tree)).toEqual([]);

    await act(async () => more.props.onPress());
    expect(byLabel(tree, '오늘 끝낸 일 1개 보기').props.accessibilityState).toEqual({ disabled: false, expanded: true });
    expect(rowIds(tree)).toEqual(['d1']);
    const [check] = checkboxes(tree.root);
    expect(check.props.accessibilityLabel).toBe('끝낸 일 완료 해제');
    expect(check.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }));
    const [body] = bodies(tree.root);
    const title = textNode(body, '끝낸 일');
    expect(flat(title)).toEqual(expect.objectContaining({ color: colors.sub, textDecorationLine: 'line-through' }));
    expect(flat(textNode(body, '09:30 완료')).color).toBe(colors.sub);
    expect(texts(byTestID(body, 'task-coin'))).toEqual(['+12']);
    expect(body.props.accessibilityLabel).toBe('끝낸 일, 09:30 완료, 30분 소요, 받은 코인 12개, 집안일');

    await act(async () => check.props.onPress({ nativeEvent: { pageX: 5, pageY: 6 } }));
    expect(onToggle).toHaveBeenCalledWith(doneTask, 'TODO', { x: 5, y: 6 });

    await act(async () => byLabel(tree, '오늘 끝낸 일 1개 보기').props.onPress());
    expect(byLabel(tree, '오늘 끝낸 일 1개 보기').props.accessibilityState).toEqual({ disabled: false, expanded: false });
    expect(rowIds(tree)).toEqual([]);
    act(() => tree.unmount());

    const none = await renderList({ sections: sections({ recentDone: [oldDone] }) });
    expect(none.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('오늘 끝낸 일'))).toHaveLength(0);
    act(() => none.unmount());
  });

  it('빈 문구는 터치를 받지 않는다(탭 띠 아래 6dp와 겹친다)', async () => {
    const tree = await renderList();
    const empty = textNode(tree.root, '이 칸엔 할 일이 없어요.');
    expect(empty.parent.props.pointerEvents).toBe('none');
    act(() => tree.unmount());
  });

  it('체크를 누르면 (task, DONE, {x,y}), 본문을 누르면 onPress', async () => {
    const today = task({ taskId: 't1', title: '오늘 일', deadline: at(18) });
    const onToggle = jest.fn();
    const onPressTask = jest.fn();
    const tree = await renderList({ onToggle, onPressTask, sections: sections({ today: [today] }) });

    const [check] = checkboxes(tree.root);
    await act(async () => check.props.onPress({ nativeEvent: { pageX: 12, pageY: 34 } }));
    expect(onToggle).toHaveBeenLastCalledWith(today, 'DONE', { x: 12, y: 34 });
    await act(async () => check.props.onPress({ nativeEvent: {} }));
    expect(onToggle).toHaveBeenLastCalledWith(today, 'DONE', undefined);

    const [body] = bodies(tree.root);
    await act(async () => body.props.onPress());
    expect(onPressTask).toHaveBeenCalledWith(today);
    act(() => tree.unmount());
  });

  it('미완료 체크 테두리는 pxLine이고 목록은 bg 위에 바로 놓인다(3:1은 compose 테스트)', async () => {
    for (const scheme of ['light', 'dark']) {
      for (const skin of [null, ...Object.keys(BG_SKINS)]) {
        for (const highContrast of [false, true]) {
          setTheme(scheme, skin ? { BACKGROUND: `bg.${skin}` } : null, highContrast);
          const tree = await renderList({
            sections: sections({
              today: [task({ taskId: 't1', deadline: at(18) })],
              recentDone: [task({ taskId: 'd1', status: 'DONE', completedAt: at(9) })],
            }),
          });
          await act(async () => byLabel(tree, '오늘 끝낸 일 1개 보기').props.onPress());
          const [open, done] = checkboxes(tree.root);
          expect(open.findByType(PixelFrame).props.color).toBe(mockTheme.colors.pxLine);
          expect(done.findByType(PixelFrame).props.color).toBe(mockTheme.colors.accentFill);
          for (let p = open.parent; p; p = p.parent) expect(flat(p).backgroundColor).toBeUndefined();
          act(() => tree.unmount());
        }
      }
    }
  });

  it('다크·고대비·스킨에서 보조 줄 sub와 본문 눌림 chip 대비 4.5:1', async () => {
    const equipmentCases = [
      null,
      ...Object.keys(BG_SKINS).map((skin) => ({ BACKGROUND: `bg.${skin}` })),
      ...Object.keys(CHROME_SKINS).map((skin) => ({ CHROME: `chrome.${skin}` })),
      { BACKGROUND: 'bg.galaxy', CHROME: 'chrome.candy' },
      { BACKGROUND: 'bg.candy', CHROME: 'chrome.galaxy' },
    ];
    const open = task({
      taskId: 'o', category: 'HEALTH', routineId: 'r1', status: 'IN_PROGRESS', estimatedMinutes: 25, deadline: at(9, 0, 8),
    });
    const done = task({ taskId: 'd', status: 'DONE', completedAt: at(9, 30), coinsGranted: 12 });

    for (const scheme of ['light', 'dark']) {
      for (const equipments of equipmentCases) {
        for (const highContrast of [false, true]) {
          setTheme(scheme, equipments, highContrast);
          const { colors } = mockTheme;
          for (const [current, overdue] of [[open, true], [open, false], [done, false]]) {
            const tree = await renderRow({ task: current, overdue });
            const body = () => bodies(tree.root)[0];
            const colorsIn = () => body().findAll((n) => n.type === Text).map((n) => [textOf(n), flat(n).color]);

            expect(styleOf(body()).backgroundColor).toBe('transparent');
            for (const [word, color] of colorsIn()) {
              expect([word, contrastRatio(color, colors.bg) >= 4.5]).toEqual([word, true]);
            }

            await act(async () => body().props.onPressIn());
            const pressed = styleOf(body());
            expect(pressed.backgroundColor).toBe(colors.chip);
            expect(pressed.opacity ?? 1).toBe(1);
            for (const [word, color] of colorsIn()) {
              expect([word, contrastRatio(color, colors.chip) >= 4.5]).toEqual([word, true]);
            }
            await act(async () => body().props.onPressOut());
            expect(styleOf(body()).backgroundColor).toBe('transparent');
            act(() => tree.unmount());
          }
        }
      }
    }
  });

  it('눌림 중 보조 글자는 subOnChip, 쉴 때는 sub', async () => {
    const { colors } = mockTheme;
    const tree = await renderRow({ task: task({ taskId: 'x', category: 'WORK', estimatedMinutes: 25 }) });
    const body = () => bodies(tree.root)[0];
    expect(flat(textNode(body(), '업무')).color).toBe(colors.sub);
    expect(flat(textNode(body(), '+38')).color).toBe(colors.sub);
    await act(async () => body().props.onPressIn());
    expect(flat(textNode(body(), '업무')).color).toBe(colors.subOnChip);
    expect(flat(textNode(body(), '+38')).color).toBe(colors.subOnChip);
    act(() => tree.unmount());
  });

  it('둥근 모서리가 없다', async () => {
    const tree = await renderList({
      sections: sections({
        overdue: [task({ taskId: 'o1', deadline: at(9, 0, 8) })],
        today: [task({ taskId: 't1', deadline: at(18), stickerCode: 'sticker.heart' })],
        recentDone: [task({ taskId: 'd1', status: 'DONE', completedAt: at(9) })],
      }),
    });
    await act(async () => byLabel(tree, '오늘 끝낸 일 1개 보기').props.onPress());
    const radiusKeys = ['borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'];
    for (const node of tree.root.findAll((n) => typeof n.type === 'string')) {
      const style = flat(node);
      for (const key of radiusKeys) expect(style[key] ?? 0).toBe(0);
      expect(style.elevation ?? 0).toBe(0);
      expect(style.shadowOpacity ?? 0).toBe(0);
    }
    act(() => tree.unmount());
  });

  it('CATEGORIES마다 도트 아이콘 키가 있다', () => {
    expect(Object.fromEntries(CATEGORIES.map((c) => [c.value, c.catKey]))).toEqual({
      WORK: 'work', STUDY: 'study', APPOINTMENT: 'appointment', CHORE: 'chore',
      ROUTINE: 'routine', HEALTH: 'health', HOBBY: 'hobby', OTHER: 'other',
    });
  });
});

describe('루틴 태스크 표시', () => {
  it('루틴 태스크는 루틴 뱃지와 실제 카테고리를 보이고 접근성 라벨에 루틴이 들어간다', async () => {
    const tree = await render(<TaskRow task={task({ routineId: 'r1', category: 'HEALTH' })} onToggle={() => {}} onPress={() => {}} />);
    const detail = tree.root.find(
      (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityHint === '상세 보기',
    );
    const texts = detail.findAll((node) => node.type === Text).map((n) => [].concat(n.props.children).join(''));
    expect(texts).toContain('루틴');
    expect(texts.some((t) => t.includes('건강'))).toBe(true);
    expect(detail.props.accessibilityLabel).toContain('루틴');
    await act(async () => tree.unmount());
  });

  it('레거시 ROUTINE 카테고리 루틴 태스크는 루틴을 카테고리로만 한 번 보인다', async () => {
    const tree = await render(<TaskRow task={task({ routineId: 'r1', category: 'ROUTINE' })} onToggle={() => {}} onPress={() => {}} />);
    const detail = tree.root.find(
      (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityHint === '상세 보기',
    );
    const texts = detail.findAll((node) => node.type === Text).map((n) => [].concat(n.props.children).join(''));
    expect(texts.filter((t) => t.includes('루틴'))).toHaveLength(1);
    expect(detail.props.accessibilityLabel.match(/루틴/g)).toHaveLength(1);
    await act(async () => tree.unmount());
  });

  it('루틴이 아닌 태스크에는 루틴 뱃지가 없다', async () => {
    const tree = await render(<TaskRow task={task({ routineId: null })} onToggle={() => {}} onPress={() => {}} />);
    const detail = tree.root.find(
      (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityHint === '상세 보기',
    );
    const texts = detail.findAll((node) => node.type === Text).map((n) => [].concat(n.props.children).join(''));
    expect(texts).not.toContain('루틴');
    expect(detail.props.accessibilityLabel).not.toContain('루틴');
    await act(async () => tree.unmount());
  });
});
