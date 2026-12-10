const { afterEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { PixelRatio, ScrollView, StyleSheet, Text } = require('react-native');
const { act, create } = require('react-test-renderer');

let mockTheme;

jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => mockTheme,
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { resolveFonts } = require('../../../theme/typography');
const { touchExtent } = require('../../../test/touch');
const { PixelCheckbox, BigCheckButton } = require('../PixelCheckbox');
const { default: SegmentBar } = require('../SegmentBar');
const { default: TabStrip } = require('../TabStrip');
const { default: PixelFrame } = require('../PixelFrame');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', highContrast = false) {
  mockTheme = { ...composeTheme(scheme, null, { highContrast }), fonts: resolveFonts(false), scheme };
}
setTheme();

afterEach(() => {
  jest.restoreAllMocks();
  setTheme();
});

function render(el) {
  let tree;
  act(() => { tree = create(el); });
  return tree;
}
const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
// Pressable은 memo라 타입으로 못 찾는다. 같은 role을 가진 조상-자손 중 가장 바깥(Pressable)만 고른다.
const byRole = (tree, role) => {
  const hit = (n) => n.props.accessibilityRole === role && (role === 'progressbar' || role === 'tablist' ? typeof n.type === 'string' : true);
  return tree.root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
};

describe('PixelCheckbox', () => {
  it('role·checked 상태·이름, 누르면 onChange(!checked, event)', () => {
    const onChange = jest.fn();
    const tree = render(<PixelCheckbox checked={false} onChange={onChange} label="할 일 완료" />);
    const [cb] = byRole(tree, 'checkbox');
    expect(cb.props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(cb.props.accessibilityLabel).toBe('할 일 완료');
    const event = { nativeEvent: {} };
    act(() => cb.props.onPress(event));
    expect(onChange).toHaveBeenCalledWith(true, event);
    act(() => tree.unmount());
  });

  it('자기 박스가 48x48 이상이고 hitSlop에 기대지 않는다', () => {
    const tree = render(<PixelCheckbox checked onChange={jest.fn()} label="x" testID="cb" />);
    const [cb] = byRole(tree, 'checkbox');
    const ext = touchExtent(cb);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    expect(ext.height).toBeGreaterThanOrEqual(48);
    expect(cb.props.hitSlop).toBeUndefined();
    act(() => tree.unmount());
  });

  it('미체크는 card 바탕·pxLine 테두리·그림 0, 체크는 accentFill 바탕·테두리·그림 1', () => {
    const { colors } = mockTheme;
    const off = render(<PixelCheckbox checked={false} onChange={jest.fn()} label="x" />);
    expect(flat(host(off, 'check-box'))).toEqual(expect.objectContaining({ width: 16, height: 16, backgroundColor: colors.card }));
    expect(flat(host(off, 'check-mark')).opacity).toBe(0);
    expect(off.root.findByType(PixelFrame).props.color).toBe(colors.pxLine);
    act(() => off.unmount());

    const on = render(<PixelCheckbox checked onChange={jest.fn()} label="x" />);
    expect(flat(host(on, 'check-box')).backgroundColor).toBe(colors.accentFill);
    expect(flat(host(on, 'check-mark')).opacity).toBe(1);
    expect(on.root.findByType(PixelFrame).props.color).toBe(colors.accentFill);
    expect(on.root.findByType('Path').props.fill).toBe(colors.onAccent);
    act(() => on.unmount());
  });

  it('미체크를 누르는 동안 그림이 .45로 보인다', () => {
    const tree = render(<PixelCheckbox checked={false} onChange={jest.fn()} label="x" />);
    const [cb] = byRole(tree, 'checkbox');
    act(() => cb.props.onPressIn());
    expect(flat(host(tree, 'check-mark')).opacity).toBe(0.45);
    act(() => cb.props.onPressOut());
    expect(flat(host(tree, 'check-mark')).opacity).toBe(0);
    act(() => tree.unmount());
  });

  it('비활성에서는 onChange가 불리지 않는다', () => {
    const onChange = jest.fn();
    const tree = render(<PixelCheckbox checked={false} onChange={onChange} label="x" disabled />);
    const [cb] = byRole(tree, 'checkbox');
    expect(cb.props.accessibilityState).toEqual({ checked: false, disabled: true });
    act(() => cb.props.onPress?.({}));
    expect(onChange).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });
});

describe('BigCheckButton', () => {
  it('누르는 범위는 상자와 보이는 글자를 함께 감싸고 48x48 이상', () => {
    const onPress = jest.fn();
    const tree = render(<BigCheckButton onPress={onPress} />);
    const [btn] = byRole(tree, 'button');
    const ext = touchExtent(btn);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    expect(ext.height).toBeGreaterThanOrEqual(48);
    expect(btn.findAllByType(Text).some((t) => t.props.children === '완료하기')).toBe(true);
    const event = {};
    act(() => btn.props.onPress(event));
    expect(onPress).toHaveBeenCalledWith(event);
    act(() => tree.unmount());
  });

  it('이름은 항상 보이는 글자로 시작한다', () => {
    const cases = [
      [{}, '완료하기', '완료하기'],
      [{ label: '영어 단어' }, '완료하기', '완료하기 영어 단어'],
      [{ visibleLabel: '다시 열기', label: '영어 단어' }, '다시 열기', '다시 열기 영어 단어'],
    ];
    for (const [props, visible, name] of cases) {
      const tree = render(<BigCheckButton onPress={jest.fn()} {...props} />);
      const [btn] = byRole(tree, 'button');
      expect(btn.props.accessibilityLabel).toBe(name);
      expect(btn.props.accessibilityLabel.startsWith(visible)).toBe(true);
      expect(btn.findAllByType(Text).some((t) => t.props.children === visible)).toBe(true);
      expect(btn.props.accessibilityState).toEqual({ disabled: false, busy: false, checked: false });
      act(() => tree.unmount());
    }
  });

  it('상자 44, 그림은 배율 3에서 기준 30 -> 32dp, 쉼 .16', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    const tree = render(<BigCheckButton onPress={jest.fn()} />);
    expect(flat(host(tree, 'big-check-box'))).toEqual(
      expect.objectContaining({ width: 44, height: 44, backgroundColor: mockTheme.colors.card }),
    );
    expect(tree.root.findByType('Svg').props.width).toBe(32);
    expect(tree.root.findByType('Path').props.fill).toBe(mockTheme.colors.accentFill);
    expect(flat(host(tree, 'big-check-mark')).opacity).toBe(0.16);
    const [btn] = byRole(tree, 'button');
    act(() => btn.props.onPressIn());
    expect(flat(host(tree, 'big-check-mark')).opacity).toBe(0.5);
    act(() => tree.unmount());
  });

  it('테두리 2·받침 6(2px 규칙), 상자 아래와 "완료하기" 사이 13(시안), 열 높이는 시안 78', () => {
    const tree = render(<BigCheckButton onPress={jest.fn()} />);
    const frame = tree.root.find((n) => n.type === PixelFrame && n.props.testID === 'big-check-box');
    expect(frame.props.thickness ?? 2).toBe(2);
    expect(frame.props.drop).toEqual({ color: mockTheme.colors.accentDrop, height: 6 });
    const wrap = flat(host(tree, 'big-check-wrap'));
    const label = tree.root.find((n) => n.type === Text && n.props.children === '완료하기');
    expect(wrap.gap).toBe(13);
    expect(wrap.paddingTop + 44 + wrap.gap + flat(label).lineHeight + wrap.paddingBottom).toBe(78);
    act(() => tree.unmount());
  });

  it('done이면 accentSoft 바탕·onAccentSoft 그림 불투명 1', () => {
    const tree = render(<BigCheckButton done onPress={jest.fn()} />);
    const box = host(tree, 'big-check-box');
    expect(byRole(tree, 'button')[0].props.accessibilityState.checked).toBe(true);
    expect(flat(box).backgroundColor).toBe(mockTheme.colors.accentSoft);
    expect(tree.root.findByType('Path').props.fill).toBe(mockTheme.colors.onAccentSoft);
    expect(flat(host(tree, 'big-check-mark')).opacity).toBe(1);
    act(() => tree.unmount());
  });

  it('비활성은 전체 .35이고 onPress가 없다', () => {
    const tree = render(<BigCheckButton disabled onPress={jest.fn()} />);
    const [btn] = byRole(tree, 'button');
    expect(btn.props.onPress).toBeUndefined();
    expect(btn.props.accessibilityState).toEqual({ disabled: true, busy: false, checked: false });
    expect(flat(host(tree, 'big-check-wrap')).opacity).toBe(0.35);
    act(() => tree.unmount());
  });
});

