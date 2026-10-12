import React from 'react';
import { act, create } from 'react-test-renderer';
import { AccessibilityInfo, Image, PixelRatio, StyleSheet, View } from 'react-native';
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

function visibleImage(tree) {
  return tree.root.findAllByType(Image)
    .find((node) => StyleSheet.flatten(node.props.style).opacity !== 0);
}

function loadFrame(tree, source) {
  const image = tree.root.findAllByType(Image).find((node) => node.props.source === source);
  act(() => image.props.onLoad());
}

function imageFor(tree, source) {
  return tree.root.findAllByType(Image).find((node) => node.props.source === source);
}

function failFrame(tree, source) {
  const image = imageFor(tree, source);
  expect(image.props.onError).toEqual(expect.any(Function));
  act(() => image.props.onError({ nativeEvent: { error: 'decode failed' } }));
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

describe('PixelSprite 파생 동물 프레임', () => {
  const cropped = { ...cat, frames: 3, frameImages: [201, 202, 203] };

  it.each([[44, 42, 28], [48, 42, 28], [96, 84, 56]])('%ddp에서 원본 bbox 표시 크기를 유지하며 크롭된 이미지 하나를 표시한다', async (size, width, height) => {
    const tree = await render(cropped, size);
    expect(visibleImage(tree).props.source).toBe(201);
    const image = visibleImage(tree);
    expect(StyleSheet.flatten(image.props.style)).toEqual(expect.objectContaining({ width, height }));
    expect(image.props.resizeMethod).toBe('none');
    expect(image.props.fadeDuration).toBe(0);
    expect(image.props.resizeMode).toBe('stretch');
    expect(StyleSheet.flatten(image.props.style).transform).toBeUndefined();
    expect(clip(tree)).toEqual(expect.objectContaining({ width, height }));
    expect(tree.root.findAllByType(View).some((node) => node.props.accessibilityLabel === cat.name)).toBe(true);
  });

  it('다음 이미지 로드 전에는 현재 이미지를 유지하고 5fps로 마지막 프레임 이후 처음으로 돌아간다', async () => {
    const tree = await render(cropped);
    expect(visibleImage(tree).props.source).toBe(201);
    const first = visibleImage(tree);
    act(() => jest.advanceTimersByTime(200));
    expect(visibleImage(tree).props.source).toBe(201);
    expect(visibleImage(tree)).toBe(first);
    expect(tree.root.findAllByType(Image)).toHaveLength(2);
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 203);
    expect(visibleImage(tree).props.source).toBe(203);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 201);
    expect(visibleImage(tree).props.source).toBe(201);
    expect(jest.getTimerCount()).toBe(1);
  });

  it.each([2, 3, 4, 5, 10])('%s개의 크롭된 프레임은 마지막 이미지 이후 첫 이미지로 순환한다', async (frames) => {
    const frameImages = Array.from({ length: frames }, (_, index) => 501 + index);
    const tree = await render({ ...cropped, frames, frameImages });
    for (const source of frameImages.slice(1)) {
      act(() => jest.advanceTimersByTime(200));
      loadFrame(tree, source);
      expect(visibleImage(tree).props.source).toBe(source);
    }
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 501);
    expect(visibleImage(tree).props.source).toBe(501);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('늦게 도착한 이전 프레임 로드가 더 최근 프레임을 덮어쓰지 않는다', async () => {
    const tree = await render(cropped);
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(200));
    const lateLoad = tree.root.findAllByType(Image).find((node) => node.props.source === 202).props.onLoad;
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 203);
    act(() => lateLoad());
    expect(visibleImage(tree).props.source).toBe(203);
  });

  it('다음 차례를 지나서 로드된 프레임은 다음 순환에서 다시 로드하지 않고 표시한다', async () => {
    const tree = await render({ ...cropped, frames: 2, frameImages: [201, 202] });
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(200));
    expect(visibleImage(tree).props.source).toBe(202);
  });

  it('같은 이미지가 다시 요청돼도 이전에 제거된 이미지의 로드 이벤트는 무시한다', async () => {
    const tree = await render(cropped);
    act(() => jest.advanceTimersByTime(200));
    const oldLoad = tree.root.findAllByType(Image).find((node) => node.props.source === 202).props.onLoad;
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    act(() => oldLoad());
    expect(visibleImage(tree).props.source).toBe(201);
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
  });

  it('숨은 프레임 로드 실패는 현재 이미지를 보존하고 다음 차례에 한 번 다시 요청한다', async () => {
    const tree = await render({ ...cropped, frames: 2, frameImages: [201, 202] });
    loadFrame(tree, 201);
    const first = visibleImage(tree);
    act(() => jest.advanceTimersByTime(200));
    const failed = imageFor(tree, 202);
    failFrame(tree, 202);
    expect(visibleImage(tree)).toBe(first);
    expect(imageFor(tree, 202)).toBe(failed);
    expect(jest.getTimerCount()).toBe(1);
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    expect(imageFor(tree, 202)).not.toBe(failed);
    expect(visibleImage(tree).props.source).toBe(201);
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
  });

  it('첫 프레임 로드 실패 뒤에도 다른 프레임을 표시하고 첫 프레임의 다음 차례에 복구한다', async () => {
    const tree = await render({ ...cropped, frames: 2, frameImages: [201, 202] });
    const failed = imageFor(tree, 201);
    failFrame(tree, 201);
    expect(imageFor(tree, 201)).toBe(failed);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
    act(() => jest.advanceTimersByTime(200));
    expect(imageFor(tree, 201)).not.toBe(failed);
    expect(visibleImage(tree).props.source).toBe(202);
    loadFrame(tree, 201);
    expect(visibleImage(tree).props.source).toBe(201);
  });

  it('동일 소스를 다시 요청한 뒤 이전 요청의 늦은 오류는 새 이미지에 영향을 주지 않는다', async () => {
    const tree = await render(cropped);
    loadFrame(tree, 201);
    act(() => jest.advanceTimersByTime(200));
    const oldError = imageFor(tree, 202).props.onError;
    expect(oldError).toEqual(expect.any(Function));
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 203);
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    const next = imageFor(tree, 202);
    act(() => oldError({ nativeEvent: { error: 'late error' } }));
    expect(imageFor(tree, 202)).toBe(next);
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
  });

  it('성공한 이미지의 늦은 오류는 이미 로드된 프레임을 무효화하지 않는다', async () => {
    const tree = await render({ ...cropped, frames: 2, frameImages: [201, 202] });
    loadFrame(tree, 201);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 202);
    const loaded = visibleImage(tree);
    failFrame(tree, 202);
    act(() => jest.advanceTimersByTime(200));
    act(() => jest.advanceTimersByTime(200));
    expect(visibleImage(tree)).toBe(loaded);
    expect(visibleImage(tree).props.source).toBe(202);
  });

  it.each([1.25, 2.625, 2.75])('DPR%s에서도 기존44/48/96dp bbox를 유지하며 스트립 이동으로 픽셀을 다시 보간하지 않는다', async (dpr) => {
    jest.spyOn(PixelRatio, 'get').mockReturnValue(dpr);
    for (const [size, width, height] of [[44, 42, 28], [48, 42, 28], [96, 84, 56]]) {
      const tree = await render(cropped, size);
      expect(clip(tree)).toEqual(expect.objectContaining({ width, height }));
      expect(StyleSheet.flatten(visibleImage(tree).props.style)).toEqual(expect.objectContaining({ width, height }));
      expect(StyleSheet.flatten(visibleImage(tree).props.style).transform).toBeUndefined();
    }
    const large = await render({ ...cropped, cell: 100, box: [31, 33, 77, 67] }, 44);
    expect(clip(large).width).toBe(44);
    expect(clip(large).height).toBeCloseTo(32.521739);
  });

  it('첫 img와 프레임 수가 같아도 프레임 배열 교체 시 0번부터 시작한다', async () => {
    const tree = await render(cropped);
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(400));
    loadFrame(tree, 203);
    const lateLoad = visibleImage(tree).props.onLoad;
    await act(async () => { tree.update(<PixelSprite sprite={{ ...cropped, frameImages: [301, 302, 303] }} size={44} />); });
    expect(visibleImage(tree).props.source).toBe(301);
    act(() => lateLoad());
    expect(visibleImage(tree).props.source).toBe(301);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 302);
    expect(visibleImage(tree).props.source).toBe(302);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('프레임 수가 줄어드는 동작 교체 시 새 첫 프레임을 표시한다', async () => {
    const tree = await render(cropped);
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(400));
    loadFrame(tree, 203);
    await act(async () => { tree.update(<PixelSprite sprite={{ ...cropped, frames: 2, frameImages: [401, 402] }} size={44} />); });
    expect(visibleImage(tree).props.source).toBe(401);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 402);
    expect(visibleImage(tree).props.source).toBe(402);
  });

  it('모션 감소 전환은 미완료 로드를 폐기하고 첫 프레임과 타이머 수명을 보존한다', async () => {
    const tree = await render(cropped);
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(200));
    const lateLoad = tree.root.findAllByType(Image).find((node) => node.props.source === 202).props.onLoad;
    act(() => motionChanged(true));
    act(() => lateLoad());
    expect(visibleImage(tree).props.source).toBe(201);
    expect(jest.getTimerCount()).toBe(0);
    act(() => motionChanged(false));
    expect(visibleImage(tree).props.source).toBe(201);
    act(() => jest.advanceTimersByTime(200));
    loadFrame(tree, 202);
    expect(visibleImage(tree).props.source).toBe(202);
    act(() => tree.unmount());
    trees = [];
    expect(jest.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it('기존 스트립과 정적 이미지에는 생성 프레임용 디코드 옵션을 적용하지 않는다', async () => {
    const tree = await render(cat);
    expect(tree.root.findByType(Image).props.resizeMethod).toBeUndefined();
    const planet = await render({ name: '행성', img: 99 });
    expect(planet.root.findByType(Image).props.resizeMethod).toBeUndefined();
  });
});
