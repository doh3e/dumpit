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
    const offBars = off.root.findAll((n) => typeof n.type === 'string' && n.props.pointerEvents === 'none');
    expect(flat(offBars[0]).backgroundColor).toBe(colors.pxLine);
    act(() => off.unmount());

    const on = render(<PixelCheckbox checked onChange={jest.fn()} label="x" />);
    expect(flat(host(on, 'check-box')).backgroundColor).toBe(colors.accentFill);
    expect(flat(host(on, 'check-mark')).opacity).toBe(1);
    const onBars = on.root.findAll((n) => typeof n.type === 'string' && n.props.pointerEvents === 'none');
    expect(flat(onBars[0]).backgroundColor).toBe(colors.accentFill);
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
  it('누르는 범위는 상자와 라벨을 함께 감싸고 48x48 이상, 이름은 label', () => {
    const onPress = jest.fn();
    const tree = render(
      <BigCheckButton label="완료하기 영어 단어" onPress={onPress}>
        <Text>완료하기</Text>
      </BigCheckButton>,
    );
    const [btn] = byRole(tree, 'button');
    const ext = touchExtent(btn);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    expect(ext.height).toBeGreaterThanOrEqual(48);
    expect(btn.props.accessibilityLabel).toBe('완료하기 영어 단어');
    expect(btn.props.accessibilityState).toEqual({ disabled: false, busy: false });
    expect(btn.findAllByType(Text).some((t) => t.props.children === '완료하기')).toBe(true);
    const event = {};
    act(() => btn.props.onPress(event));
    expect(onPress).toHaveBeenCalledWith(event);
    act(() => tree.unmount());
  });

  it('상자 44, 그림은 배율 3에서 기준 30 -> 32dp, 쉼 .16', () => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    const tree = render(<BigCheckButton label="x" onPress={jest.fn()} />);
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

  it('done이면 accentSoft 바탕·onAccentSoft 그림 불투명 1', () => {
    const tree = render(<BigCheckButton label="x" done onPress={jest.fn()} />);
    const box = host(tree, 'big-check-box');
    expect(box.props.accessibilityState).toBeUndefined();
    expect(flat(box).backgroundColor).toBe(mockTheme.colors.accentSoft);
    expect(tree.root.findByType('Path').props.fill).toBe(mockTheme.colors.onAccentSoft);
    expect(flat(host(tree, 'big-check-mark')).opacity).toBe(1);
    act(() => tree.unmount());
  });

  it('비활성은 전체 .35이고 onPress가 없다', () => {
    const tree = render(<BigCheckButton label="x" disabled onPress={jest.fn()} />);
    const [btn] = byRole(tree, 'button');
    expect(btn.props.onPress).toBeUndefined();
    expect(btn.props.accessibilityState).toEqual({ disabled: true, busy: false });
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

  it('값이 바뀌면 선택 탭 위치로 스크롤한다', () => {
    const tree = render(<TabStrip tabs={TABS} value="today" onChange={jest.fn()} label="기간" />);
    const sv = tree.root.findByType(ScrollView);
    const scrollTo = jest.fn();
    sv.instance.scrollTo = scrollTo;
    byRole(tree, 'tab').forEach((t, i) => {
      act(() => t.props.onLayout({ nativeEvent: { layout: { x: i * 60, width: 56, height: 48 } } }));
    });
    act(() => { tree.update(<TabStrip tabs={TABS} value="tomorrow" onChange={jest.fn()} label="기간" />); });
    expect(scrollTo).toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
