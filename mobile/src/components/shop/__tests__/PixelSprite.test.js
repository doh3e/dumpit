import React from 'react';
import { act, create } from 'react-test-renderer';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { PixelSprite } from '../PixelSprite';

const cat = { name: '치즈 고양이', img: 101, frames: 10, fps: 5, cell: 50, box: [14, 18, 35, 32] };
let motionChanged;
let removeListener;
let trees;

async function render(sprite = cat, size = 44) {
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

describe('PixelSprite 프레임과 잘림', () => {
  it.each([
    [44, 42, 28, 1000, 100, -28, -36],
    [96, 84, 56, 2000, 200, -56, -72],
  ])('%ddp 안에서 bbox를 정수배로 확대하고 중앙에 둔다', async (size, width, height, stripWidth, stripHeight, left, top) => {
    const tree = await render(cat, size);
    expect(clip(tree)).toEqual(expect.objectContaining({ width, height }));
    expect(strip(tree)).toEqual(expect.objectContaining({ width: stripWidth, height: stripHeight, left, top }));
    expect(tree.root.findAllByType(View).map((node) => StyleSheet.flatten(node.props.style)))
      .toContainEqual(expect.objectContaining({ width: size, height: size, alignItems: 'center', justifyContent: 'center' }));
  });

  it('슬롯보다 큰 원본 bbox만 비율을 유지하며 축소한다', async () => {
    const tree = await render({ name: '그레이트 데인', img: 102, frames: 3, cell: 100, box: [31, 33, 77, 67] });
    expect(clip(tree).width).toBe(44);
    expect(clip(tree).height).toBeCloseTo(32.521739);
    expect(strip(tree).width).toBeCloseTo(286.956522);
    expect(strip(tree).left).toBeCloseTo(-29.652174);
  });

  it.each([2, 3, 4, 5, 8, 10])('%s프레임은 마지막 칸 이후 0번으로 돌아오며 bbox와 셀 이동을 혼동하지 않는다', async (frames) => {
    const tree = await render({ ...cat, frames });
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime((frames - 1) * 200));
    expect(translation(tree)).toBe(-(frames - 1) * 100);
    expect(strip(tree).left).toBe(-28);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(0);
  });

  it('같은 프레임 수의 외형으로 교체해도 첫 칸부터 재생한다', async () => {
    const tree = await render();
    act(() => jest.advanceTimersByTime(600));
    expect(translation(tree)).toBe(-300);
    await act(async () => { tree.update(<PixelSprite sprite={{ ...cat, img: 103 }} size={44} />); });
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-100);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('프레임 수가 줄어드는 동작 교체도 이전 마지막 칸을 표시하지 않는다', async () => {
    const tree = await render();
    act(() => jest.advanceTimersByTime(1800));
    await act(async () => { tree.update(<PixelSprite sprite={{ ...cat, img: 104, frames: 2 }} size={44} />); });
    expect(translation(tree)).toBe(0);
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-100);
  });

  it('기존 cell/box 없는 정적 이미지와 8프레임 행성은 기존 크기를 유지한다', async () => {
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
    expect(translation(tree)).toBe(-300);
    act(() => motionChanged(true));
    expect(translation(tree)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(1000));
    expect(translation(tree)).toBe(0);
    act(() => motionChanged(false));
    act(() => jest.advanceTimersByTime(200));
    expect(translation(tree)).toBe(-100);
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

  it('언마운트 시 타이머와 접근성 구독을 해제한다', async () => {
    const tree = await render();
    expect(jest.getTimerCount()).toBe(1);
    act(() => tree.unmount());
    trees = [];
    expect(jest.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledTimes(1);
  });
});
