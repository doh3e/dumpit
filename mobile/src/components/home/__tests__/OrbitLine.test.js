const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { BackHandler, Image, PixelRatio, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockWindow = { width: 360, height: 780, scale: 3, fontScale: 1 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { HOME } = require('../../../layout/homeMetrics');
const { PLANET_SPRITES } = require('../../../shop/spriteRegistry');
const { touchExtent } = require('../../../test/touch');
const { MIN_TOUCH } = require('../../common/hit');
const { default: PixelDots } = require('../../common/PixelDots');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { crispDp } = require('../../common/PixelGlyph');
const { OrbitLine } = require('../OrbitLine');

global.IS_REACT_ACT_ENVIRONMENT = true;

const WIDTH = 324;

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null), fonts: resolveFonts(false), scheme };
}

beforeEach(() => {
  setTheme();
  mockWindow = { width: 360, height: 780, scale: 3, fontScale: 1 };
  jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const at = (h, m = 0) => new Date(2026, 11, 9, h, m);
const item = (id, h, m = 0, extra = {}) => ({ id, title: `할 일 ${id}`, at: at(h, m), minutes: null, done: false, ...extra });

const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
const hostOrNull = (tree, id) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id)[0] ?? null;
const textOf = (tree, value) => tree.root.find((n) => n.type === Text && n.props.children === value);
const hasText = (tree, value) => tree.root.findAll((n) => n.type === Text && n.props.children === value).length > 0;
// Pressable은 memo라 타입으로 못 찾는다. 같은 props를 가진 조상-자손 중 가장 바깥(Pressable)만 고른다.
const outermost = (tree, hit) => tree.root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
const dotsOf = (tree) => outermost(tree, (n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function');
const dismissOf = (tree) => outermost(tree, (n) => n.props.testID === 'orbit-dismiss' && typeof n.props.onPressIn === 'function');
const dotNamed = (tree, name) => dotsOf(tree).find((n) => n.props.accessibilityLabel === name);
const layout = (width, height = 0) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height } } });

async function render(props = {}) {
  let tree;
  await act(async () => {
    tree = create(
      <OrbitLine
        startHour={9}
        endHour={22}
        now={at(15, 12)}
        items={[]}
        planet={PLANET_SPRITES.default}
        hotId={null}
        {...props}
      />,
    );
  });
  await act(async () => { host(tree, 'home-orbit').props.onLayout(layout(WIDTH, HOME.orbitHeight)); });
  return tree;
}

async function press(node) {
  await act(async () => { node.props.onPress(); });
}

/** 틀 왼쪽 기준 dp 구간. left가 %면 틀 폭으로 바꾸고 marginLeft(dp)를 더한다 */
function span(node) {
  const style = flat(node);
  const base = typeof style.left === 'string' ? (parseFloat(style.left) / 100) * WIDTH : style.left;
  const left = base + (style.marginLeft ?? 0);
  return { left, right: left + style.width };
}