describe('SegmentBar', () => {
  const cells = (tree) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'segment');

  it('filled 7 -> 20칸 중 7칸 accentFill, 나머지 line, 16x16 간격 3', () => {
    const tree = render(<SegmentBar filled={7} label="진행" />);
    const all = cells(tree);
    expect(all).toHaveLength(20);
    expect(all.filter((c) => flat(c).backgroundColor === mockTheme.colors.accentFill)).toHaveLength(7);
    expect(all.filter((c) => flat(c).backgroundColor === mockTheme.colors.line)).toHaveLength(13);
    expect(flat(all[0])).toEqual(expect.objectContaining({ width: 16, height: 16 }));
    const bar = byRole(tree, 'progressbar')[0];
    expect(bar.props.accessibilityLabel).toBe('진행');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 20, now: 7 });
    act(() => tree.unmount());
  });

  it('범위를 넘으면 0~total로 자른다', () => {
    const over = render(<SegmentBar filled={25} label="x" />);
    expect(byRole(over, 'progressbar')[0].props.accessibilityValue.now).toBe(20);
    expect(cells(over).filter((c) => flat(c).backgroundColor === mockTheme.colors.accentFill)).toHaveLength(20);
    act(() => over.unmount());
    const under = render(<SegmentBar filled={-1} label="x" />);
    expect(byRole(under, 'progressbar')[0].props.accessibilityValue.now).toBe(0);
    expect(cells(under).filter((c) => flat(c).backgroundColor === mockTheme.colors.accentFill)).toHaveLength(0);
    act(() => under.unmount());
  });
});

