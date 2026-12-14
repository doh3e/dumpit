import {
  buildEmptyHeatmap,
  categoryBars,
  filledCells,
  formatAchievedDate,
  formatFocusTotal,
  formatOverdueDeadline,
  heatLevel,
  heatmapMonthLabels,
  heatmapWeeks,
  objectParticle,
  routineRateRows,
  routineSummaryText,
} from '../stats';
import type { RoutineStatsResponse } from '../../api/types';

describe('formatFocusTotal (웹 MyPage 이식)', () => {
  it('분·시간·시간+분', () => {
    expect(formatFocusTotal(45)).toBe('45분');
    expect(formatFocusTotal(120)).toBe('2시간');
    expect(formatFocusTotal(125)).toBe('2시간 5분');
    expect(formatFocusTotal(0)).toBe('0분');
  });
});

describe('heatmapWeeks & buildEmptyHeatmap', () => {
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

  it('빈 히트맵은 오늘로 끝나는 28주(196일) 0 맵을 만든다', () => {
    const empty = buildEmptyHeatmap('2026-12-14');
    const keys = Object.keys(empty);
    expect(keys).toHaveLength(196);
    expect(keys[keys.length - 1]).toBe('2026-12-14');
    expect(Object.values(empty).every((v) => v === 0)).toBe(true);
    const weeks = heatmapWeeks(empty, '2026-12-14');
    const labels = heatmapMonthLabels(weeks);
    expect(labels.some((l) => l.label === '12월')).toBe(true);
  });
});

it('heatLevel 0/1/2/3+ 단계', () => {
  expect([heatLevel(0), heatLevel(1), heatLevel(2), heatLevel(3), heatLevel(9)]).toEqual([0, 1, 2, 3, 3]);
});

describe('categoryBars', () => {
  it('건수 내림차순·비율 합 1·색 포함·학업 라벨·ROUTINE 제외', () => {
    const bars = categoryBars({ WORK: 3, STUDY: 1, ROUTINE: 9 });
    expect(bars.map((b) => b.category)).toEqual(['WORK', 'STUDY']);
    expect(bars.map((b) => b.label)).toEqual(['업무', '학업']);
    expect(bars[0].ratio).toBeCloseTo(0.75);
    expect(bars[0].color).toMatch(/^#/);
  });

  it('0건·ROUTINE만 있으면 빈 배열', () => {
    expect(categoryBars({ WORK: 0, ROUTINE: 5 })).toEqual([]);
  });
});

describe('filledCells', () => {
  it('0은 0칸, 목표 달성은 20칸, 중간값은 1..19칸으로 고정', () => {
    expect(filledCells(0, 100)).toBe(0);
    expect(filledCells(1, 500)).toBe(1);
    expect(filledCells(499, 500)).toBe(19);
    expect(filledCells(500, 500)).toBe(20);
    expect(filledCells(600, 500)).toBe(20);
  });
});

describe('routineRateRows', () => {
  const row = {
    routineId: 'r1',
    name: '운동',
    category: 'HEALTH' as const,
    enabled: true,
    succeeded: 23,
    counted: 28,
    successRate: 0.82,
  };

  it('성공률·횟수 문구(n번 중 m번)와 카테고리 라벨·아이콘', () => {
    expect(routineRateRows([row])[0]).toMatchObject({
      routineId: 'r1',
      name: '운동',
      categoryLabel: '건강',
      categoryIcon: 'dumbbell',
      categoryCatKey: 'health',
      rateText: '82%',
      ratio: 0.82,
      countText: '28번 중 23번',
      enabled: true,
      dimmed: false,
    });
  });

  it('회차 없는 루틴은 – · 회차 없음 · ratio 0, 회차 있는 항목 뒤에 정렬', () => {
    const rows = routineRateRows([
      { ...row, routineId: 'empty', name: '새 루틴', succeeded: 0, counted: 0, successRate: null },
      { ...row, routineId: 'low', name: '독서', succeeded: 1, counted: 4, successRate: 0.25 },
      { ...row, routineId: 'high', name: '운동', succeeded: 4, counted: 5, successRate: 0.8 },
    ]);
    expect(rows.map((r) => r.routineId)).toEqual(['high', 'low', 'empty']);
    expect(rows[2].rateText).toBe('–');
    expect(rows[2].countText).toBe('회차 없음');
    expect(rows[2].ratio).toBe(0);
  });

  it('꺼진 루틴은 dimmed', () => {
    expect(routineRateRows([{ ...row, enabled: false }])[0].dimmed).toBe(true);
  });

  it('미분류(null)는 기타가 아니라 루틴으로 표시', () => {
    const r = routineRateRows([{ ...row, category: null }])[0];
    expect(r.categoryLabel).toBe('루틴');
    expect(r.categoryIcon).toBe('loop');
    expect(r.categoryCatKey).toBe('routine');
  });
});

describe('routineSummaryText & format helpers', () => {
  const base: RoutineStatsResponse = { totalCompleted: 12, periodSuccessRate: 0.754, routines: [] };
  it('평균 성공률 있음/없음', () => {
    expect(routineSummaryText(base)).toBe('총 완수 12회 · 평균 성공률 75%');
    expect(routineSummaryText({ ...base, periodSuccessRate: null })).toBe('총 완수 12회 · 평균 성공률 –');
  });

  it('달성일 ISO·배열·null 포맷', () => {
    expect(formatAchievedDate('2026-12-09T10:20:00')).toBe('12/9 달성');
    expect(formatAchievedDate([2026, 12, 9, 10, 20])).toBe('12/9 달성');
    expect(formatAchievedDate(null)).toBe('달성');
  });

  it('기한 지난 마감 포맷과 목적격 조사', () => {
    expect(formatOverdueDeadline('2026-12-14T18:05:00')).toBe('12/14 (월) 18:05');
    expect(objectParticle('첫 할 일 완료')).toBe('를');
    expect(objectParticle('브레인덤프 30번')).toBe('을');
  });
});
