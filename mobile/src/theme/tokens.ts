export type Palette = {
  bg: string; card: string; fg: string; sub: string;
  line: string; edge: string; chip: string;
  accent: string; onAccent: string;
  shadowHero: string; shadowSm: string;
  warn: string; starlight: string;
  /** 대표색 한 색의 단계: 진한 글자(-Text)·채움(-Fill)·옅은 바탕(-Soft)과 그 위 글자(onAccentSoft). 원색 accent는 테두리·장식 전용. 대비는 __tests__가 강제한다 */
  accentText: string; accentFill: string; accentSoft: string; onAccentSoft: string;
  // dangerText는 웹 --danger-text 패리티 토큰 — 오류 문구를 warnText에서 옮길 때 사용
  warnText: string; dangerText: string;
  /** 칩 배경(chip) 위 정적 sub 글자·플레이스홀더 — sub는 chip 위에서 4.5:1에 못 미친다 */
  subOnChip: string;
  /** 앰버·골드 채움 위 글자 — 다크 fg는 밝아서 골드 위 1.6:1이라 별도 토큰 */
  onWarn: string;
  /** 탭바·앱바 크롬 (웹 --chrome-bg/--chrome-line) — CHROME 스킨 미장착 시 card/line과 같다 */
  chromeBg: string; chromeLine: string;
};

export const palettes: { light: Palette; dark: Palette } = {
  light: {
    bg: '#F7EFDF', card: '#FFFDF6', fg: '#33271E', sub: '#726553',
    line: '#E0D2B6', edge: '#3A2C21', chip: '#F0DFBB',
    accent: '#D95F52', onAccent: '#FFFBF0',
    shadowHero: '#EBC0AC', shadowSm: '#DCC5A0',
    warn: '#D98E2B', starlight: '#E9B44C',
    accentText: '#B53528', accentFill: '#D13F30', accentSoft: '#F8DFD6', onAccentSoft: '#B53528',
    warnText: '#8C5A19', dangerText: '#AF4538', subOnChip: '#5F5445', onWarn: '#33271E',
    chromeBg: '#FFFDF6', chromeLine: '#E0D2B6',
  },
  dark: {
    bg: '#1F1B2E', card: '#2B2442', fg: '#F2E9D8', sub: '#9E94A9',
    line: '#413966', edge: '#141021', chip: '#3A3156',
    accent: '#F09355', onAccent: '#241E14',
    shadowHero: '#141021', shadowSm: '#141021',
    warn: '#E9B44C', starlight: '#E9B44C',
    accentText: '#F29F68', accentFill: '#F09355', accentSoft: '#563C46', onAccentSoft: '#F29F68',
    // subOnChip은 더 밝은 다크 chip에서도 정적 보조 글자 대비를 유지한다.
    warnText: '#E9B44C', dangerText: '#E57B67', subOnChip: '#B5ABC0', onWarn: '#241E14',
    chromeBg: '#2B2442', chromeLine: '#413966',
  },
};

/** 사용자 선택 고대비 — 스킨 합성 뒤 마지막에 덮는다 (웹 [data-contrast="high"] 대응). accentSoft·onAccentSoft는 composeTheme이 accentFill·onAccent로 맞춘다 */
export const highContrast: { light: Partial<Palette>; dark: Partial<Palette> } = {
  light: {
    fg: '#1A120C', sub: '#53493C', line: '#987B40', edge: '#1A120C',
    accentText: '#932B20', accentFill: '#932B20',
    warnText: '#684313', dangerText: '#803229', subOnChip: '#1A120C',
  },
  dark: {
    fg: '#FFFFFF', sub: '#C9C2D2', line: '#8479B4', edge: '#000000',
    accentText: '#F2A16B', accentFill: '#F2A16B', subOnChip: '#FFFFFF',
  },
};

/** 뽀모도로는 전역 테마와 독립된 팔레트 — POMODORO 스킨 장착 시에만 바뀐다 (웹 --pomo-* 동일). 집중=fill, 휴식=soft 바탕+text 글자 */
export const pomoDefaults = {
  light: { focus: '#D13F30', rest: '#F8DFD6', restText: '#B53528', ring: '#E0D2B6', soft: '#F7EFDF' },
  dark: { focus: '#F09355', rest: '#563C46', restText: '#F29F68', ring: '#413966', soft: '#1F1B2E' },
};

/** 웹 .btn-retro/.card-retro의 오프셋 하드 섀도. RN 0.76+ boxShadow 사용. */
export function retroShadow(size: 3 | 5, color: string): { boxShadow: string } {
  return { boxShadow: `${size}px ${size}px 0px ${color}` };
}
