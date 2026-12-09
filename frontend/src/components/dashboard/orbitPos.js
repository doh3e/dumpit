export const DEFAULT_START_HOUR = 9
export const DEFAULT_END_HOUR = 22

// 설정은 자정을 넘는 창(예: 22~2시)도 저장되지만 궤도선은 하루 한 줄이라 그리지 않는다 — 9~22시로 대신한다(계획 Review Focus 1).
export function activeHours(startHour, endHour) {
  const valid = Number.isFinite(startHour) && Number.isFinite(endHour)
    && startHour >= 0 && endHour <= 24 && endHour > startHour
  return valid ? { start: startHour, end: endHour } : { start: DEFAULT_START_HOUR, end: DEFAULT_END_HOUR }
}

export function orbitPos(date, startHour = DEFAULT_START_HOUR, endHour = DEFAULT_END_HOUR) {
  const { start, end } = activeHours(startHour, endHour)
  const hours = date.getHours() + date.getMinutes() / 60
  const pct = ((hours - start) / (end - start)) * 100
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10
}
