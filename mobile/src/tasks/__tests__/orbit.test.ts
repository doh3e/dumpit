import type { TaskResponse } from '../../api/types';
import {
  activeHours, chromeTextWidth, layoutOrbitDots, orbitLabelGap, orbitPos, planetCoversLabel, toOrbitItem,
  type OrbitItem,
} from '../orbit';

const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m);
const item = (id: string, date: Date | null): OrbitItem => ({ id, title: id, at: date, minutes: null, done: false });

describe('orbitPos', () => {
  it('9~22시 기준 위치를 소수 한 자리로 낸다', () => {
    expect(orbitPos(at(15, 12), 9, 22)).toBe(47.7);
    expect(orbitPos(at(8, 0), 9, 22)).toBe(0);
    expect(orbitPos(at(23, 59), 9, 22)).toBe(100);
  });
  it('시간을 안 주면 9~22시', () => {
    expect(orbitPos(at(15, 12))).toBe(47.7);
  });
});

describe('activeHours', () => {
  it('자정 넘김·같은 값·NaN은 9~22로 대신한다', () => {
    expect(activeHours(22, 2)).toEqual({ start: 9, end: 22 });
    expect(activeHours(9, 9)).toEqual({ start: 9, end: 22 });
    expect(activeHours(NaN, 22)).toEqual({ start: 9, end: 22 });
    expect(activeHours(null, undefined)).toEqual({ start: 9, end: 22 });
    expect(activeHours(0, 25)).toEqual({ start: 9, end: 22 });
  });
  it('올바른 창은 그대로', () => {
    expect(activeHours(7, 23)).toEqual({ start: 7, end: 23 });
    expect(activeHours(0, 24)).toEqual({ start: 0, end: 24 });
  });
});

describe('글자 너비·간격', () => {
  it('ASCII는 반각, 그 밖은 전각', () => {
    expect(chromeTextWidth('00:00', 11)).toBe(27.5);
    expect(chromeTextWidth('9시', 11)).toBe(16.5);
  });
  it('좁은 폭에서만 7%를 넘긴다', () => {
    expect(orbitLabelGap(324)).toBeCloseTo(((27.5 + 4) / 324) * 100, 5);
    expect(orbitLabelGap(1000)).toBe(7);
  });
});

describe('layoutOrbitDots', () => {
  const gap = orbitLabelGap(324);
  it('앞 글자와 너무 가까운 점은 글자만 숨기고 점은 남긴다', () => {
    const dots = layoutOrbitDots([item('b', at(18, 30)), item('a', at(18, 0))], 9, 22, gap);
    expect(dots.map((d) => d.item.id)).toEqual(['a', 'b']);
    expect(dots.map((d) => d.labelHidden)).toEqual([false, true]);
    expect(dots.map((d) => d.time)).toEqual(['18:00', '18:30']);
  });
  it('같은 시각 둘은 둘째 글자를 숨긴다', () => {
    const dots = layoutOrbitDots([item('a', at(12)), item('b', at(12))], 9, 22, gap);
    expect(dots.map((d) => d.labelHidden)).toEqual([false, true]);
    expect(dots.map((d) => d.item.id)).toEqual(['a', 'b']);
  });
  it('멀면 모두 보이고, 유효하지 않은 at은 뺀다', () => {
    const dots = layoutOrbitDots([item('a', at(10)), item('b', at(20)), item('c', null), item('d', new Date(NaN))], 9, 22, gap);
    expect(dots.map((d) => d.labelHidden)).toEqual([false, false]);
    expect(dots).toHaveLength(2);
  });
});

describe('planetCoversLabel', () => {
  const label = { left: 0, width: 16 };
  it('행성이 끝 글자 위면 참, 멀면 거짓', () => {
    expect(planetCoversLabel(0, 32, 324, label)).toBe(true);
    expect(planetCoversLabel(50, 32, 324, label)).toBe(false);
  });
  it('아직 재지 못했으면 거짓', () => {
    expect(planetCoversLabel(0, 32, 324, { left: 0, width: 0 })).toBe(false);
  });
});

describe('toOrbitItem', () => {
  const base = {
    taskId: 't1', title: '보고서', deadline: '2026-12-09T15:00:00', estimatedMinutes: null, status: 'DONE',
  } as unknown as TaskResponse;
  it('분 null·DONE을 옮긴다', () => {
    const out = toOrbitItem(base);
    expect(out).toMatchObject({ id: 't1', title: '보고서', minutes: null, done: true });
    expect(out.at?.getHours()).toBe(15);
  });
  it('마감 없으면 at null', () => {
    expect(toOrbitItem({ ...base, deadline: null, status: 'TODO' } as TaskResponse)).toMatchObject({ at: null, done: false });
  });
});
