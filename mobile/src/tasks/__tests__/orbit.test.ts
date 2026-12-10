import type { TaskResponse } from '../../api/types';
import {
  activeHours, chromeTextWidth, clusterOrbitDots, layoutOrbitDots, orbitLabelGap, orbitPos, planetCoversLabel, toOrbitItem,
  type OrbitCluster, type OrbitDot, type OrbitItem,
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

describe('clusterOrbitDots', () => {
  const W = 1000;
  const opts = { target: 48, edgeRoom: 18 };
  // pos(%)는 폭 1000에서 x = pos × 10 dp
  const dot = (id: string, x: number): OrbitDot => ({ item: item(id, at(12)), pos: x / 10, time: '12:00', labelHidden: false });
  const ids = (clusters: OrbitCluster[]) => clusters.map((c) => c.dots.map((d) => d.item.id));
  const xOf = (d: OrbitDot, width: number) => (d.pos / 100) * width;

  it('영역은 첫 점 − 24 ~ 끝 점 + 24이고, 영역이 겹칠 때만 묶는다', () => {
    const clusters = clusterOrbitDots([dot('a', 100), dot('b', 140), dot('c', 184), dot('d', 300), dot('e', 600)], W, opts);
    // a·c는 84dp 떨어져 있어도 b의 영역을 거쳐 겹치므로 한 묶음
    expect(ids(clusters)).toEqual([['a', 'b', 'c'], ['d'], ['e']]);
    expect(clusters[0]).toMatchObject({ center: 142, left: 76, width: 132 });
    expect(clusters[1]).toMatchObject({ center: 300, left: 276, width: 48 });
  });

  it('영역이 닿기만 하면(48dp) 따로, 겹치면 묶는다', () => {
    expect(ids(clusterOrbitDots([dot('a', 300), dot('b', 348)], W, opts))).toEqual([['a'], ['b']]);
    expect(ids(clusterOrbitDots([dot('a', 300), dot('b', 347)], W, opts))).toEqual([['a', 'b']]);
    expect(ids(clusterOrbitDots([dot('a', 300), dot('b', 350)], W, opts))).toEqual([['a'], ['b']]);
  });

  it('같은 시각 점들은 한 묶음, 가운데는 그 점', () => {
    const [cluster, ...rest] = clusterOrbitDots([dot('a', 500), dot('b', 500), dot('c', 500)], W, opts);
    expect(rest).toEqual([]);
    expect(cluster).toMatchObject({ center: 500, left: 476, width: 48 });
    expect(cluster.dots.map((d) => d.item.id)).toEqual(['a', 'b', 'c']);
  });

  it('줄 끝 영역은 폭을 지킨 채 edgeRoom 안으로 민다', () => {
    const clusters = clusterOrbitDots([dot('start', 0), dot('end', W)], W, opts);
    expect(clusters[0]).toMatchObject({ center: 0, left: -18, width: 48 });
    expect(clusters[1]).toMatchObject({ center: W, left: W + 18 - 48, width: 48 });
  });

  it('끝에서 밀린 영역이 이웃과 겹치면 다시 묶는다', () => {
    // 50dp 떨어짐 — 제자리 영역은 겹치지 않지만 끝 점 영역을 W−30~W+18로 밀면 앞 점 영역(W−74~W−26)과 겹친다
    const clusters = clusterOrbitDots([dot('a', W - 50), dot('end', W)], W, opts);
    expect(ids(clusters)).toEqual([['a', 'end']]);
    expect(clusters[0]).toMatchObject({ center: W - 25, left: W - 80, width: 98 });
  });

  it('10:00·11:30·13:00(324dp)은 한 묶음이고 세 점 가운데가 모두 영역 안에 있다', () => {
    const dots = layoutOrbitDots([item('a', at(10)), item('b', at(11, 30)), item('c', at(13))], 9, 22, orbitLabelGap(324));
    const clusters = clusterOrbitDots(dots, 324, opts);
    expect(ids(clusters)).toEqual([['a', 'b', 'c']]);
    for (const d of clusters[0].dots) {
      expect(xOf(d, 324)).toBeGreaterThanOrEqual(clusters[0].left);
      expect(xOf(d, 324)).toBeLessThanOrEqual(clusters[0].left + clusters[0].width);
    }
  });

  it('점마다 제 묶음 영역 안에 있고, 영역은 48dp 이상·줄 ±18 안·서로 겹치지 않으며 점은 순서대로 한 번씩 들어간다', () => {
    const cases = [
      [0, 5, 30, 75, 120, 121, 180, 260, 300, 349, 420, 470, 900, 950, 980, 1000],
      // 줄 전체를 잇는 묶음은 양 끝 ±18에서 자른다
      Array.from({ length: 26 }, (_, i) => i * 40),
    ];
    for (const xs of cases) {
      const dots = xs.map((x, i) => dot(`d${i}`, x));
      const clusters = clusterOrbitDots(dots, W, opts);
      expect(clusters.flatMap((c) => c.dots)).toEqual(dots);
      for (const c of clusters) {
        expect(c.width).toBeGreaterThanOrEqual(48);
        expect(c.left).toBeGreaterThanOrEqual(-18);
        expect(c.left + c.width).toBeLessThanOrEqual(W + 18);
        for (const d of c.dots) {
          expect(xOf(d, W)).toBeGreaterThanOrEqual(c.left);
          expect(xOf(d, W)).toBeLessThanOrEqual(c.left + c.width);
        }
      }
      for (let i = 1; i < clusters.length; i++) {
        expect(clusters[i].left).toBeGreaterThanOrEqual(clusters[i - 1].left + clusters[i - 1].width);
      }
    }
  });

  it('아직 재지 못했으면(폭 0) 빈 배열', () => {
    expect(clusterOrbitDots([dot('a', 0)], 0, opts)).toEqual([]);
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
