import type { TaskResponse } from '../api/types';
import { parseDate } from './dates';

export const DEFAULT_START_HOUR = 9;
export const DEFAULT_END_HOUR = 22;

const LABEL_MIN_GAP = 7;
const LABEL_SPACE_DP = 4;

/** 앱 설정은 자정 넘김(start > end)도 저장하지만 궤도선은 하루 한 줄이라 9~22로 대신한다 */
export function activeHours(
  start: number | null | undefined,
  end: number | null | undefined,
): { start: number; end: number } {
  if (typeof start === 'number' && typeof end === 'number'
    && Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end <= 24 && end > start) {
    return { start, end };
  }
  return { start: DEFAULT_START_HOUR, end: DEFAULT_END_HOUR };
}

export function orbitPos(date: Date, start: number = DEFAULT_START_HOUR, end: number = DEFAULT_END_HOUR): number {
  const hours = activeHours(start, end);
  const h = date.getHours() + date.getMinutes() / 60;
  const pct = ((h - hours.start) / (hours.end - hours.start)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10;
}

export type OrbitItem = { id: string; title: string; at: Date | null; minutes: number | null; done: boolean };

export function toOrbitItem(task: TaskResponse): OrbitItem {
  return {
    id: task.taskId,
    title: task.title,
    at: parseDate(task.deadline),
    minutes: task.estimatedMinutes ?? null,
    done: task.status === 'DONE',
  };
}

/** 둥근모는 ASCII 반각(0.5em), 그 밖은 전각(1em) */
export function chromeTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += ch.charCodeAt(0) < 0x80 ? 0.5 : 1;
  return em * fontSize;
}

/** 시각 글자 사이 최소 간격(%) — 좁은 폭에서는 7%가 "00:00" 너비보다 좁아 글자가 겹치므로 글자 너비 + 4dp를 쓴다 */
export function orbitLabelGap(widthDp: number, fontSize = 11): number {
  const needed = widthDp > 0 ? ((chromeTextWidth('00:00', fontSize) + LABEL_SPACE_DP) / widthDp) * 100 : 0;
  return Math.max(LABEL_MIN_GAP, needed);
}

export type OrbitDot = { item: OrbitItem; pos: number; time: string; labelHidden: boolean };

const pad2 = (n: number) => String(n).padStart(2, '0');

export function layoutOrbitDots(items: OrbitItem[], start: number, end: number, minGapPct: number): OrbitDot[] {
  const sorted = (items ?? [])
    .filter((item) => item.at instanceof Date && !Number.isNaN(item.at.getTime()))
    .map((item, index) => {
      const at = item.at as Date;
      return { item, index, pos: orbitPos(at, start, end), time: `${pad2(at.getHours())}:${pad2(at.getMinutes())}` };
    })
    .sort((a, b) => a.pos - b.pos
      || (a.item.at as Date).getTime() - (b.item.at as Date).getTime()
      || a.index - b.index);
  let lastShown = -Infinity;
  return sorted.map(({ item, pos, time }) => {
    const labelHidden = pos - lastShown < minGapPct;
    if (!labelHidden) lastShown = pos;
    return { item, pos, time, labelHidden };
  });
}

/** 행성 상자(지금 위치 가운데 ± 반폭)가 끝 글자와 가로로 겹치는지. label은 궤도선 왼쪽 끝 기준 dp. 아직 재지 못했으면(폭 0) 거짓 */
export function planetCoversLabel(
  nowPct: number,
  planetDp: number,
  widthDp: number,
  label: { left: number; width: number },
): boolean {
  if (label.width <= 0) return false;
  const center = (nowPct / 100) * widthDp;
  const half = planetDp / 2;
  return center - half < label.left + label.width && center + half > label.left;
}
