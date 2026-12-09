const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Text } = require('react-native');

let mockSession = null;
const mockListeners = new Set();

jest.mock('../store', () => ({
  getSession: () => mockSession,
  subscribe: (fn) => {
    mockListeners.add(fn);
    return () => mockListeners.delete(fn);
  },
}));

const { usePomodoroClock, usePomodoroStripVisible } = require('../useSessionClock');

global.IS_REACT_ACT_ENVIRONMENT = true;

const T0 = new Date(2026, 11, 9, 14, 0, 0).getTime();
const SETTINGS = { focusMin: 25, breakMin: 5, setsTarget: 1, longBreakMin: 15, longBreakEvery: 4 };
const focusLeft = (sec, extra = {}) => ({
  settings: SETTINGS, anchor: T0 - (25 * 60 - sec) * 1000, pausedAt: null,
  taskId: null, taskTitle: null, lastSettled: 0, ...extra,
});
const emit = () => act(() => { mockListeners.forEach((fn) => fn()); });

// 렌더 중 바깥 변수를 다시 대입하면 컴파일러 린트가 막는다 — 배열에 쌓는다
const visibleSeen = [];
function VisibleProbe() {
  const visible = usePomodoroStripVisible();
  visibleSeen.push(visible);
  return React.createElement(Text, null, String(visible));
}
const clockSeen = [];
function ClockProbe() {
  clockSeen.push(usePomodoroClock());
  return null;
}
const last = (list) => list[list.length - 1];

let mounted = [];
function render(el) {
  let tree;
  act(() => { tree = create(el); });
  mounted.push(tree);
  return tree;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(T0);
  mockSession = null;
  mockListeners.clear();
  visibleSeen.length = 0;
  clockSeen.length = 0;
});

afterEach(() => {
  act(() => { for (const t of mounted) t.unmount(); });
  mounted = [];
  jest.useRealTimers();
});

describe('usePomodoroStripVisible', () => {
  it('세션이 없으면 false, 시작을 알리면 true', () => {
    render(React.createElement(VisibleProbe));
    expect(last(visibleSeen)).toBe(false);
    expect(jest.getTimerCount()).toBe(0);

    mockSession = focusLeft(60);
    emit();
    expect(last(visibleSeen)).toBe(true);
  });

  it('앞에서 마지막 페이즈가 끝나면 알림 없이도 false가 되고, 틱 사이에는 다시 그리지 않는다', () => {
    mockSession = focusLeft(3);
    render(React.createElement(VisibleProbe));
    expect(last(visibleSeen)).toBe(true);
    const before = visibleSeen.length;
    act(() => { jest.advanceTimersByTime(2000); });
    expect(last(visibleSeen)).toBe(true);
    expect(visibleSeen.length).toBe(before);

    act(() => { jest.advanceTimersByTime(1000); });
    expect(last(visibleSeen)).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('일시정지 동안은 틱이 없고 계속 보인다, 다시 시작하면 틱이 돈다', () => {
    mockSession = focusLeft(3, { pausedAt: T0 });
    render(React.createElement(VisibleProbe));
    expect(last(visibleSeen)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
    act(() => { jest.advanceTimersByTime(60_000); });
    expect(last(visibleSeen)).toBe(true);

    mockSession = focusLeft(600);
    emit();
    expect(last(visibleSeen)).toBe(true);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('리셋으로 세션이 사라지면 false', () => {
    mockSession = focusLeft(600);
    render(React.createElement(VisibleProbe));
    mockSession = null;
    emit();
    expect(last(visibleSeen)).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('공유 1초 타이머', () => {
  it('소비자가 셋이어도 타이머는 하나, 모두 빠지면 0', () => {
    mockSession = focusLeft(600);
    const tree = render(React.createElement(React.Fragment, null,
      React.createElement(VisibleProbe),
      React.createElement(ClockProbe),
      React.createElement(VisibleProbe)));
    expect(jest.getTimerCount()).toBe(1);
    expect(mockListeners.size).toBe(1);

    act(() => { jest.advanceTimersByTime(1000); });
    expect(last(clockSeen).now).toBe(T0 + 1000);
    expect(jest.getTimerCount()).toBe(1);

    act(() => tree.unmount());
    mounted = mounted.filter((t) => t !== tree);
    expect(jest.getTimerCount()).toBe(0);
    expect(mockListeners.size).toBe(0);
  });

  it('세션이 끝나는 틱에서 모든 소비자가 같은 시각을 본다', () => {
    mockSession = focusLeft(2);
    const seenInRender = [];
    function Both() {
      const clock = usePomodoroClock();
      const visible = usePomodoroStripVisible();
      seenInRender.push([clock.now, visible]);
      return null;
    }
    render(React.createElement(Both));
    act(() => { jest.advanceTimersByTime(2000); });
    expect(last(seenInRender)).toEqual([T0 + 2000, false]);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('usePomodoroClock', () => {
  it('도는 동안 1초마다 now가 바뀌고, 알림이 오면 새 세션을 읽는다', () => {
    mockSession = focusLeft(600);
    render(React.createElement(ClockProbe));
    expect(last(clockSeen)).toEqual({ session: mockSession, now: T0 });
    act(() => { jest.advanceTimersByTime(1000); });
    expect(last(clockSeen).now).toBe(T0 + 1000);

    const paused = focusLeft(600, { pausedAt: T0 + 1000 });
    mockSession = paused;
    emit();
    expect(last(clockSeen).session).toBe(paused);
    expect(jest.getTimerCount()).toBe(0);
    act(() => { jest.advanceTimersByTime(5000); });
    expect(last(clockSeen).now).toBe(T0 + 1000);
  });

  it('DONE이 되면 틱을 멈춘다', () => {
    mockSession = focusLeft(2);
    render(React.createElement(ClockProbe));
    act(() => { jest.advanceTimersByTime(2000); });
    expect(last(clockSeen).now).toBe(T0 + 2000);
    expect(jest.getTimerCount()).toBe(0);
  });
});