describe('SegmentBar 폭 맞춤', () => {
  const widthOf = (tree) => flat(tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'segment')[0]).width;
  const measure = (tree, w) => act(() => byRole(tree, 'progressbar')[0].props.onLayout({ nativeEvent: { layout: { width: w } } }));

  it('NaN·undefined는 0으로 본다', () => {
    for (const v of [NaN, undefined]) {
      const tree = render(<SegmentBar filled={v} label="x" />);
      expect(byRole(tree, 'progressbar')[0].props.accessibilityValue.now).toBe(0);
      act(() => tree.unmount());
    }
  });

  it('넉넉하면 16, 328이면 12(간격 2), 좁으면 8까지 줄이며 20칸을 유지한다', () => {
    const tree = render(<SegmentBar filled={3} label="x" />);
    measure(tree, 400);
    expect(widthOf(tree)).toBe(16);
    measure(tree, 328);
    expect(widthOf(tree)).toBe(12);
    expect(flat(byRole(tree, 'progressbar')[0]).gap).toBe(2);
    measure(tree, 250);
    expect(widthOf(tree)).toBe(10);
    measure(tree, 200);
    expect(widthOf(tree)).toBe(8);
    expect(tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'segment')).toHaveLength(20);
    act(() => tree.unmount());
  });
});

