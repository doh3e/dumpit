/** 웹 MyPage.jsx · StatsPage.jsx 통계·업적 파생 이식 — 서버 응답을 표시용으로 가공하는 순수 함수들 */
import type { RoutineStatsResponse, RoutineStatsRow } from '../api/types';
import { getCategory } from '../tasks/constants';
import { parseDate, toLocalDateString } from '../tasks/dates';

// 웹 formatFocusTotal 이식
export function formatFocusTotal(minutes: number): string {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest > 0 ? `${h}시간 ${rest}분` : `${h}시간`;
}

export type HeatCell = { date: string; count: number; isToday: boolean };
export type HeatMonthLabel = { col: number; label: string };

/** 서버 히트맵이 비었을 때 28주(196일) 빈 격자 생성 — 새 사용자 표시용 */
export function buildEmptyHeatmap(todayKey: string): Record<string, number> {
  const map: Record<string, number> = {};
  const parts = todayKey.split('-').map(Number);
  const today = parts.length === 3 && parts.every(Number.isFinite)
    ? new Date(parts[0], parts[1] - 1, parts[2])
    : new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - (28 * 7 - 1));
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    map[toLocalDateString(d)] = 0;
  }
  return map;
}

/** 서버 히트맵(삽입 순서 = 날짜 순)을 7일씩 주 열로 — 웹 CompletionHeatmap 이식 */
export function heatmapWeeks(heatmap: Record<string, number>, todayKey: string): HeatCell[][] {
  const cells: HeatCell[] = Object.entries(heatmap).map(([date, count]) => ({
    date,
    count: Number(count) || 0,
    isToday: date === todayKey,
  }));
  const weeks: HeatCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/** 그달 1일이 든 주 열 위에 달 이름 표시 (mypage_v2 · StatsPage 이식) */
export function heatmapMonthLabels(weeks: HeatCell[][]): HeatMonthLabel[] {
  const labels: HeatMonthLabel[] = [];
  for (let col = 0; col < weeks.length; col++) {
    for (const cell of weeks[col]) {
      const parts = cell.date.split('-');
      if (Number(parts[2]) === 1) {
        labels.push({ col, label: `${Number(parts[1])}월` });
        break;
      }
    }
  }
  return labels;
}

export function heatLevel(count: number): 0 | 1 | 2 | 3 {
  if (count >= 3) return 3;
  if (count === 2) return 2;
  if (count === 1) return 1;
  return 0;
}

// 웹 StatsPage CATEGORY_COLOR 이식 (차트 전용 하드코딩 — index.css .cat-* 계열 뮤트 휴)
const CATEGORY_COLOR: Record<string, string> = {
  WORK: '#5B84AE',
  STUDY: '#7A6FC0',
  APPOINTMENT: '#C4708F',
  CHORE: '#D49E35',
  HEALTH: '#6E9E62',
  HOBBY: '#C07862',
  OTHER: '#8A8578',
};

export type CategoryBar = {
  category: string;
  label: string;
  count: number;
  ratio: number;
  color: string;
};

/** 카테고리별 완료 막대 — 'ROUTINE'은 제외(루틴으로 끝낸 일은 그 루틴의 카테고리로 집계) */
export function categoryBars(breakdown: Record<string, number> | null | undefined): CategoryBar[] {
  const entries = Object.entries(breakdown ?? {})
    .filter(([category, count]) => category !== 'ROUTINE' && Number(count) > 0)
    .map(([category, count]) => [category, Number(count)] as const);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  if (total === 0) return [];
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({
      category,
      label: getCategory(category).label,
      count,
      ratio: count / total,
      color: CATEGORY_COLOR[category] ?? CATEGORY_COLOR.OTHER,
    }));
}

/** 20칸 도트 막대 채움 수 계산 — 0%는 0, 100%는 total, 그 사이는 최소 1 ~ 최대 total-1 */
export function filledCells(current: number, target: number, total = 20): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (Number(current) || 0) / target));
  if (ratio <= 0) return 0;
  if (ratio >= 1) return total;
  return Math.max(1, Math.min(total - 1, Math.round(ratio * total)));
}

const percent = (r: number) => `${Math.round(r * 100)}%`;

/** 루틴 기록 행 가공 — 회차 있는 것 먼저 → 성공률 내림차순 (mypage_v2 §5.5) */
export function routineRateRows(rows: RoutineStatsRow[]) {
  const sorted = [...rows].sort((a, b) => {
    const aHas = (a.counted ?? 0) > 0;
    const bHas = (b.counted ?? 0) > 0;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return (b.successRate ?? -1) - (a.successRate ?? -1);
  });

  return sorted.map((r) => {
    // 미분류(null)는 기타가 아니라 루틴으로 보여준다
    const cat = getCategory(r.category ?? 'ROUTINE');
    const ratio = r.successRate ?? 0;
    return {
      routineId: r.routineId,
      name: r.name,
      categoryLabel: cat.label,
      categoryIcon: cat.icon,
      categoryCatKey: cat.catKey,
      rateText: r.successRate == null ? '–' : percent(r.successRate),
      ratio,
      filled: r.successRate == null ? 0 : filledCells(r.successRate, 1, 20),
      countText: !r.counted ? '회차 없음' : `${r.counted}번 중 ${r.succeeded}번`,
      enabled: r.enabled,
      dimmed: !r.enabled,
    };
  });
}

export function routineSummaryText(r: RoutineStatsResponse): string {
  const rate = r.periodSuccessRate == null ? '–' : percent(r.periodSuccessRate);
  return `총 완수 ${r.totalCompleted}회 · 평균 성공률 ${rate}`;
}

export function formatAchievedDate(value: string | number[] | null | undefined): string {
  if (!value) return '달성';
  if (Array.isArray(value)) {
    const [, m, d] = value;
    return m && d ? `${m}/${d} 달성` : '달성';
  }
  const date = parseDate(value);
  if (!date) return '달성';
  return `${date.getMonth() + 1}/${date.getDate()} 달성`;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

export function formatOverdueDeadline(value: string | number[] | null | undefined): string {
  const date = parseDate(value);
  if (!date) return '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} (${WEEKDAYS[date.getDay()]}) ${hh}:${mm}`;
}

/** 한국어 목적격 조사 '을'/'를' 선택 (업적 달성 토스트용) */
export function objectParticle(word: string): '을' | '를' {
  const trimmed = word.trim();
  if (!trimmed) return '을';
  const ch = trimmed.charCodeAt(trimmed.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    return (ch - 0xac00) % 28 !== 0 ? '을' : '를';
  }
  const last = trimmed[trimmed.length - 1];
  return '013678'.includes(last) ? '을' : '를';
}
