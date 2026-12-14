const { afterEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { StyleSheet } = require('react-native');
const { act, create } = require('react-test-renderer');

let mockTheme;

jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => mockTheme,
}));

const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { touchExtent } = require('../../../test/touch');
const { default: PixelFrame } = require('../PixelFrame');
const { PixelMeter, scoreToSteps, stepsToScore } = require('../PixelMeter');
const { PixelSwitch } = require('../PixelSwitch');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', highContrast = false) {
  mockTheme = { ...composeTheme(scheme, null, { highContrast }), fonts: resolveFonts(false), scheme };
}
setTheme();

let trees = [];
function render(el) {
  let tree;
  act(() => { tree = create(el); });
  trees.push(tree);
  return tree;
}

afterEach(() => {
  act(() => trees.forEach((t) => t.unmount()));
  trees = [];
  jest.restoreAllMocks();
  setTheme();
});

const flat = (node) => StyleSheet.flatten(typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style) || {};
const host = (tree, id) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
const byRole = (tree, role) => {
  const hit = (n) => n.props.accessibilityRole === role && (role === 'adjustable' ? typeof n.type === 'string' : true);
  return tree.root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
};

describe('PixelSwitch', () => {
  it('role=switch, 48dp 터치 영역, 누르면 onValueChange(!value)', () => {
    const onValueChange = jest.fn();
    const tree = render(<PixelSwitch value={false} onValueChange={onValueChange} accessibilityLabel="알림 받기" />);
    const [sw] = byRole(tree, 'switch');
    expect(sw.props.accessibilityLabel).toBe('알림 받기');
    expect(sw.props.accessibilityState).toEqual({ checked: false, disabled: false });
    const ext = touchExtent(sw);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    expect(ext.height).toBeGreaterThanOrEqual(48);

    act(() => sw.props.onPress());
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it.each(['light', 'dark'])('%s 테마: 켜짐(ON)은 빨강(accentFill)이 아닌 colors.fg 채움 + colors.bg 손잡이', (scheme) => {
    setTheme(scheme);
    const { colors } = mockTheme;

    const on = render(<PixelSwitch value onValueChange={jest.fn()} accessibilityLabel="스위치" />);
    const onTrack = host(on, 'pixel-switch-track');
    const onThumb = host(on, 'pixel-switch-thumb');
    expect(flat(onTrack).backgroundColor).toBe(colors.fg);
    expect(flat(onTrack).backgroundColor).not.toBe(colors.accentFill);
    expect(on.root.findByType(PixelFrame).props.color).toBe(colors.fg);
    expect(flat(onThumb)).toEqual(expect.objectContaining({ left: 24, backgroundColor: colors.bg }));

    const off = render(<PixelSwitch value={false} onValueChange={jest.fn()} accessibilityLabel="스위치" />);
    const offTrack = host(off, 'pixel-switch-track');
    const offThumb = host(off, 'pixel-switch-thumb');
    expect(flat(offTrack).backgroundColor).toBe(colors.card);
    expect(off.root.findByType(PixelFrame).props.color).toBe(colors.pxLine);
    expect(flat(offThumb)).toEqual(expect.objectContaining({ left: 4, backgroundColor: colors.pxLine }));
  });

  it('disabled면 onPress가 없고 투명도 0.5다', () => {
    const onValueChange = jest.fn();
    const tree = render(<PixelSwitch value onValueChange={onValueChange} accessibilityLabel="스위치" disabled />);
    const [sw] = byRole(tree, 'switch');
    expect(sw.props.onPress).toBeUndefined();
    expect(sw.props.accessibilityState).toEqual({ checked: true, disabled: true });
    expect(flat(host(tree, 'pixel-switch-track')).opacity).toBe(0.5);
  });
});

describe('PixelMeter', () => {
  const cells = (tree) => tree.root.findAll((n) => typeof n.type === 'string' && /^meter-cell-\d+$/.test(n.props.testID ?? ''));

  it('scoreToSteps / stepsToScore는 20칸 0.05 단위로 변환하고 범위를 자른다', () => {
    expect(scoreToSteps(0)).toBe(0);
    expect(scoreToSteps(0.5)).toBe(10);
    expect(scoreToSteps(1)).toBe(20);
    expect(scoreToSteps(0.73)).toBe(15);
    expect(scoreToSteps(-0.2)).toBe(0);
    expect(scoreToSteps(1.5)).toBe(20);
    expect(scoreToSteps(NaN)).toBe(0);

    expect(stepsToScore(0)).toBe(0);
    expect(stepsToScore(1)).toBe(0.05);
    expect(stepsToScore(10)).toBe(0.5);
    expect(stepsToScore(20)).toBe(1);
    expect(stepsToScore(25)).toBe(1);
    expect(stepsToScore(-3)).toBe(0);
  });

  it('20칸 5점 단위 조절(−/+ 버튼·TalkBack·막대 터치)과 손잡이 높이 20을 지킨다', () => {
    const onChange = jest.fn();
    const tree = render(<PixelMeter value={0.5} onChange={onChange} accessibilityLabel="중요도" />);

    const allCells = cells(tree);
    expect(allCells).toHaveLength(20);
    expect(allCells.filter((c) => flat(c).backgroundColor === mockTheme.colors.accentFill)).toHaveLength(10);
    expect(allCells.filter((c) => flat(c).backgroundColor === mockTheme.colors.line)).toHaveLength(10);
    // 마지막 켠 칸(index 9)이 손잡이 높이 20, 나머지 12
    expect(flat(allCells[9]).height).toBe(20);
    expect(flat(allCells[8]).height).toBe(12);
    expect(flat(allCells[10]).height).toBe(12);

    const buttons = byRole(tree, 'button');
    const dec = buttons.find((b) => b.props.accessibilityLabel === '중요도 5점 낮추기');
    const inc = buttons.find((b) => b.props.accessibilityLabel === '중요도 5점 높이기');
    act(() => inc.props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(0.55);
    act(() => dec.props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(0.45);

    const [bar] = byRole(tree, 'adjustable');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 50 });
    act(() => bar.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(onChange).toHaveBeenLastCalledWith(0.55);
    act(() => bar.props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
    expect(onChange).toHaveBeenLastCalledWith(0.45);

    // 막대 터치: 폭 200 기준 x=150 -> 15칸(0.75)
    act(() => bar.props.onLayout({ nativeEvent: { layout: { width: 200 } } }));
    act(() => bar.props.onResponderGrant({ nativeEvent: { locationX: 150 } }));
    expect(onChange).toHaveBeenLastCalledWith(0.75);
  });

  it('5점 단위가 아닌 저장값(예: 0.73)은 조작 전까지 onChange를 부르지 않고 반올림 표시한다', () => {
    const onChange = jest.fn();
    const tree = render(<PixelMeter value={0.73} onChange={onChange} accessibilityLabel="중요도" />);

    expect(onChange).not.toHaveBeenCalled();
    const allCells = cells(tree);
    expect(allCells.filter((c) => flat(c).backgroundColor === mockTheme.colors.accentFill)).toHaveLength(15);
    const [bar] = byRole(tree, 'adjustable');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 73 });

    const inc = byRole(tree, 'button').find((b) => b.props.accessibilityLabel === '중요도 5점 높이기');
    act(() => inc.props.onPress());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(0.8);
  });

  it('disabled면 조작을 모두 막는다', () => {
    const onChange = jest.fn();
    const tree = render(<PixelMeter value={0.5} onChange={onChange} disabled />);
    const [bar] = byRole(tree, 'adjustable');
    expect(bar.props.onStartShouldSetResponder()).toBe(false);
    act(() => bar.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    for (const btn of byRole(tree, 'button')) {
      expect(btn.props.accessibilityState.disabled).toBe(true);
      act(() => btn.props.onPress());
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