describe('TabStrip', () => {
  const TABS = [
    { id: 'today', label: '오늘' },
    { id: 'tomorrow', label: '내일' },
  ];
  const labelOf = (tab) => tab.findByType(Text);

  it('선택 탭만 selected, 누르면 onChange(id), tablist 이름', () => {
    const onChange = jest.fn();
    const tree = render(<TabStrip tabs={TABS} value="today" onChange={onChange} label="기간" />);
    const tabs = byRole(tree, 'tab');
    expect(tabs.map((t) => t.props.accessibilityState.selected)).toEqual([true, false]);
    const list = byRole(tree, 'tablist')[0];
    expect(list.props.accessibilityLabel).toBe('기간');
    act(() => tabs[1].props.onPress());
    expect(onChange).toHaveBeenCalledWith('tomorrow');
    act(() => tree.unmount());
  });

  it('바깥 스크롤러 48dp, 띠 36dp, 탭 자기 박스 48 높이·44 이상 너비, 가로 ScrollView', () => {
    const tree = render(<TabStrip tabs={TABS} value="today" onChange={jest.fn()} label="기간" />);
    expect(flat(host(tree, 'tab-scroller')).height).toBe(48);
    expect(flat(host(tree, 'tab-band')).height).toBe(36);
    const sv = tree.root.findByType(ScrollView);
    expect(sv.props.horizontal).toBe(true);
    expect(sv.props.showsHorizontalScrollIndicator).toBe(false);
    for (const t of byRole(tree, 'tab')) {
      const ext = touchExtent(t);
      expect(ext.height).toBeGreaterThanOrEqual(48);
      expect(ext.width).toBeGreaterThanOrEqual(44);
      expect(t.props.hitSlop).toBeUndefined();
    }
    act(() => tree.unmount());
  });

  it.each([['light', false], ['dark', false], ['light', true], ['dark', true]])(
    '%s 고대비 %s: 선택·비선택 글자가 4.5:1',
    (scheme, hc) => {
      setTheme(scheme, hc);
      const { colors } = mockTheme;
      const tree = render(<TabStrip tabs={TABS} value="today" onChange={jest.fn()} label="기간" />);
      const [sel, rest] = byRole(tree, 'tab');
      const selBg = flat(tree.root.find((n) => typeof n.type === 'string' && n.props.testID === 'tab-visual-today')).backgroundColor;
      expect(selBg).toBe(colors.accentSoft);
      expect(flat(labelOf(sel)).color).toBe(colors.onAccentSoft);
      expect(contrastRatio(colors.onAccentSoft, colors.accentSoft)).toBeGreaterThanOrEqual(4.5);
      expect(flat(labelOf(rest)).color).toBe(colors.subOnChip);
      expect(contrastRatio(colors.subOnChip, colors.chip)).toBeGreaterThanOrEqual(4.5);
      expect(flat(host(tree, 'tab-band')).backgroundColor).toBe(colors.chip);
      act(() => tree.unmount());
    },
  );

  const layoutAll = (tree, viewport = 100) => {
    const sv = tree.root.findByType(ScrollView);
    act(() => sv.props.onLayout({ nativeEvent: { layout: { width: viewport, height: 48 } } }));
    byRole(tree, 'tab').forEach((t, i) => {
      act(() => t.props.onLayout({ nativeEvent: { layout: { x: i * 60, width: 56, height: 48 } } }));
    });
  };

  it('가려진 선택 탭은 가장 가까운 가장자리까지 최소만큼만 스크롤한다', () => {
    const tree = render(<TabStrip tabs={TABS} value="today" onChange={jest.fn()} label="기간" />);
    const scrollTo = jest.fn();
    tree.root.findByType(ScrollView).instance.scrollTo = scrollTo;
    layoutAll(tree);
    expect(scrollTo).not.toHaveBeenCalled();
    act(() => { tree.update(<TabStrip tabs={TABS} value="tomorrow" onChange={jest.fn()} label="기간" />); });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 16, animated: true });
    act(() => tree.unmount());
  });

  it('첫 마운트에서도 화면 밖 선택 탭을 보이게 한다', () => {
    const tree = render(<TabStrip tabs={TABS} value="tomorrow" onChange={jest.fn()} label="기간" />);
    const scrollTo = jest.fn();
    tree.root.findByType(ScrollView).instance.scrollTo = scrollTo;
    layoutAll(tree);
    expect(scrollTo).toHaveBeenCalledWith({ x: 16, animated: true });
    act(() => tree.unmount());
  });

  it('nearestScrollX: 보이면 null, 왼쪽 밖이면 탭 왼쪽, 오른쪽 밖이면 오른쪽 끝에 맞춤', () => {
    const { nearestScrollX } = require('../TabStrip');
    expect(nearestScrollX(10, 50, 0, 100)).toBeNull();
    expect(nearestScrollX(10, 50, 30, 100)).toBe(10);
    expect(nearestScrollX(150, 50, 0, 100)).toBe(100);
  });
});
