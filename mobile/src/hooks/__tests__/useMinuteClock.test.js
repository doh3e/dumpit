const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Text } = require('react-native');
const { useMinuteClock } = require('../useMinuteClock');

global.IS_REACT_ACT_ENVIRONMENT = true;

const seen = [];
function Probe() {
  const now = useMinuteClock();
  seen.push(now.getTime());
  return React.createElement(Text, null, String(now.getTime()));
}

describe('useMinuteClock', () => {
  beforeEach(() => {
    seen.length = 0;
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 9, 14, 0, 40));
  });
  afterEach(() => jest.useRealTimers());

  it('다음 분 경계에서 한 번 갱신한다', async () => {
    let tree;
    await act(async () => { tree = create(React.createElement(Probe)); });
    const first = seen[seen.length - 1];
    await act(async () => { jest.advanceTimersByTime(19_000); });
    expect(seen[seen.length - 1]).toBe(first);
    await act(async () => { jest.advanceTimersByTime(1_000); });
    const second = seen[seen.length - 1];
    expect(new Date(second).getMinutes()).toBe(1);
    expect(new Date(second).getSeconds()).toBe(0);
    await act(async () => { tree.unmount(); });
  });

  it('언마운트 뒤에는 갱신하지 않는다', async () => {
    let tree;
    await act(async () => { tree = create(React.createElement(Probe)); });
    await act(async () => { tree.unmount(); });
    const count = seen.length;
    await act(async () => { jest.advanceTimersByTime(180_000); });
    expect(seen.length).toBe(count);
  });
});
