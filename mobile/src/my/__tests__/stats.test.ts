import { categoryBars, formatFocusTotal, heatLevel, heatmapWeeks, routineRateRows, routineSummaryText } from '../stats';
import type { RoutineStatsResponse } from '../../api/types';

describe('formatFocusTotal (웹 MyPage 이식)', () => {
  it('분·시간·시간+분', () => {
    expect(formatFocusTotal(45)).toBe('45분');
    expect(formatFocusTotal(120)).toBe('2시간');
    expect(formatFocusTotal(125)).toBe('2시간 5분');
    expect(formatFocusTotal(0)).toBe('0분');
  });
});

describe('heatmapWeeks', () => {
  it('7일 단위 주 배열 + 오늘 표시 (서버 키 순서 유지)', () => {
    const heatmap: Record<string, number> = {};
    for (let d = 1; d <= 9; d++) heatmap[`2026-07-${String(d).padStart(2, '0')}`] = d % 4;
    const weeks = heatmapWeeks(heatmap, '2026-07-09');
    expect(weeks).toHaveLength(2);
    expect(weeks[0]).toHaveLength(7);
    expect(weeks[1]).toHaveLength(2);
    expect(weeks[1][1]).toMatchObject({ date: '2026-07-09', count: 1, isToday: true });
    expect(weeks[0][0].isToday).toBe(false);
  });
});

it('heatLevel 0/1/2/3+ 단계', () => {
  expect([heatLevel(0), heatLevel(1), heatLevel(2), heatLevel(3), heatLevel(9)]).toEqual([0, 1, 2, 3, 3]);
});

describe('categoryBars', () => {
  it('건수 내림차순·비율 합 1·색 포함', () => {
    const bars = categoryBars({ WORK: 3, HOBBY: 1 });
    expect(bars.map((b) => b.category)).toEqual(['WORK', 'HOBBY']);
    expect(bars[0].ratio).toBeCloseTo(0.75);
    expect(bars[0].color).toMatch(/^#/);
  });
  it('0건 카테고리는 제외, 전부 0이면 빈 배열', () => {
    expect(categoryBars({ WORK: 0 })).toEqual([]);
  });
});

describe('routineRateRows', () => {
  const row = { routineId: 'r1', name: '운동', category: 'HEALTH' as const, enabled: true, succeeded: 23, counted: 28, successRate: 0.82 };

  it('성공률·횟수 문구와 카테고리 라벨·아이콘', () => {
    expect(routineRateRows([row])[0]).toEqual({
      routineId: 'r1', name: '운동', categoryLabel: '건강', categoryIcon: 'dumbbell',
      rateText: '82%', ratio: 0.82, countText: '23/28', dimmed: false,
    });
  });

  it('회차 없는 루틴은 – 와 ratio 0', () => {
    const r = routineRateRows([{ ...row, succeeded: 0, counted: 0, successRate: null }])[0];
    expect(r.rateText).toBe('–');
    expect(r.ratio).toBe(0);
  });

  it('꺼진 루틴은 dimmed', () => {
    expect(routineRateRows([{ ...row, enabled: false }])[0].dimmed).toBe(true);
  });

  it('미분류(null)는 기타가 아니라 루틴으로 표시', () => {
    const r = routineRateRows([{ ...row, category: null }])[0];
    expect(r.categoryLabel).toBe('루틴');
    expect(r.categoryIcon).toBe('loop');
  });
});

describe('routineSummaryText', () => {
  const base: RoutineStatsResponse = { totalCompleted: 12, periodSuccessRate: 0.754, routines: [] };
  it('평균 성공률 있음', () => {
    expect(routineSummaryText(base)).toBe('총 완수 12회 · 평균 성공률 75%');
  });
  it('평균 성공률 null이면 –', () => {
    expect(routineSummaryText({ ...base, periodSuccessRate: null })).toBe('총 완수 12회 · 평균 성공률 –');
  });
});
