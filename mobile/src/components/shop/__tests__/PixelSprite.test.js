import React from 'react';
import { act, create } from 'react-test-renderer';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { PixelSprite } from '../PixelSprite';

const whale = { name: '우주 고래', img: 101, frames: 8, fps: 5 };
let motionChanged;
let removeListener;
let trees;

async function render(sprite = whale, size = 44) {
  let tree;
  await act(async () => { tree = create(<PixelSprite sprite={sprite} size={size} />); });
  trees.push(tree);
  return tree;
}

function strip(tree) {
  return StyleSheet.flatten(tree.root.findByType(Image).props.style);
}

function clip(tree) {
  return tree.root.findAllByType(View)
    .map((node) => StyleSheet.flatten(node.props.style))
    .find((style) => style.overflow === 'hidden');
}

function translation(tree) {
  return strip(tree).transform?.find((value) => 'translateX' in value)?.translateX || 0;
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
  trees = [];
  removeListener = jest.fn();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'reduceMotionChanged') motionChanged = listener;
    return { remove: removeListener };
  });
});

afterEach(() => {
  act(() => trees.forEach((tree) => tree.unmount()));
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('PixelSprite 프레임', () => {
  it.each([2, 3, 4, 5, 8, 10])('%s프레임은 마지막 칸 이후 0번으로 돌아온다', async (frames) => {
    const tree = await render({ ...whale, frames }, 96);
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime((frames - 1) * 200));
    expect(translation(tree)).toBe(-(frames - 1) * 96);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(0);
  });

  it('같은 프레임 수의 이미지로 교체해도 첫 칸부터 재생한다', async () => {
    const tree = await render();
    act(() => jest.advanceTimersByTime(600));
    expect(translation(tree)).toBe(-132);
    await act(async () => { tree.update(<PixelSprite sprite={{ ...whale, img: 103 }} size={44} />); });
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-44);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('프레임 수가 줄어드는 교체도 이전 마지막 칸을 표시하지 않는다', async () => {
    const tree = await render();
    act(() => jest.advanceTimersByTime(1400));
    await act(async () => { tree.update(<PixelSprite sprite={{ ...whale, img: 104, frames: 2 }} size={44} />); });
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-44);
  });

  it('정적 이미지와 8프레임 행성은 지정한 크기를 유지한다', async () => {
    const still = await render({ name: '기본 행성', img: 105 }, 96);
    expect(strip(still)).toEqual(expect.objectContaining({ width: 96, height: 96 }));
    expect(still.root.findByType(Image).props.resizeMode).toBe('contain');
    const animated = await render({ name: '우주 고래', img: 106, frames: 8, fps: 5 }, 96);
    expect(clip(animated)).toEqual(expect.objectContaining({ width: 96, height: 96 }));
    expect(strip(animated)).toEqual(expect.objectContaining({ width: 768, height: 96 }));
    act(() => jest.advanceTimersByTime(1400));
    expect(translation(animated)).toBe(-672);
  });
});

describe('PixelSprite 모션 감소 수명', () => {
  it('접근성 설정 조회가 끝나기 전에는 첫 프레임을 유지한다', async () => {
    let resolveMotion;
    AccessibilityInfo.isReduceMotionEnabled.mockImplementation(() => new Promise((resolve) => { resolveMotion = resolve; }));
    const tree = await render();
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    await act(async () => resolveMotion(true));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('처음부터 모션 감소면 타이머 없이 첫 프레임을 표시한다', async () => {
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    const tree = await render();
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('재생 중 모션 감소를 켜면 즉시 첫 프레임으로 정지하고 해제 시 처음부터 재생한다', async () => {
    const tree = await render();
    act(() => jest.advanceTimersByTime(600));
    expect(translation(tree)).toBe(-132);
    act(() => motionChanged(true));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    act(() => motionChanged(false));
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-44);
  });

  it('늦은 최초 설정 응답이 최신 모션 감소 이벤트를 덮어쓰지 않는다', async () => {
    let resolveMotion;
    AccessibilityInfo.isReduceMotionEnabled.mockImplementation(() => new Promise((resolve) => { resolveMotion = resolve; }));
    const tree = await render();
    act(() => motionChanged(true));
    await act(async () => resolveMotion(false));
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('paused면 타이머 없이 첫 프레임에 멈추고, 풀면 처음부터 재생한다', async () => {
    let tree;
    await act(async () => { tree = create(<PixelSprite sprite={whale} size={44} paused />); });
    trees.push(tree);
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    await act(async () => { tree.update(<PixelSprite sprite={whale} size={44} />); });
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-44);
    act(() => jest.advanceTimersByTime(200));
    await act(async () => { tree.update(<PixelSprite sprite={whale} size={44} paused />); });
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('언마운트 시 타이머와 접근성 구독을 해제한다', async () => {
    const tree = await render();
    expect(jest.getTimerCount()).toBe(1);
    act(() => tree.unmount());
    trees = [];
    expect(jest.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledTimes(1);
  });
});