describe('OrbitLine', () => {
  it('끝 글자 9시·22시, 지나온 선 너비는 지금 위치 %', async () => {
    const tree = await render();
    const { colors, fonts } = mockTheme;

    const frame = host(tree, 'home-orbit');
    // zIndex는 말풍선 여닫이와 상관없이 늘 1 — 열 때마다 쌓임 맥락을 바꾸지 않는다
    expect(flat(frame)).toEqual(expect.objectContaining({
      height: HOME.orbitHeight, marginTop: HOME.orbitTop, marginHorizontal: 2, zIndex: 1,
    }));
    // 아래 여백은 머리줄 위 여백(HOME.listHeadTop)에 겹쳐 있다
    expect(flat(frame).marginBottom ?? 0).toBe(0);

    const startLabel = textOf(tree, '9시');
    const endLabel = textOf(tree, '22시');
    for (const label of [startLabel, endLabel]) {
      expect(flat(label)).toEqual(expect.objectContaining({
        position: 'absolute', top: 26, fontFamily: fonts.chrome, fontSize: 11, lineHeight: 17, color: colors.sub, opacity: 1,
      }));
    }
    expect(flat(startLabel).left).toBe(-2);
    expect(flat(endLabel).right).toBe(-2);

    expect(flat(host(tree, 'orbit-passed'))).toEqual(expect.objectContaining({
      position: 'absolute', top: 46, left: 0, height: 2, width: '47.7%', backgroundColor: colors.accentFill,
    }));
    const rail = tree.root.findByType(PixelDots);
    expect(rail.props.color).toBe(colors.sub);
    expect(flat(rail)).toEqual(expect.objectContaining({ position: 'absolute', top: 46, left: 0, right: 0 }));

    const now = textOf(tree, '지금');
    expect(flat(now)).toEqual(expect.objectContaining({
      top: -6, width: 40, marginLeft: -20, left: '47.7%', fontFamily: fonts.displayBold, fontSize: 12, lineHeight: 18, color: colors.accentText,
    }));
    act(() => tree.unmount());
  });

  it('그룹 이름은 틀의 첫 자식이고 끝 글자·시각·행성·"지금"은 TalkBack에서 숨긴다', async () => {
    const tree = await render({ items: [item('a', 18)] });
    const frame = host(tree, 'home-orbit');
    const first = frame.children[0];
    expect(first.props.accessible).toBe(true);
    expect(first.props.accessibilityLabel).toBe('활동 시간 9시부터 22시까지, 지금 15:12');
    expect(flat(first)).toEqual(expect.objectContaining({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }));

    for (const node of [textOf(tree, '9시'), textOf(tree, '22시'), textOf(tree, '18:00'), textOf(tree, '지금'), tree.root.findByType(Image)]) {
      let hidden = false;
      for (let p = node; p; p = p.parent) {
        if (p.props.importantForAccessibility === 'no-hide-descendants' && p.props.accessibilityElementsHidden) hidden = true;
      }
      expect(hidden).toBe(true);
    }
    // 점은 그룹 층 뒤에 온다(TalkBack 순서)
    const order = frame.findAll((n) => typeof n.type === 'string' && (n.props.accessible === true || n.props.accessibilityRole === 'button'))
      .map((n) => n.props.accessibilityLabel);
    expect(order).toEqual(['활동 시간 9시부터 22시까지, 지금 15:12', '할 일 a, 18:00 마감']);
    act(() => tree.unmount());
  });

  it('끝낸 점은 accentFill, 지금 할 일 점은 warn 바탕·warnText 테두리', async () => {
    const tree = await render({
      items: [item('done', 10, 0, { done: true }), item('hot', 12), item('plain', 18)],
      hotId: 'hot',
    });
    const { colors, fonts } = mockTheme;
    const box = { position: 'absolute', top: 41, width: 12, height: 12, marginLeft: -6, borderWidth: 2 };

    expect(flat(host(tree, 'orbit-dot-done'))).toEqual(expect.objectContaining({
      ...box, left: '7.7%', backgroundColor: colors.accentFill, borderColor: colors.accentFill,
    }));
    expect(flat(host(tree, 'orbit-dot-hot'))).toEqual(expect.objectContaining({
      ...box, left: '23.1%', backgroundColor: colors.warn, borderColor: colors.warnText,
    }));
    expect(flat(host(tree, 'orbit-dot-plain'))).toEqual(expect.objectContaining({
      ...box, left: '69.2%', backgroundColor: colors.card, borderColor: colors.pxLine,
    }));

    const time = { position: 'absolute', top: 58, width: 40, marginLeft: -20, fontFamily: fonts.chrome, fontSize: 11, lineHeight: 17 };
    expect(flat(textOf(tree, '12:00'))).toEqual(expect.objectContaining({ ...time, left: '23.1%', color: colors.warnText }));
    expect(flat(textOf(tree, '10:00'))).toEqual(expect.objectContaining({ ...time, color: colors.sub }));
    expect(flat(textOf(tree, '18:00'))).toEqual(expect.objectContaining({ ...time, color: colors.sub }));
    expect(dotNamed(tree, '할 일 done, 10:00 마감, 끝냄')).toBeTruthy();
    act(() => tree.unmount());
  });

  it('18:00·18:30 → 18:30 시각 글자 숨김, 점 이름은 둘 다', async () => {
    const tree = await render({
      items: [item('late', 18, 30, { minutes: 25, done: true }), item('early', 18)],
    });
    expect(flat(textOf(tree, '18:00')).opacity).toBe(1);
    expect(flat(textOf(tree, '18:30')).opacity).toBe(0);
    expect(host(tree, 'orbit-dot-late')).toBeTruthy();
    // 12.6dp 떨어진 두 점은 48dp 영역 하나로 묶이고, 이름에 둘 다 들어간다
    expect(dotsOf(tree).map((n) => n.props.accessibilityLabel)).toEqual([
      '할 일 early, 18:00 마감 / 할 일 late, 18:30 마감, 25분 소요, 끝냄',
    ]);
    act(() => tree.unmount());
  });

  it('글자 크기를 키우면 시각 글자 숨김 간격과 상자도 커진다', async () => {
    mockWindow = { ...mockWindow, fontScale: 2 };
    // 18:00(69.2%)·19:30(80.8%) — 기본 간격 9.7%면 둘 다 보이지만 글자 2배("00:00" 55dp + 4)면 18.2%라 19:30을 숨긴다
    const tree = await render({ items: [item('a', 18), item('b', 19, 30)] });
    expect(flat(textOf(tree, '19:30')).opacity).toBe(0);
    expect(flat(textOf(tree, '18:00')).width).toBe(59);
    expect(flat(textOf(tree, '18:00')).marginLeft).toBe(-29.5);
    act(() => tree.unmount());
  });

  it('글자 200%에서 줄 끝 시각·"지금"은 화면 안(틀 ±18)에 머문다', async () => {
    mockWindow = { ...mockWindow, fontScale: 2 };
    const inside = (node, textWidth) => {
      const { left, right } = span(node);
      const center = (left + right) / 2;
      expect(center - textWidth / 2).toBeGreaterThanOrEqual(-18 - 1e-6);
      expect(center + textWidth / 2).toBeLessThanOrEqual(WIDTH + 18 + 1e-6);
    };
    const start = await render({ now: at(8, 30), items: [item('a', 8), item('b', 23)] });
    inside(textOf(start, '08:00'), 55);
    inside(textOf(start, '23:00'), 55);
    inside(textOf(start, '지금'), 48);
    act(() => start.unmount());

    const end = await render({ now: at(22, 30) });
    inside(textOf(end, '지금'), 48);
    act(() => end.unmount());
  });

  it('기본 글자에서 줄 끝 시각은 점 가운데 그대로(옮기지 않음)', async () => {
    const tree = await render({ items: [item('a', 8)] });
    expect(flat(textOf(tree, '08:00'))).toEqual(expect.objectContaining({ left: '0%', marginLeft: -20, width: 40 }));
    act(() => tree.unmount());
  });

  it('잘못된 설정(22, 2)은 9~22로 그린다', async () => {
    const tree = await render({ startHour: 22, endHour: 2 });
    expect(hasText(tree, '9시')).toBe(true);
    expect(hasText(tree, '22시')).toBe(true);
    expect(hasText(tree, '2시')).toBe(false);
    expect(flat(host(tree, 'orbit-passed')).width).toBe('47.7%');
    expect(host(tree, 'home-orbit').children[0].props.accessibilityLabel).toBe('활동 시간 9시부터 22시까지, 지금 15:12');
    act(() => tree.unmount());
  });

  it('점을 누르면 말풍선 "18:00 마감 · 25분 소요", 분 없으면 "18:00 마감", 다시 누르면 닫힘', async () => {
    const tree = await render({
      items: [item('a', 18, 0, { minutes: 25 }), item('b', 21, 30)],
    });
    const { colors, fonts } = mockTheme;
    expect(hostOrNull(tree, 'orbit-tip')).toBeNull();

    await press(dotNamed(tree, '할 일 a, 18:00 마감, 25분 소요'));
    expect(flat(textOf(tree, '할 일 a'))).toEqual(expect.objectContaining({ fontFamily: fonts.displayBold, fontSize: 14, lineHeight: 20, color: colors.fg }));
    expect(flat(textOf(tree, '18:00 마감 · 25분 소요'))).toEqual(expect.objectContaining({ fontFamily: fonts.chrome, fontSize: 12, lineHeight: 17, color: colors.sub }));
    expect(tree.root.findAll((n) => n.type === Text && /코인|\+\d/.test(String(n.props.children)))).toHaveLength(0);

    const layer = host(tree, 'orbit-tip-layer');
    expect(flat(layer)).toEqual(expect.objectContaining({ position: 'absolute', bottom: 60 }));
    expect(layer.props.pointerEvents).toBe('none');
    expect(layer.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(layer.props.accessibilityElementsHidden).toBe(true);

    const frame = tree.root.findByType(PixelFrame);
    expect(frame.props.color).toBe(colors.pxLine);
    expect(frame.props.drop).toEqual({ color: colors.pxLine, height: 6, opacity: 0.18 });
    expect(flat(frame)).toEqual(expect.objectContaining({ backgroundColor: colors.card, paddingVertical: 8, paddingHorizontal: 12 }));

    // 재기 전에는 보이지 않는다
    expect(flat(host(tree, 'orbit-tip')).opacity).toBe(0);
    await act(async () => { host(tree, 'orbit-tip').props.onLayout(layout(120, 52)); });
    const tipX = (tree) => flat(host(tree, 'orbit-tip')).transform[0].translateX + flat(host(tree, 'orbit-tip-layer')).left;
    const dotA = 0.692 * WIDTH;
    expect(flat(host(tree, 'orbit-tip')).opacity).toBe(1);
    expect(tipX(tree)).toBeCloseTo(dotA - 60);
    expect(flat(host(tree, 'orbit-tip-tail-top'))).toEqual(expect.objectContaining({
      position: 'absolute', width: 8, height: 4, bottom: -6, backgroundColor: colors.pxLine,
    }));
    expect(flat(host(tree, 'orbit-tip-tail-top')).left).toBeCloseTo(60 - 4);
    expect(flat(host(tree, 'orbit-tip-tail-tip'))).toEqual(expect.objectContaining({
      position: 'absolute', width: 4, height: 2, bottom: -8, backgroundColor: colors.pxLine,
    }));
    expect(flat(host(tree, 'orbit-tip-tail-tip')).left).toBeCloseTo(60 - 2);

    // 열린 점 뒤 고리
    expect(flat(host(tree, 'orbit-ring-a'))).toEqual(expect.objectContaining({
      position: 'absolute', top: 38, width: 18, height: 18, marginLeft: -9, left: '69.2%', backgroundColor: colors.accentSoft,
    }));
    expect(hostOrNull(tree, 'orbit-ring-b')).toBeNull();

    // 다른 점을 누르면 옮긴다. 줄 끝에서는 틀 오른쪽 +2까지만 나간다
    await press(dotNamed(tree, '할 일 b, 21:30 마감'));
    expect(hasText(tree, '할 일 a')).toBe(false);
    expect(hasText(tree, '21:30 마감')).toBe(true);
    expect(flat(host(tree, 'orbit-tip')).opacity).toBe(0);
    await act(async () => { host(tree, 'orbit-tip').props.onLayout(layout(100, 52)); });
    expect(tipX(tree)).toBeCloseTo(WIDTH - 100 + 2);
    expect(flat(host(tree, 'orbit-tip-tail-top')).left).toBeCloseTo(0.962 * WIDTH - (WIDTH - 100 + 2) - 4);
    expect(tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'orbit-tip')).toHaveLength(1);

    // 같은 점을 다시 누르면 닫는다
    await press(dotNamed(tree, '할 일 b, 21:30 마감'));
    expect(hostOrNull(tree, 'orbit-tip')).toBeNull();

    // 다른 곳을 누르면 닫는다
    await press(dotNamed(tree, '할 일 a, 18:00 마감, 25분 소요'));
    expect(flat(host(tree, 'home-orbit')).zIndex).toBe(1);
    // 닫는 층은 점 영역보다 앞(아래)에 그려야 점 누름을 가로채지 않는다
    const stack = host(tree, 'home-orbit')
      .findAll((n) => typeof n.type === 'string' && (n.props.testID === 'orbit-dismiss' || n.props.accessibilityRole === 'button'))
      .map((n) => n.props.testID === 'orbit-dismiss' ? 'dismiss' : 'dot');
    expect(stack).toEqual(['dismiss', 'dot', 'dot']);
    const [dismiss] = dismissOf(tree);
    expect(dismiss.props.accessible).toBe(false);
    expect(dismiss.props.importantForAccessibility).toBe('no');
    expect(flat(dismiss)).toEqual(expect.objectContaining({ position: 'absolute', top: -780, bottom: -780, left: -360, right: -360 }));
    await act(async () => { dismiss.props.onPressIn(); });
    expect(hostOrNull(tree, 'orbit-tip')).toBeNull();
    expect(dismissOf(tree)).toHaveLength(0);
    act(() => tree.unmount());

    const plain = await render({ items: [item('c', 18)] });
    await press(dotNamed(plain, '할 일 c, 18:00 마감'));
    expect(hasText(plain, '18:00 마감')).toBe(true);
    act(() => plain.unmount());
  });

  it('말풍선이 열린 동안만 뒤로 버튼을 구독하고, 뒤로는 말풍선을 먼저 닫는다', async () => {
    const remove = jest.fn();
    let handler = null;
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, fn) => {
      expect(event).toBe('hardwareBackPress');
      handler = fn;
      return { remove };
    });
    const tree = await render({ items: [item('a', 12), item('b', 18)] });
    expect(add).not.toHaveBeenCalled();

    await press(dotNamed(tree, '할 일 a, 12:00 마감'));
    expect(add).toHaveBeenCalledTimes(1);
    // 열린 채 다른 점으로 옮겨도 다시 구독하지 않는다
    await press(dotNamed(tree, '할 일 b, 18:00 마감'));
    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();

    let result;
    await act(async () => { result = handler(); });
    expect(result).toBe(true);
    expect(hostOrNull(tree, 'orbit-tip')).toBeNull();
    expect(remove).toHaveBeenCalledTimes(1);

    // 열린 채 사라지면 구독을 푼다
    await press(dotNamed(tree, '할 일 a, 12:00 마감'));
    expect(add).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('점 누르는 영역은 48×48', async () => {
    const tree = await render({ items: [item('a', 10), item('b', 15), item('c', 20)] });
    const dots = dotsOf(tree);
    expect(dots).toHaveLength(3);
    for (const dot of dots) {
      expect(touchExtent(dot)).toEqual({ width: MIN_TOUCH, height: MIN_TOUCH });
      expect(flat(dot)).toEqual(expect.objectContaining({ position: 'absolute', top: 23 }));
      for (let p = dot.parent; p; p = p.parent) {
        if (typeof p.type === 'string') expect(flat(p).overflow).not.toBe('hidden');
      }
    }
    // 점 가운데에 놓인다
    const a = span(dots[0]);
    expect((a.left + a.right) / 2).toBeCloseTo(0.077 * WIDTH);
    act(() => tree.unmount());
  });

  it('가까운 점은 48dp 영역 하나로 묶고, 영역은 겹치지 않으며 줄 끝에서도 화면 안에 둔다', async () => {
    const tree = await render({
      items: [item('first', 8), item('a', 17), item('b', 17, 30), item('c', 17, 30), item('d', 20), item('last', 23)],
    });
    const dots = dotsOf(tree);
    // 17:00·17:30·17:30은 사슬로 한 묶음, 20:00과 줄 끝으로 민 23:00은 영역이 겹쳐 한 묶음
    expect(dots.map((n) => n.props.accessibilityLabel)).toEqual([
      '할 일 first, 08:00 마감',
      '할 일 a, 17:00 마감 / 할 일 b, 17:30 마감 / 할 일 c, 17:30 마감',
      '할 일 d, 20:00 마감 / 할 일 last, 23:00 마감',
    ]);
    const spans = dots.map(span);
    for (const dot of dots) {
      expect(touchExtent(dot).width).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(touchExtent(dot).height).toBe(MIN_TOUCH);
    }
    for (let i = 1; i < spans.length; i++) expect(spans[i].left).toBeGreaterThanOrEqual(spans[i - 1].right - 1e-6);
    // 줄 끝: 홈 좌우 여백(16)+틀 여백(2) 안으로 민다
    expect(spans[0].left).toBeCloseTo(-18);
    expect(spans[2].right).toBeLessThanOrEqual(WIDTH + 18);
    // 묶음 영역은 첫·끝 점 가운데에 놓인다
    const mid = ((0.615 + 0.654) / 2) * WIDTH;
    expect((spans[1].left + spans[1].right) / 2).toBeCloseTo(mid);

    // 그림은 점마다 제자리
    expect(flat(host(tree, 'orbit-dot-b')).left).toBe('65.4%');
    expect(flat(host(tree, 'orbit-dot-c')).left).toBe('65.4%');
    expect(flat(host(tree, 'orbit-dot-last')).left).toBe('100%');
    act(() => tree.unmount());
  });

  it('10:00·11:30·13:00(324dp) — 묶인 점마다 가운데가 그 묶음 누르는 영역 안에 있다', async () => {
    const tree = await render({ items: [item('a', 10), item('b', 11, 30), item('c', 13)] });
    const [cluster, ...rest] = dotsOf(tree);
    expect(rest).toHaveLength(0);
    expect(cluster.props.accessibilityLabel).toBe('할 일 a, 10:00 마감 / 할 일 b, 11:30 마감 / 할 일 c, 13:00 마감');
    const { left, right } = span(cluster);
    for (const id of ['a', 'b', 'c']) {
      const dot = span(host(tree, `orbit-dot-${id}`));
      const x = (dot.left + dot.right) / 2;
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x).toBeLessThanOrEqual(right);
    }
    expect(touchExtent(cluster).height).toBe(MIN_TOUCH);
    act(() => tree.unmount());
  });

  it('묶음을 누르면 말풍선 하나에 묶인 할 일을 한 줄씩 모두 보이고, 묶인 점마다 고리', async () => {
    const tree = await render({ items: [item('a', 17), item('b', 17, 30, { minutes: 25 }), item('c', 17, 30)] });
    const { colors, fonts } = mockTheme;
    const [cluster] = dotsOf(tree);
    await press(cluster);
    for (const [title, meta] of [['할 일 a', '17:00 마감'], ['할 일 b', '17:30 마감 · 25분 소요'], ['할 일 c', '17:30 마감']]) {
      const titleText = textOf(tree, title);
      expect(flat(titleText)).toEqual(expect.objectContaining({ fontFamily: fonts.displayBold, fontSize: 14, lineHeight: 20, color: colors.fg }));
      expect(flat(textOf(tree, meta))).toEqual(expect.objectContaining({ fontFamily: fonts.chrome, fontSize: 12, lineHeight: 17, color: colors.sub }));
      // 할 일마다 한 줄: 제목(한 줄로 줄임) 옆에 마감·소요
      expect(titleText.props.numberOfLines).toBe(1);
      const row = titleText.parent;
      expect(flat(row).flexDirection).toBe('row');
      expect(row.findAll((n) => n.type === Text && n.props.children === meta)).toHaveLength(1);
    }
    expect(tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'orbit-tip')).toHaveLength(1);
    for (const id of ['a', 'b', 'c']) {
      expect(flat(host(tree, `orbit-ring-${id}`)).backgroundColor).toBe(colors.accentSoft);
    }
    // 말풍선과 꼬리는 묶음 가운데를 가리킨다
    await act(async () => { host(tree, 'orbit-tip').props.onLayout(layout(120, 120)); });
    const mid = ((0.615 + 0.654) / 2) * WIDTH;
    const x = flat(host(tree, 'orbit-tip')).transform[0].translateX + flat(host(tree, 'orbit-tip-layer')).left;
    expect(x).toBeCloseTo(mid - 60);
    expect(flat(host(tree, 'orbit-tip-tail-top')).left).toBeCloseTo(60 - 4);

    await press(cluster);
    expect(hostOrNull(tree, 'orbit-tip')).toBeNull();
    act(() => tree.unmount());
  });

  it('행성은 crispDp(32, 32, 3) = 32, 행성이 9시 위면 끝 글자 숨김', async () => {
    const tree = await render();
    expect(crispDp(32, 32, 3)).toBe(32);
    const img = tree.root.findByType(Image);
    expect(flat(img)).toEqual(expect.objectContaining({ width: 32, height: 32 }));
    expect(flat(host(tree, 'orbit-planet'))).toEqual(expect.objectContaining({
      position: 'absolute', top: 12, left: '47.7%', marginLeft: -16, width: 32, height: 32,
    }));
    expect(flat(textOf(tree, '9시')).opacity).toBe(1);
    expect(flat(textOf(tree, '22시')).opacity).toBe(1);
    act(() => tree.unmount());

    const early = await render({ now: at(8, 30) });
    expect(flat(textOf(early, '9시')).opacity).toBe(0);
    expect(flat(textOf(early, '22시')).opacity).toBe(1);
    act(() => early.unmount());

    const late = await render({ now: at(22, 30) });
    expect(flat(textOf(late, '9시')).opacity).toBe(1);
    expect(flat(textOf(late, '22시')).opacity).toBe(0);
    act(() => late.unmount());
  });

  it('궤도선은 bg 위에 있다 — 글자 4.5:1, 점 테두리·채움 3:1(모든 배경 스킨·고대비)', () => {
    for (const scheme of ['light', 'dark']) {
      for (const skin of [null, ...Object.keys(BG_SKINS)]) {
        for (const highContrast of [false, true]) {
          const { colors } = composeTheme(scheme, skin ? { BACKGROUND: `bg.${skin}` } : null, { highContrast });
          for (const text of [colors.sub, colors.warnText, colors.accentText]) {
            expect(contrastRatio(text, colors.bg)).toBeGreaterThanOrEqual(4.5);
          }
          for (const mark of [colors.pxLine, colors.accentFill]) {
            expect(contrastRatio(mark, colors.bg)).toBeGreaterThanOrEqual(3);
          }
          expect(contrastRatio(colors.fg, colors.card)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(colors.sub, colors.card)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('둥근 모서리가 없다', async () => {
    const tree = await render({ items: [item('a', 18, 0, { minutes: 25 }), item('b', 12)], hotId: 'b' });
    await press(dotNamed(tree, '할 일 a, 18:00 마감, 25분 소요'));
    await act(async () => { host(tree, 'orbit-tip').props.onLayout(layout(120, 52)); });
    const banned = /Radius$|^elevation$|^shadow|^boxShadow$/;
    for (const node of tree.root.findAll((n) => typeof n.type === 'string')) {
      const keys = Object.keys(flat(node)).filter((k) => banned.test(k));
      expect(keys).toEqual([]);
    }
    act(() => tree.unmount());
  });
});
