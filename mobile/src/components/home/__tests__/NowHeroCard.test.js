const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { AccessibilityInfo, StyleSheet, Text } = require('react-native');

let mockTheme;
let mockWindow = { width: 360, height: 780, scale: 1, fontScale: 1 };
const mockAnnounce = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { HOME } = require('../../../layout/homeMetrics');
const { touchExtent } = require('../../../test/touch');
const { default: PixelFrame } = require('../../common/PixelFrame');
const { NowHeroCard } = require('../NowHeroCard');
const { UndoToast } = require('../UndoToast');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

function task(overrides = {}) {
  return {
    taskId: 'task-1',
    parentTaskId: null,
    title: '발표 자료 최종 검토',
    description: '자료 마지막 장 확인',
    status: 'TODO',
    category: 'WORK',
    aiPriorityScore: 0.7,
    userPriorityScore: null,
    effectivePriority: 0.7,
    deadline: '2026-12-09T14:00:00',
    estimatedMinutes: 30,
    startTime: null,
    endTime: null,
    isLocked: false,
    routineId: null,
    routineScheduledDate: null,
    syncSource: 'LOCAL',
    createdAt: '2026-12-09T09:00:00',
    completedAt: null,
    stickerCode: null,
    coinsGranted: 0,
    ...overrides,
  };
}

function heroProps(overrides = {}) {
  return {
    state: 'task',
    task: task(),
    dueText: '14:00',
    overdue: false,
    description: '자료 마지막 장 확인',
    nextText: '다음은 18:00 운동',
    onComplete: jest.fn(() => Promise.resolve()),
    ...overrides,
  };
}

async function render(element, options) {
  let tree;
  await act(async () => { tree = create(element, options); });
  return tree;
}

const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const textOf = (tree, value) => tree.root.find((n) => n.type === Text && n.props.children === value);
const textsOf = (tree) => tree.root.findAllByType(Text).map((n) => n.props.children);
const isCheck = (n) => n.props.accessibilityRole === 'button'
  && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('완료하기');
// Pressable은 memo라 타입으로 못 찾는다. 같은 role을 가진 조상-자손 중 가장 바깥(Pressable)만 고른다.
const checkButtons = (tree) => tree.root.findAll((n) => isCheck(n) && !(n.parent && isCheck(n.parent)));
const checkButton = (tree) => {
  const found = checkButtons(tree);
  expect(found).toHaveLength(1);
  return found[0];
};
const group = (tree) => tree.root.find(
  (n) => typeof n.type === 'string' && n.props.accessible === true
    && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('지금 할 일'),
);
const pressEvent = { nativeEvent: { pageX: 300, pageY: 160 } };

beforeEach(() => {
  setTheme();
  mockWindow = { width: 360, height: 780, scale: 1, fontScale: 1 };
  mockAnnounce.mockClear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  // RN jest 설정이 이미 jest.fn으로 둔 함수라 spyOn이 같은 목을 돌려준다 — 호출 기록이 테스트 사이에 쌓이지 않게 비운다
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
});

// 타이머 스파이가 가짜 타이머를 감싸므로 스파이를 먼저 걷어 낸 뒤 진짜 타이머로 돌린다.
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
});

// RN·React 스케줄러도 가짜 타이머를 쓰므로 전체 개수 대신 550ms 붙잡기 타이머만 본다. 가짜 타이머를 켠 뒤 부른다.
function trackHold() {
  const set = jest.spyOn(global, 'setTimeout');
  const clear = jest.spyOn(global, 'clearTimeout');
  const scheduled = () => set.mock.calls
    .map((call, i) => ({ delay: call[1], id: set.mock.results[i].value }))
    .filter((t) => t.delay === 550);
  return { scheduled, cleared: (id) => clear.mock.calls.some((call) => call[0] === id) };
}

