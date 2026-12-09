const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { AccessibilityInfo, Text } = require('react-native');
const { useReduceMotion, useScreenReader } = require('../useAccessibilityFlag');

global.IS_REACT_ACT_ENVIRONMENT = true;

function probe(hook) {
  const seen = [];
  function Probe() {
    const value = hook();
    seen.push(value);
    return React.createElement(Text, null, String(value));
  }
  return { Probe, seen };
}

const cases = [
  ['useReduceMotion', useReduceMotion, 'isReduceMotionEnabled', 'reduceMotionChanged'],
  ['useScreenReader', useScreenReader, 'isScreenReaderEnabled', 'screenReaderChanged'],
];

describe.each(cases)('%s', (_name, hook, query, eventName) => {
  let handlers;
  let removes;

  beforeEach(() => {
    handlers = [];
    removes = [];
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((name, handler) => {
      const remove = jest.fn();
      handlers.push({ name, handler });
      removes.push(remove);
      return { remove };
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('처음 조회 값을 쓰고 변경 이벤트를 따른다', async () => {
    jest.spyOn(AccessibilityInfo, query).mockResolvedValue(true);
    const { Probe, seen } = probe(hook);
    let tree;
    await act(async () => { tree = create(React.createElement(Probe)); });
    expect(seen.at(-1)).toBe(true);
    expect(handlers.map((h) => h.name)).toEqual([eventName]);

    await act(async () => { handlers[0].handler(false); });
    expect(seen.at(-1)).toBe(false);

    await act(async () => tree.unmount());
    expect(removes[0]).toHaveBeenCalledTimes(1);
  });

  it('늦게 온 첫 조회가 먼저 온 변경 이벤트를 덮어쓰지 않는다', async () => {
    let resolveQuery;
    jest.spyOn(AccessibilityInfo, query).mockReturnValue(new Promise((resolve) => { resolveQuery = resolve; }));
    const { Probe, seen } = probe(hook);
    let tree;
    await act(async () => { tree = create(React.createElement(Probe)); });
    await act(async () => { handlers[0].handler(true); });
    await act(async () => { resolveQuery(false); });
    expect(seen.at(-1)).toBe(true);
    await act(async () => tree.unmount());
  });

  it('조회가 실패하면 false로 둔다', async () => {
    jest.spyOn(AccessibilityInfo, query).mockRejectedValue(new Error('no service'));
    const { Probe, seen } = probe(hook);
    let tree;
    await act(async () => { tree = create(React.createElement(Probe)); });
    expect(seen.at(-1)).toBe(false);
    await act(async () => tree.unmount());
  });
});
