/** 시안 phone24(360×780)에서 계산한 홈 치수. 한 화면 규칙 계산과 스타일이 같은 값을 쓴다. */
export const HOME = {
  appBar: 50, contentPadTop: 10, dayTitleLine: 24, dayTitleGap: 14,
  heroPad: 12, heroLabelLine: 19, heroTitleLine: 25, heroGap: 4, heroDueLine: 21, heroDescLine: 19,
  orbitHeight: 74, orbitTop: 20, orbitBottom: 6,
  listHeadHeight: 30, listHeadTop: 10, tabBand: 32, tabTop: 6, tabBottom: 2,
  rowPadV: 9, rowTitleLine: 23, rowMetaLine: 21, rowDivider: 2,
} as const;

export const SHELL = { statusBar: 28, tabBar: 56, gestureBar: 16, strip: 51, screenH: 780 } as const;
