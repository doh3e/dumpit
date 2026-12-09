import { createElement } from 'react';
import { BackHandler, type HardwareBackPressEvent } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { openEdge, useSheetFocus } from '../useSheetFocus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('openEdge', () => {
  it('닫힘→열림만 open, 열림 중 스냅 변경은 무시', () => {
    expect(openEdge(false, 0)).toBe('open');
    expect(openEdge(true, 1)).toBeNull();
    expect(openEdge(true, -1)).toBe('close');
    expect(openEdge(false, -1)).toBeNull();
  });
});

describe('useSheetFocus — 하드웨어 뒤로가기', () => {
  let handlers: ((event: HardwareBackPressEvent) => boolean | null | undefined)[];
  const press = (i: number) => handlers[i]({} as HardwareBackPressEvent);
  let remove: jest.Mock;

  beforeEach(() => {
    handlers = [];
    remove = jest.fn();
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      expect(event).toBe('hardwareBackPress');
      handlers.push(handler);
      return { remove };
    });
  });

  afterEach(() => jest.restoreAllMocks());

  function mount(dismiss?: () => void) {
    let onChange: (index: number) => void = () => {};
    function Probe({ close }: { close?: () => void }) {
      onChange = useSheetFocus(close).onChange;
      return null;
    }
    let tree!: ReactTestRenderer;
    act(() => { tree = create(createElement(Probe, { close: dismiss })); });
    return {
      tree,
      change: (index: number) => act(() => onChange(index)),
      rerender: (close?: () => void) => act(() => tree.update(createElement(Probe, { close }))),
    };
  }

  it('열린 동안만 구독하고, 뒤로가기는 시트를 닫고 이벤트를 먹는다', () => {
    const dismiss = jest.fn();
    const sheet = mount(dismiss);
    expect(handlers).toHaveLength(0);

    sheet.change(0);
    expect(handlers).toHaveLength(1);
    sheet.change(1);
    expect(handlers).toHaveLength(1);
    expect(press(0)).toBe(true);
    expect(dismiss).toHaveBeenCalledTimes(1);

    sheet.change(-1);
    expect(remove).toHaveBeenCalledTimes(1);
    sheet.change(0);
    expect(handlers).toHaveLength(2);
    act(() => sheet.tree.unmount());
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('최신 dismiss를 부른다', () => {
    const first = jest.fn();
    const latest = jest.fn();
    const sheet = mount(first);
    sheet.change(0);
    sheet.rerender(latest);
    press(0);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    act(() => sheet.tree.unmount());
  });

  it('dismiss를 넘기지 않으면 뒤로가기를 가로채지 않는다', () => {
    const sheet = mount();
    sheet.change(0);
    expect(handlers).toHaveLength(0);
    act(() => sheet.tree.unmount());
  });
});
