/**
 * 시안 phone24(360×780)에서 계산한 홈 치수. 한 화면 규칙 계산과 스타일이 같은 값을 쓴다.
 * 시안은 블록 배치라 궤도선 아래 6과 머리줄 위 10이 겹쳐 10이 된다. RN은 여백을 겹치지 않으므로
 * 궤도선에는 아래 여백을 두지 않고 listHeadTop 하나로 쓴다.
 */
export const HOME = {
  appBar: 50, contentPadTop: 8, dayTitleLine: 24, dayTitleGap: 16,
  heroPad: 16, heroLabelLine: 19, heroTitleLine: 25, heroGap: 4, heroDueLine: 21, heroDescLine: 19,
  orbitHeight: 74, orbitTop: 24,
  listHeadHeight: 32, listHeadTop: 8, tabBand: 32, tabTop: 8, tabBottom: 8,
  rowPadV: 4, rowTitleLine: 23, rowMetaLine: 21, rowMinHeight: 54, rowDivider: 2,
} as const;

/** stackHeader: 탭바 없는 쌓인 화면(brain-dump)의 ← + 제목 머리줄(시안 dump_v1 .phone .hdr) */
export const SHELL = { statusBar: 28, tabBar: 56, gestureBar: 16, strip: 51, screenH: 780, stackHeader: 56 } as const;

/**
 * brain-dump 쌓인 화면(시안 dump_v1 .pc 여백 4 16 0). 첫 화면 계산(테스트)과 스타일이 같은 값을 쓴다.
 * 머리줄 좌우는 보이는 ←(48 상자 가운데 24)와 오른쪽 글자 링크(TextLink 안쪽 8)의 끝이 본문 16 선에 오는 값이다.
 */
export const DUMP_SCREEN = { headerLeft: 4, headerRight: 8, bodyTop: 4, bodyX: 16 } as const;

/** 히어로가 가장 클 때(제목 2줄·마감·설명 모두 있음)의 높이 */
export function heroMaxHeight(): number {
  return 2 * HOME.heroPad + HOME.heroLabelLine + HOME.heroGap + 2 * HOME.heroTitleLine
    + HOME.heroGap + HOME.heroDueLine + HOME.heroGap + HOME.heroDescLine;
}

/** 홈 본문 위 끝부터 목록 rows번째 행 아래 끝까지의 높이(하루 제목·히어로 최대·궤도선·머리줄·탭 띠 포함) */
export function foldBottom(rows = 3): number {
  const row = Math.max(HOME.rowMinHeight, 2 * HOME.rowPadV + HOME.rowTitleLine + HOME.rowMetaLine);
  return HOME.contentPadTop + HOME.dayTitleLine + HOME.dayTitleGap
    + heroMaxHeight()
    + HOME.orbitTop + HOME.orbitHeight
    + HOME.listHeadTop + HOME.listHeadHeight
    + HOME.tabTop + HOME.tabBand + HOME.tabBottom
    + rows * row + Math.max(0, rows - 1) * HOME.rowDivider;
}

/** 360×780 기준 본문이 스크롤 없이 보이는 높이 — 상태바·앱바·탭바·제스처 바, 뽀모도로 줄이 떠 있으면 줄까지 뺀다 */
export function foldLimit(stripVisible: boolean): number {
  return SHELL.screenH - SHELL.statusBar - HOME.appBar - SHELL.tabBar - SHELL.gestureBar
    - (stripVisible ? SHELL.strip : 0);
}
