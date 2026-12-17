import { foldBottom, foldLimit, heroMaxHeight, HOME, SHELL } from '../homeMetrics';

describe('homeMetrics', () => {
  it('히어로 최대 높이 = 여백 2 + 라벨 + 제목 2줄 + 마감 + 설명(사이 간격 3) = 153', () => {
    expect(heroMaxHeight()).toBe(153);
    expect(heroMaxHeight()).toBe(
      2 * HOME.heroPad + HOME.heroLabelLine + HOME.heroGap + 2 * HOME.heroTitleLine
      + HOME.heroGap + HOME.heroDueLine + HOME.heroGap + HOME.heroDescLine,
    );
  });

  it('본문 위부터 셋째 행 아래까지 553, 행이 늘면 행 높이 54 + 점선 2씩', () => {
    // 궤도선 아래는 시안처럼 여백이 겹치지 않게 listHeadTop 하나로 쓴다
    expect(foldBottom(3)).toBe(553);
    expect(foldBottom()).toBe(553);
    expect(foldBottom(4) - foldBottom(3)).toBe(2 * HOME.rowPadV + HOME.rowTitleLine + HOME.rowMetaLine + HOME.rowDivider);
  });

  it('접힘선 — 360×780에서 상태바·앱바·탭바·제스처 바(·줄)를 뺀 높이', () => {
    expect(foldLimit(false)).toBe(630);
    expect(foldLimit(true)).toBe(579);
    expect(foldLimit(false) - foldLimit(true)).toBe(SHELL.strip);
  });

  it('한 화면 규칙: 360×780에서 셋째 행 아래가 줄이 떠 있어도 접힘선 위', () => {
    expect(foldBottom(3)).toBeLessThanOrEqual(foldLimit(true));
    expect(foldBottom(3)).toBeLessThanOrEqual(foldLimit(false));
  });
});
