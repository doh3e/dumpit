import { DONE_LABEL, PAUSE_LABEL, cycleLabel, spokenModeLabel } from '../labels';

describe('cycleLabel — 위젯 PomodoroWidget.kt cycleLabel과 같은 규칙', () => {
  it('전체가 있으면 n/전체', () => {
    expect(cycleLabel('FOCUS', 1, 4)).toBe('FOCUS 1/4');
  });

  it('번호가 전체를 넘으면 전체로 자른다', () => {
    expect(cycleLabel('FOCUS', 5, 4)).toBe('FOCUS 4/4');
  });

  it('전체가 0 이하·없음(무한 세트)이면 번호만', () => {
    expect(cycleLabel('BREAK', 2, 0)).toBe('BREAK 2');
    expect(cycleLabel('FOCUS', 3, null)).toBe('FOCUS 3');
    expect(cycleLabel('FOCUS', 3, -1)).toBe('FOCUS 3');
  });
});

describe('일시정지·완료 표시와 읽는 이름', () => {
  it('위젯과 같은 PAUSE·DONE', () => {
    expect(PAUSE_LABEL).toBe('PAUSE');
    expect(DONE_LABEL).toBe('DONE');
  });

  it('읽는 이름은 위젯 pomoModeDescription처럼 한국어로', () => {
    expect(spokenModeLabel('FOCUS 2/4')).toBe('집중 2/4');
    expect(spokenModeLabel('BREAK 1')).toBe('휴식 1');
    expect(spokenModeLabel(PAUSE_LABEL)).toBe('일시정지');
    expect(spokenModeLabel(DONE_LABEL)).toBe('완료');
  });
});
