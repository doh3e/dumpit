// 위젯 PomodoroWidget.kt의 cycleLabel·"PAUSE"·"DONE"·PICK_LABEL·NO_TASK·pomoModeDescription과 같이 바꾼다(웹 pomodoroCycle.js pomodoroModeLabel도 같은 규칙)
export const PAUSE_LABEL = 'PAUSE';
export const DONE_LABEL = 'DONE';
export const PICK_LABEL = '집중할 일';
export const NO_TASK_LABEL = '선택 안 함';

/** total이 없거나 0 이하(무한 세트)면 번호만 */
export function cycleLabel(mode: 'FOCUS' | 'BREAK', index: number, total: number | null): string {
  if (total == null || total <= 0) return `${mode} ${index}`;
  return `${mode} ${Math.min(index, total)}/${total}`;
}

export function spokenModeLabel(label: string): string {
  if (label === PAUSE_LABEL) return '일시정지';
  if (label === DONE_LABEL) return '완료';
  return label.replace('FOCUS', '집중').replace('BREAK', '휴식');
}
