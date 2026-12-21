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
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Modal = React.forwardRef(function Modal({ children }, _ref) {
    return <View testID="bottom-sheet-modal">{children}</View>;
  });
  const Scroll = React.forwardRef(function Scroll({ children, contentContainerStyle }, _ref) {
    return <View testID="bottom-sheet-scroll-content" style={contentContainerStyle}>{children}</View>;
  });
  return { __esModule: true, BottomSheetModal: Modal, BottomSheetScrollView: Scroll };
});

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { resolveFonts } = require('../../../theme/typography');
const { touchExtent } = require('../../../test/touch');
const { PixelCheckbox, BigCheckButton } = require('../PixelCheckbox');
const { default: SegmentBar } = require('../SegmentBar');
const { default: TabStrip } = require('../TabStrip');
const { default: PixelFrame } = require('../PixelFrame');
const { default: PixelButton } = require('../PixelButton');
const { default: TextLink } = require('../TextLink');
const { default: PixelTile } = require('../PixelTile');
const { PixelSheet } = require('../PixelSheet');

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

  it('테두리 2·받침 6(2px 규칙), 상자 아래와 "완료하기" 사이 16, 열 높이 80', () => {
    const tree = render(<BigCheckButton onPress={jest.fn()} />);
    const frame = tree.root.find((n) => n.type === PixelFrame && n.props.testID === 'big-check-box');
    expect(frame.props.thickness ?? 2).toBe(2);
    expect(frame.props.drop).toEqual({ color: mockTheme.colors.accentDrop, height: 6 });
    const wrap = flat(host(tree, 'big-check-wrap'));
    const label = tree.root.find((n) => n.type === Text && n.props.children === '완료하기');
    expect(wrap.gap).toBe(16);
    expect(wrap.paddingTop + 44 + wrap.gap + flat(label).lineHeight + wrap.paddingBottom).toBe(80);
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

  it('탭 글자는 Galmuri 14/20, 선택은 굵게', () => {
    const { fonts } = mockTheme;
    const tree = render(<TabStrip tabs={TABS} value="today" onChange={jest.fn()} label="기간" />);
    const [sel, rest] = byRole(tree, 'tab');
    expect(flat(labelOf(sel))).toEqual(expect.objectContaining({ fontFamily: fonts.displayBold, fontSize: 14, lineHeight: 20 }));
    expect(flat(labelOf(rest))).toEqual(expect.objectContaining({ fontFamily: fonts.display, fontSize: 14, lineHeight: 20 }));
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

describe('PixelButton 역할 규격(스펙 §6.1)', () => {
  // PixelFrame 바깥 View 다음 첫 host가 띠다
  const bandOf = (tree) => tree.root.findByType(PixelFrame).findAll((n) => typeof n.type === 'string')[1];
  const labelText = (tree) => tree.root.findByType(Text);
  const frameOf = (tree) => tree.root.findByType(PixelFrame);

  const border = (tree) => frameOf(tree).props.thickness ?? 2;

  it('기본 띠 최소 40(웹 .px-btn min-height 40) + 테두리 2×2 → 보이는 44, 누르는 48 가운데(위아래 2), 글꼴 15, 좌우 16', () => {
    const tree = render(<PixelButton label="저장" onPress={jest.fn()} />);
    const band = flat(bandOf(tree));
    const text = flat(labelText(tree));
    expect(band).toEqual(expect.objectContaining({ minHeight: 40, paddingVertical: 8, paddingHorizontal: 16 }));
    expect(text).toEqual(expect.objectContaining({ fontFamily: mockTheme.fonts.chrome, fontSize: 15, lineHeight: 20 }));
    expect(text.lineHeight + band.paddingVertical * 2).toBeLessThanOrEqual(band.minHeight);
    const visible = band.minHeight + border(tree) * 2;
    expect(visible).toBe(44);
    const [btn] = byRole(tree, 'button');
    expect(touchExtent(btn).height).toBe(48);
    expect(flat(btn).justifyContent).toBe('center');
    expect((touchExtent(btn).height - visible) / 2).toBe(2);
    expect(frameOf(tree).props.drop).toBeUndefined();
    act(() => tree.unmount());
  });

  it("size='lg' 띠 최소 48(웹 .px-btn-lg) → 보이는 52 = 누르는 상자 52(테두리가 상자 안), 글꼴 16", () => {
    const tree = render(<PixelButton size="lg" label="정리하기" onPress={jest.fn()} block />);
    const band = flat(bandOf(tree));
    expect(band).toEqual(expect.objectContaining({ minHeight: 48, paddingVertical: 8 }));
    const visible = band.minHeight + border(tree) * 2;
    expect(visible).toBe(52);
    const [btn] = byRole(tree, 'button');
    expect(touchExtent(btn).height).toBe(52);
    expect(touchExtent(btn).height - visible).toBe(0);
    expect(flat(labelText(tree))).toEqual(expect.objectContaining({ fontSize: 16, lineHeight: 20 }));
    expect(flat(btn).alignSelf).toBe('stretch');
    act(() => tree.unmount());
  });

  it.each([['md', 40, 48], ['lg', 48, 52]])('%s: 아이콘 24가 앞·뒤에 있어도 띠 최소 %i·누르는 %i 그대로(8 + 24 + 8 ≤ 최소 높이)', (size, bandMin, target) => {
    const { View } = require('react-native');
    const icon = (id) => <View testID={id} style={{ width: 24, height: 24 }} />;
    const tree = render(
      <PixelButton size={size} label="만들기" leadingIcon={icon('lead')} icon={icon('trail')} onPress={jest.fn()} />,
    );
    const band = flat(bandOf(tree));
    expect(band.minHeight).toBe(bandMin);
    expect(band.paddingVertical * 2 + 24).toBeLessThanOrEqual(band.minHeight);
    expect(touchExtent(byRole(tree, 'button')[0]).height).toBe(target);
    act(() => tree.unmount());
  });

  it('palette는 채움·글자·테두리·눌림 테두리를 덮어쓰고 크기는 그대로', () => {
    const palette = { fill: '#FFFDF6', ink: '#33271E', frame: '#FFFDF6', pressedFrame: '#F2EBDC' };
    const tree = render(<PixelButton size="lg" palette={palette} label="시작" onPress={jest.fn()} />);
    expect(frameOf(tree).props.color).toBe('#FFFDF6');
    expect(flat(bandOf(tree))).toEqual(expect.objectContaining({ backgroundColor: '#FFFDF6', minHeight: 48 }));
    expect(flat(labelText(tree)).color).toBe('#33271E');
    const pressed = render(byRole(tree, 'button')[0].props.children({ pressed: true }));
    expect(pressed.root.findByType(PixelFrame).props.color).toBe('#F2EBDC');
    act(() => { pressed.unmount(); tree.unmount(); });
  });

  it('leadingIcon은 글자 앞(왼쪽)에, icon은 글자 뒤에 8 간격으로 놓인다', () => {
    const tree = render(
      <PixelButton
        label="Google로 시작하기"
        leadingIcon={<Text testID="lead">G</Text>}
        icon={<Text testID="trail">▶</Text>}
        onPress={jest.fn()}
      />,
    );
    const band = bandOf(tree);
    const order = band.findAll((n) => n.type === Text).map((n) => n.props.testID ?? 'label');
    expect(order).toEqual(['lead', 'label', 'trail']);
    expect(flat(band)).toEqual(expect.objectContaining({ flexDirection: 'row', gap: 8 }));
    act(() => tree.unmount());
  });

  it('labelFont가 있으면 글자 글꼴만 바꾸고, 없으면 둥근모(chrome) 그대로다', () => {
    const plain = render(<PixelButton size="lg" label="시작" onPress={jest.fn()} />);
    expect(flat(labelText(plain)).fontFamily).toBe(mockTheme.fonts.chrome);
    const custom = render(<PixelButton size="lg" label="시작" labelFont={mockTheme.fonts.displayBold} onPress={jest.fn()} />);
    expect(flat(labelText(custom))).toEqual(expect.objectContaining({
      fontFamily: mockTheme.fonts.displayBold, fontSize: 16, lineHeight: 20,
    }));
    act(() => { plain.unmount(); custom.unmount(); });
  });

  it('palette.drop은 채움 밖 아래 받침을 그 색·높이로 그린다', () => {
    const palette = { fill: '#FFFDF6', ink: '#33271E', frame: '#FFFDF6', drop: { color: '#8E2A1F', height: 5 } };
    const tree = render(<PixelButton size="lg" palette={palette} label="시작" onPress={jest.fn()} />);
    expect(frameOf(tree).props.drop).toEqual({ color: '#8E2A1F', height: 5 });
    act(() => tree.unmount());
  });

  it('busyIndicator가 있으면 busy 동안 글자 자리에 그것을 그리고, 단추를 흐리게 하지 않는다', () => {
    const { ActivityIndicator } = require('react-native');
    const tree = render(
      <PixelButton label="시작" busy busyIndicator={<Text testID="dots">...</Text>} onPress={jest.fn()} />,
    );
    const band = bandOf(tree);
    expect(band.findAll((n) => n.props.testID === 'dots')).not.toHaveLength(0);
    expect(band.findAll((n) => n.type === Text && n.props.children === '시작')).toHaveLength(0);
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(flat(frameOf(tree)).opacity).toBe(1);
    const [btn] = byRole(tree, 'button');
    expect(btn.props.onPress).toBeUndefined();
    expect(btn.props.accessibilityState).toEqual({ disabled: true, busy: true });
    act(() => tree.unmount());
  });

  it('secondary는 card 바탕·pxLine 테두리에 아래 4 pxLine 그림자', () => {
    const { colors } = mockTheme;
    const tree = render(<PixelButton secondary label="취소" onPress={jest.fn()} />);
    expect(frameOf(tree).props.drop).toEqual({ color: colors.pxLine, height: 4 });
    expect(frameOf(tree).props.color).toBe(colors.pxLine);
    expect(flat(bandOf(tree)).backgroundColor).toBe(colors.card);
    expect(flat(labelText(tree)).color).toBe(colors.fg);
    act(() => tree.unmount());
  });

  it('dangerText는 card 바탕 + dangerText 글자 + pxLine 테두리(보조 모양, 그림자 4), 누르면 테두리만 fg', () => {
    const { colors } = mockTheme;
    const onPress = jest.fn();
    const tree = render(<PixelButton dangerText label="삭제" onPress={onPress} />);
    expect(flat(bandOf(tree)).backgroundColor).toBe(colors.card);
    expect(flat(labelText(tree)).color).toBe(colors.dangerText);
    expect(frameOf(tree).props.color).toBe(colors.pxLine);
    expect(frameOf(tree).props.drop).toEqual({ color: colors.pxLine, height: 4 });
    const [btn] = byRole(tree, 'button');
    const pressed = render(btn.props.children({ pressed: true }));
    expect(pressed.root.findByType(PixelFrame).props.color).toBe(colors.fg);
    expect(flat(pressed.root.findByType(Text)).color).toBe(colors.dangerText);
    act(() => btn.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => { pressed.unmount(); tree.unmount(); });
  });

  it('확인창 파괴 동작(danger)은 위험색 계단 테두리 그대로, 그림자 없음', () => {
    const { colors } = mockTheme;
    const tree = render(<PixelButton danger label="삭제" onPress={jest.fn()} />);
    expect(frameOf(tree).props.color).toBe(colors.dangerText);
    expect(frameOf(tree).props.drop).toBeUndefined();
    act(() => tree.unmount());
  });
});

describe('TextLink', () => {
  const linkOf = (tree) => byRole(tree, 'button')[0] ?? byRole(tree, 'link')[0];

  it('터치 48×48 이상, Galmuri 14/20 fg 글자, 점선색 2 밑줄, hitSlop 없음', () => {
    const { colors, fonts } = mockTheme;
    const onPress = jest.fn();
    const tree = render(<TextLink label="모두 보기" onPress={onPress} testID="all" />);
    const link = linkOf(tree);
    expect(link.props.testID).toBe('all');
    expect(link.props.accessibilityRole).toBe('button');
    expect(link.props.accessibilityLabel).toBe('모두 보기');
    expect(link.props.hitSlop).toBeUndefined();
    const ext = touchExtent(link);
    expect(ext.height).toBeGreaterThanOrEqual(48);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    expect(flat(link.findByType(Text))).toEqual(expect.objectContaining({
      fontFamily: fonts.display, fontSize: 14, lineHeight: 20, color: colors.fg,
    }));
    expect(flat(host(tree, 'all-underline'))).toEqual(expect.objectContaining({ height: 2, backgroundColor: colors.pxDot }));
    act(() => link.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('danger는 글자·밑줄 모두 dangerText, 누르는 동안 밑줄이 글자색', () => {
    const { colors } = mockTheme;
    const tree = render(<TextLink danger label="삭제" onPress={jest.fn()} testID="del" />);
    expect(flat(tree.root.findByType(Text)).color).toBe(colors.dangerText);
    expect(flat(host(tree, 'del-underline')).backgroundColor).toBe(colors.dangerText);
    act(() => tree.unmount());

    const plain = render(<TextLink label="수정" onPress={jest.fn()} testID="edit" />);
    const pressed = render(linkOf(plain).props.children({ pressed: true }));
    expect(flat(host(pressed, 'edit-underline')).backgroundColor).toBe(colors.fg);
    act(() => { pressed.unmount(); plain.unmount(); });
  });

  it('testID가 없으면 밑줄에도 testID가 없어 한 화면의 여러 링크가 부딪치지 않는다', () => {
    const tree = render(
      <>
        <TextLink label="수정" onPress={jest.fn()} />
        <TextLink label="다시 시도" onPress={jest.fn()} />
      </>,
    );
    const ids = tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID != null).map((n) => n.props.testID);
    expect(ids.filter((id) => id.endsWith('underline'))).toEqual([]);
    act(() => tree.unmount());
  });

  it('disabled면 onPress가 없고 상태를 알린다, 이름·역할·펼침 상태를 넘길 수 있다', () => {
    const onPress = jest.fn();
    const off = render(<TextLink label="지우기" accessibilityLabel="임시저장 지우기" onPress={onPress} disabled />);
    const link = linkOf(off);
    expect(link.props.accessibilityLabel).toBe('임시저장 지우기');
    expect(link.props.onPress).toBeUndefined();
    expect(link.props.accessibilityState).toEqual({ disabled: true });
    act(() => off.unmount());

    const ext = render(<TextLink role="link" label="서비스 이용약관" onPress={jest.fn()} />);
    expect(byRole(ext, 'link')).toHaveLength(1);
    act(() => ext.unmount());

    const more = render(<TextLink label="전체 보기" expanded={false} onPress={jest.fn()} />);
    expect(linkOf(more).props.accessibilityState).toEqual({ disabled: false, expanded: false });
    act(() => more.unmount());
  });
});

describe('PixelTile', () => {
  it("이름·값을 '{name}, {value}'로 읽어 준다, 보조 버튼 모양·최소 96·세로 배치", () => {
    const { colors, fonts } = mockTheme;
    const onPress = jest.fn();
    const tree = render(
      <PixelTile icon={<Text>i</Text>} name="업적" value="3 / 12" onPress={onPress} testID="tile-ach" />,
    );
    const [tile] = byRole(tree, 'button');
    expect(tile.props.accessibilityLabel).toBe('업적, 3 / 12');
    expect(tile.props.testID).toBe('tile-ach');
    const frame = tree.root.findByType(PixelFrame);
    expect(frame.props.color).toBe(colors.pxLine);
    expect(frame.props.drop).toEqual({ color: colors.pxLine, height: 4 });
    expect(flat(frame)).toEqual(expect.objectContaining({
      minHeight: 96, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center',
    }));
    expect(flat(frame).flexDirection ?? 'column').toBe('column');
    const name = tree.root.findAllByType(Text).find((t) => t.props.children === '업적');
    const value = tree.root.findAllByType(Text).find((t) => t.props.children === '3 / 12');
    expect(flat(name)).toEqual(expect.objectContaining({ fontFamily: fonts.displayBold, fontSize: 15, color: colors.fg }));
    expect(flat(value)).toEqual(expect.objectContaining({ fontSize: 13, color: colors.sub }));
    act(() => tile.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('값 글꼴: 기본은 본문, numeric이면 DungGeunMo(시안 my-band-tap-e1 .v / .v.dgm)', () => {
    const { fonts } = mockTheme;
    const valueFont = (el, text) => flat(render(el).root.findAllByType(Text).find((t) => t.props.children === text)).fontFamily;
    expect(valueFont(<PixelTile icon={null} name="통계" value="기록 보기" onPress={jest.fn()} />, '기록 보기')).toBe(fonts.body);
    expect(valueFont(<PixelTile icon={null} name="업적" value="3 / 12" numeric onPress={jest.fn()} />, '3 / 12')).toBe(fonts.chrome);
  });

  it('웹 .px-tile처럼 바깥 여백 2 2 4 — 테두리 2가 상자 밖이라 이웃 타일과 보이는 간격이 gap 그대로', () => {
    const { visibleInset, visibleRowGap } = require('../../../test/frameGap');
    const { View } = require('react-native');
    const tree = render(
      <View>
        <PixelTile icon={null} name="통계" value="기록 보기" onPress={jest.fn()} />
        <PixelTile icon={null} name="업적" value="3 / 12" numeric onPress={jest.fn()} />
      </View>,
    );
    const [a, b] = byRole(tree, 'button');
    expect(visibleRowGap(a, b, 8)).toBe(8);
    expect(visibleInset(a, 'Left')).toBe(0);
    expect(flat(a)).toEqual(expect.objectContaining({ marginTop: 2, marginBottom: 4 }));
    act(() => tree.unmount());
  });
});

describe('PixelSheet', () => {
  // RN은 paddingTop > paddingVertical > padding 순으로 적용한다
  const top = (s) => s.paddingTop ?? s.paddingVertical ?? s.padding;

  it('안쪽 여백은 늘 16 — 시트마다 덮어쓰지 않는다', () => {
    const tree = render(
      <PixelSheet title="스티커" contentPad={20}>
        <Text>내용</Text>
      </PixelSheet>,
    );
    const scroll = flat(host(tree, 'bottom-sheet-scroll-content'));
    expect([scroll.paddingLeft, scroll.paddingRight, top(scroll)]).toEqual([16, 16, 16]);
    act(() => tree.unmount());
  });

  it('contentStyle의 padding도 위·좌우 16을 덮지 못하고, gap 같은 나머지는 그대로 쓴다', () => {
    const tree = render(
      <PixelSheet title="타이머 설정" contentStyle={{ padding: 20, paddingVertical: 24, gap: 8 }}>
        <Text>내용</Text>
      </PixelSheet>,
    );
    const scroll = flat(host(tree, 'bottom-sheet-scroll-content'));
    expect([scroll.paddingLeft, scroll.paddingRight, top(scroll)]).toEqual([16, 16, 16]);
    expect(scroll.gap).toBe(8);
    act(() => tree.unmount());
  });
});