describe('NowHeroCard', () => {
  it('task: 라벨·제목 2줄 제한·마감(warnText)·설명 한 줄·완료하기', async () => {
    const props = heroProps();
    const tree = await render(<NowHeroCard {...props} />);
    const { colors, fonts } = mockTheme;

    expect(flat(textOf(tree, '지금 할 일'))).toEqual(expect.objectContaining({
      fontFamily: fonts.displayBold, fontSize: 12.5, lineHeight: HOME.heroLabelLine, color: colors.accentText,
    }));
    const title = textOf(tree, props.task.title);
    expect(title.props.numberOfLines).toBe(2);
    expect(flat(title)).toEqual(expect.objectContaining({
      fontFamily: fonts.displayBold, fontSize: 20, lineHeight: HOME.heroTitleLine, marginTop: 4, color: colors.fg,
    }));
    expect(flat(title).textDecorationLine ?? 'none').toBe('none');
    expect(flat(textOf(tree, '14:00 마감'))).toEqual(expect.objectContaining({
      fontFamily: fonts.chrome, fontSize: 14, lineHeight: HOME.heroDueLine, marginTop: 4, color: colors.warnText,
    }));
    const desc = textOf(tree, '자료 마지막 장 확인');
    expect(desc.props.numberOfLines).toBe(1);
    expect(flat(desc)).toEqual(expect.objectContaining({
      fontFamily: fonts.body, fontSize: 12.5, lineHeight: HOME.heroDescLine, marginTop: 4, color: colors.sub,
    }));

    const button = checkButton(tree);
    expect(button.props.accessibilityLabel).toBe(`완료하기 ${props.task.title}`);
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ checked: false, disabled: false }));
    expect(textsOf(tree).filter((t) => t === '완료하기')).toHaveLength(1);
    expect(flat(textOf(tree, '완료하기'))).toEqual(expect.objectContaining({
      fontFamily: fonts.displayBold, fontSize: 12, lineHeight: 18, color: colors.accentText,
    }));
    expect(flat(tree.root.find((n) => typeof n.type === 'string' && n.props.testID === 'big-check-box')).width).toBe(44);

    expect(group(tree).props.accessibilityLabel).toBe(`지금 할 일, ${props.task.title}, 14:00 마감, 자료 마지막 장 확인`);
    expect(textsOf(tree).join('')).not.toMatch(/!/);
    await act(async () => tree.unmount());
  });

  it('마감이 지나면 마감 지남을 dangerText로', async () => {
    const tree = await render(<NowHeroCard {...heroProps({ dueText: '09:00', overdue: true })} />);
    expect(flat(textOf(tree, '09:00 마감 지남')).color).toBe(mockTheme.colors.dangerText);
    expect(textsOf(tree)).not.toContain('09:00 마감');
    expect(group(tree).props.accessibilityLabel).toBe('지금 할 일, 발표 자료 최종 검토, 09:00 마감 지남, 자료 마지막 장 확인');
    await act(async () => tree.unmount());
  });

  it('완료를 누르면 체크를 보이고 onComplete를 한 번만 부르며 550ms 뒤 놓는다', async () => {
    jest.useFakeTimers();
    let resolveComplete;
    const onComplete = jest.fn(() => new Promise((resolve) => { resolveComplete = resolve; }));
    const props = heroProps({ onComplete });
    const tree = await render(<NowHeroCard {...props} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(props.task, { x: 300, y: 160 });
    expect(checkButton(tree).props.accessibilityState.checked).toBe(true);
    const title = flat(textOf(tree, props.task.title));
    expect(title.textDecorationLine).toBe('line-through');
    expect(title.color).toBe(mockTheme.colors.sub);

    await act(async () => { resolveComplete(); });
    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(onComplete).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(549); });
    expect(checkButton(tree).props.accessibilityState.checked).toBe(true);
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(checkButton(tree).props.accessibilityState.checked).toBe(false);
    expect(flat(textOf(tree, props.task.title)).textDecorationLine ?? 'none').toBe('none');

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(onComplete).toHaveBeenCalledTimes(2);
    await act(async () => tree.unmount());
  });

  it('550ms 붙잡는 중에 사라지면 놓기 타이머를 지운다', async () => {
    jest.useFakeTimers();
    const holds = trackHold();
    const tree = await render(<NowHeroCard {...heroProps()} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(holds.scheduled()).toHaveLength(1);
    const [{ id }] = holds.scheduled();
    expect(holds.cleared(id)).toBe(false);
    await act(async () => tree.unmount());
    expect(holds.cleared(id)).toBe(true);
  });

  it('붙잡은 동안 props.task가 바뀌어도 누른 태스크를 그린다', async () => {
    jest.useFakeTimers();
    const first = task();
    const next = task({ taskId: 'task-2', title: '운동 가기', description: null });
    const onComplete = jest.fn(() => Promise.resolve());
    const tree = await render(<NowHeroCard {...heroProps({ task: first, onComplete })} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => {
      tree.update(<NowHeroCard {...heroProps({ task: next, dueText: '18:00', description: null, onComplete })} />);
    });
    expect(textsOf(tree)).toContain(first.title);
    expect(textsOf(tree)).toContain('14:00 마감');
    expect(textsOf(tree)).not.toContain(next.title);
    expect(checkButton(tree).props.accessibilityLabel).toBe(`완료하기 ${first.title}`);

    await act(async () => { jest.advanceTimersByTime(550); });
    expect(textsOf(tree)).toContain(next.title);
    expect(textsOf(tree)).not.toContain(first.title);
    expect(checkButton(tree).props.accessibilityState.checked).toBe(false);
    expect(flat(textOf(tree, next.title)).textDecorationLine ?? 'none').toBe('none');
    await act(async () => tree.unmount());
  });

  it('OS 동작 줄이기면 기다리지 않는다', async () => {
    jest.useFakeTimers();
    const holds = trackHold();
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    const props = heroProps();
    const tree = await render(<NowHeroCard {...props} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(props.onComplete).toHaveBeenCalledTimes(1);
    expect(checkButton(tree).props.accessibilityState.checked).toBe(false);
    expect(holds.scheduled()).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  it('onComplete가 거부되면 바로 놓는다', async () => {
    jest.useFakeTimers();
    const holds = trackHold();
    const onComplete = jest.fn(() => Promise.reject(new Error('network')));
    const tree = await render(<NowHeroCard {...heroProps({ onComplete })} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(checkButton(tree).props.accessibilityState.checked).toBe(false);
    expect(holds.scheduled()).toHaveLength(0);
    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    expect(onComplete).toHaveBeenCalledTimes(2);
    await act(async () => tree.unmount());
  });

  it('붙잡은 채 사라지면 상태를 바꾸지 않고 타이머를 남기지 않는다', async () => {
    jest.useFakeTimers();
    const holds = trackHold();
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    let resolveComplete;
    const onComplete = jest.fn(() => new Promise((resolve) => { resolveComplete = resolve; }));
    const tree = await render(<NowHeroCard {...heroProps({ onComplete })} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => tree.unmount());
    await act(async () => { resolveComplete(); });
    expect(holds.scheduled()).toHaveLength(0);
    expect(error).not.toHaveBeenCalled();
  });

  it('done: 완주 그림·문구·다음 줄 / empty: 비활성 체크·문구', async () => {
    let tree = await render(<NowHeroCard {...heroProps({ state: 'done', task: null, dueText: null, description: null })} />);
    expect(checkButtons(tree)).toHaveLength(0);
    const art = tree.root.findByType('Svg');
    expect(art.props.accessibilityElementsHidden).toBe(true);
    expect(art.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(textsOf(tree)).toEqual(['지금 할 일', '오늘 할 일을 다 끝냈어요', '다음은 18:00 운동']);
    expect(group(tree).props.accessibilityLabel).toBe('지금 할 일, 오늘 할 일을 다 끝냈어요, 다음은 18:00 운동');
    await act(async () => tree.unmount());

    tree = await render(
      <NowHeroCard {...heroProps({ state: 'empty', task: null, dueText: null, description: null, nextText: '남은 할 일이 없어요' })} />,
    );
    const button = checkButton(tree);
    expect(button.props.accessibilityLabel).toBe('완료하기');
    expect(button.props.accessibilityState.disabled).toBe(true);
    expect(button.props.onPress).toBeUndefined();
    expect(textsOf(tree)).toEqual(['지금 할 일', '지금 할 일이 없어요', '남은 할 일이 없어요', '완료하기']);
    expect(textsOf(tree).join('')).not.toMatch(/!/);
    await act(async () => tree.unmount());
  });

  it('마지막 일을 끝내 완주로 바뀌면 놓은 뒤 글자 묶음으로 초점을 옮긴다', async () => {
    jest.useFakeTimers();
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    const onComplete = jest.fn(() => Promise.resolve());
    const tree = await render(<NowHeroCard {...heroProps({ onComplete })} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => {
      tree.update(<NowHeroCard {...heroProps({ state: 'done', task: null, dueText: null, description: null, onComplete })} />);
    });
    expect(send.mock.calls).toHaveLength(0);
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(send.mock.calls).toHaveLength(1);
    const [target, eventType] = send.mock.calls[0];
    expect(eventType).toBe('focus');
    // jest의 View 목은 클래스 인스턴스를 ref로 준다 — 그 props로 글자 묶음인지 확인한다.
    expect(target.props.accessible).toBe(true);
    expect(target.props.accessibilityLabel).toBe('지금 할 일, 오늘 할 일을 다 끝냈어요, 다음은 18:00 운동');
    await act(async () => tree.unmount());
  });

  it('놓은 뒤 onReleased를 부른다 — 완주로 바뀌면 초점을 먼저 옮기고 부른다', async () => {
    jest.useFakeTimers();
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    const onReleased = jest.fn();
    const onComplete = jest.fn(() => Promise.resolve());
    const done = heroProps({ state: 'done', task: null, dueText: null, description: null, onComplete, onReleased });
    const tree = await render(<NowHeroCard {...heroProps({ onComplete, onReleased })} />);

    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => { tree.update(<NowHeroCard {...done} />); });
    await act(async () => { jest.advanceTimersByTime(549); });
    expect(onReleased).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(onReleased).toHaveBeenCalledTimes(1);
    expect(send.mock.invocationCallOrder[0]).toBeLessThan(onReleased.mock.invocationCallOrder[0]);

    await act(async () => { tree.update(<NowHeroCard {...done} nextText="남은 할 일이 없어요" />); });
    expect(onReleased).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('다음 일로 넘어가면 초점은 두고 onReleased만, 거부되어도 바로 부른다', async () => {
    jest.useFakeTimers();
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    const onReleased = jest.fn();
    const tree = await render(<NowHeroCard {...heroProps({ onReleased })} />);
    await act(async () => { checkButton(tree).props.onPress(pressEvent); });
    await act(async () => { jest.advanceTimersByTime(550); });
    expect(onReleased).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    await act(async () => tree.unmount());

    const rejected = await render(
      <NowHeroCard {...heroProps({ onReleased, onComplete: jest.fn(() => Promise.reject(new Error('network'))) })} />,
    );
    await act(async () => { checkButton(rejected).props.onPress(pressEvent); });
    expect(onReleased).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
    await act(async () => rejected.unmount());
  });

  it('focusRequest가 바뀔 때마다 체크 버튼으로, 체크가 없으면 글자 묶음으로 초점을 옮긴다', async () => {
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    const props = heroProps();
    const tree = await render(<NowHeroCard {...props} focusRequest={0} />);
    expect(send).not.toHaveBeenCalled();

    await act(async () => { tree.update(<NowHeroCard {...props} focusRequest={1} />); });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe('focus');
    expect(send.mock.calls[0][0].props.accessibilityLabel).toBe(`완료하기 ${props.task.title}`);

    await act(async () => { tree.update(<NowHeroCard {...props} nextText="다른 다음 줄" focusRequest={1} />); });
    expect(send).toHaveBeenCalledTimes(1);

    const done = heroProps({ state: 'done', task: null, dueText: null, description: null });
    await act(async () => { tree.update(<NowHeroCard {...done} focusRequest={2} />); });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].props.accessibilityLabel).toBe('지금 할 일, 오늘 할 일을 다 끝냈어요, 다음은 18:00 운동');
    await act(async () => tree.unmount());
  });

  it('onUndo가 있는 동안(되돌리기 알림이 떠 있음) 글자 묶음에 "되돌리기" 접근성 동작, 없으면 동작도 없다', async () => {
    const onUndo = jest.fn();
    const tree = await render(<NowHeroCard {...heroProps({ onUndo })} />);
    expect(group(tree).props.accessibilityActions).toEqual([{ name: 'undo', label: '되돌리기' }]);
    act(() => group(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
    expect(onUndo).not.toHaveBeenCalled();
    act(() => group(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'undo' } }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    // 완주 그림으로 바뀌어도(초점이 글자 묶음으로 온다) 같은 동작
    const done = heroProps({ state: 'done', task: null, dueText: null, description: null, onUndo });
    await act(async () => { tree.update(<NowHeroCard {...done} />); });
    expect(group(tree).props.accessibilityActions).toEqual([{ name: 'undo', label: '되돌리기' }]);

    await act(async () => { tree.update(<NowHeroCard {...heroProps()} />); });
    expect(group(tree).props.accessibilityActions).toBeUndefined();
    expect(group(tree).props.onAccessibilityAction).toBeUndefined();
    await act(async () => tree.unmount());
  });

  it('설명이 없으면 설명 줄이 없다', async () => {
    const tree = await render(<NowHeroCard {...heroProps({ description: null, dueText: null })} />);
    expect(textsOf(tree)).toEqual(['지금 할 일', '발표 자료 최종 검토', '완료하기']);
    expect(tree.root.findAllByType(Text).filter((n) => flat(n).fontFamily === mockTheme.fonts.body)).toHaveLength(0);
    expect(group(tree).props.accessibilityLabel).toBe('지금 할 일, 발표 자료 최종 검토');
    await act(async () => tree.unmount());
  });

  it('상자는 pxLine 계단 테두리 하나, 둥근 모서리 없음', async () => {
    const tree = await render(<NowHeroCard {...heroProps()} />);
    const frames = tree.root.findAllByType(PixelFrame).filter((n) => n.props.color === mockTheme.colors.pxLine);
    expect(frames).toHaveLength(1);
    expect(frames[0].props.testID).toBe('home-hero');
    expect(flat(frames[0])).toEqual(expect.objectContaining({
      backgroundColor: mockTheme.colors.card,
      paddingTop: 12, paddingRight: 12, paddingBottom: 12, paddingLeft: 14,
      flexDirection: 'row', columnGap: 10,
    }));
    expect(flat(group(tree))).toEqual(expect.objectContaining({ flex: 1, minWidth: 0 }));
    for (const node of tree.root.findAll((n) => typeof n.type === 'string')) {
      const style = flat(node);
      expect(style.borderRadius ?? 0).toBe(0);
      expect(style.elevation ?? 0).toBe(0);
      expect(style.shadowOpacity ?? 0).toBe(0);
      expect(style.boxShadow ?? 'none').toBe('none');
    }
    await act(async () => tree.unmount());
  });

  it.each(['light', 'dark'])('%s 기본·고대비와 배경 스킨에서 히어로 글자가 card 위 4.5:1을 지킨다', async (scheme) => {
    for (const skin of [null, ...Object.keys(BG_SKINS)]) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, skin ? { BACKGROUND: `bg.${skin}` } : null, highContrast);
        const { colors } = mockTheme;
        for (const color of [colors.fg, colors.accentText, colors.warnText, colors.dangerText, colors.sub]) {
          expect(contrastRatio(color, colors.card)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe('UndoToast', () => {
  beforeEach(() => jest.useFakeTimers());

  const toastOf = (tree) => tree.root.find((n) => typeof n.type === 'string' && n.props.testID === 'undo-toast');
  const undoButton = (tree) => tree.root.find(
    (n) => typeof n.type !== 'string' && n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '되돌리기',
  );

  it('되돌리기 → onUndo(누른 자리)·onClose, 타이머는 지운다', async () => {
    const onUndo = jest.fn();
    const onClose = jest.fn();
    const tree = await render(<UndoToast message="발표 자료 최종 검토 완료" onUndo={onUndo} onClose={onClose} />);
    await act(async () => { undoButton(tree).props.onPress({ nativeEvent: { pageX: 280, pageY: 700 } }); });
    expect(onUndo).toHaveBeenCalledWith({ x: 280, y: 700 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onUndo.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0]);
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('4초 뒤 onClose, 다시 그려도 타이머를 다시 세지 않고 최신 onClose를 부른다', async () => {
    const first = jest.fn();
    const latest = jest.fn();
    const tree = await render(<UndoToast message="완료" onUndo={jest.fn()} onClose={first} />);
    await act(async () => { jest.advanceTimersByTime(2000); });
    await act(async () => { tree.update(<UndoToast message="완료" onUndo={jest.fn()} onClose={latest} />); });
    await act(async () => { jest.advanceTimersByTime(1999); });
    expect(first).not.toHaveBeenCalled();
    expect(latest).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('message가 바뀌면 다시 세고 다시 알린다', async () => {
    const onClose = jest.fn();
    const tree = await render(<UndoToast message="첫 일 완료" onUndo={jest.fn()} onClose={onClose} />);
    expect(mockAnnounce).toHaveBeenCalledTimes(1);
    expect(mockAnnounce).toHaveBeenCalledWith('첫 일 완료');
    await act(async () => { jest.advanceTimersByTime(3000); });
    await act(async () => { tree.update(<UndoToast message="둘째 일 완료" onUndo={jest.fn()} onClose={onClose} />); });
    expect(mockAnnounce).toHaveBeenCalledTimes(2);
    expect(mockAnnounce).toHaveBeenLastCalledWith('둘째 일 완료');
    await act(async () => { jest.advanceTimersByTime(3999); });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('live={false}면 스스로 알리지 않는다(부모가 순서를 정해 알린다)', async () => {
    const tree = await render(<UndoToast live={false} message="첫 일 완료" onUndo={jest.fn()} onClose={jest.fn()} />);
    await act(async () => { tree.update(<UndoToast live={false} message="둘째 일 완료" onUndo={jest.fn()} onClose={jest.fn()} />); });
    expect(mockAnnounce).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  it('화면 읽기 프로그램이 켜져 있으면 10초 동안 둔다', async () => {
    AccessibilityInfo.isScreenReaderEnabled.mockResolvedValue(true);
    const onClose = jest.fn();
    const tree = await render(<UndoToast message="완료" onUndo={jest.fn()} onClose={onClose} />);
    await act(async () => { jest.advanceTimersByTime(9999); });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('사라지면 onClose를 부르지 않는다', async () => {
    const onClose = jest.fn();
    const tree = await render(<UndoToast message="완료" onUndo={jest.fn()} onClose={onClose} />);
    await act(async () => tree.unmount());
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('fg 바탕·bg 글자, 아래 14 가운데, 화면폭 − 32, 되돌리기 터치 48 이상·밑줄', async () => {
    const tree = await render(<UndoToast message="발표 자료 최종 검토 완료" onUndo={jest.fn()} onClose={jest.fn()} />);
    const { colors, fonts } = mockTheme;
    const toast = flat(toastOf(tree));
    expect(toast).toEqual(expect.objectContaining({
      position: 'absolute', bottom: 14, alignSelf: 'center', maxWidth: 360 - 32,
      backgroundColor: colors.fg, flexDirection: 'row', alignItems: 'center', columnGap: 14, paddingHorizontal: 14,
    }));
    expect(toast.borderRadius ?? 0).toBe(0);
    const message = textOf(tree, '발표 자료 최종 검토 완료');
    expect(message.props.numberOfLines).toBe(1);
    expect(flat(message)).toEqual(expect.objectContaining({
      fontFamily: fonts.display, fontSize: 13, lineHeight: 19, color: colors.bg, paddingVertical: 8,
    }));
    expect(flat(textOf(tree, '되돌리기'))).toEqual(expect.objectContaining({
      fontFamily: fonts.displayBold, fontSize: 13, lineHeight: 19, color: colors.bg, textDecorationLine: 'underline',
    }));
    expect(contrastRatio(colors.bg, colors.fg)).toBeGreaterThanOrEqual(4.5);

    const button = undoButton(tree);
    expect(touchExtent(button).height).toBeGreaterThanOrEqual(48);
    expect(touchExtent(button).width).toBeGreaterThanOrEqual(48);
    let parent = button.parent;
    while (parent) {
      expect(flat(parent).overflow ?? 'visible').not.toBe('hidden');
      parent = parent.parent;
    }
    await act(async () => tree.unmount());
  });
});
