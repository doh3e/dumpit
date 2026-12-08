// 값 원본: docs/superpowers/specs/2026-12-08-one-color-theme-design.md 표 — frontend/src/index.css, mobile/src/theme/tokens.ts·skins.ts·compose.ts, WidgetTheme.kt와 동기화
import { BG_SKINS, CHROME_SKINS, POMO_SKINS, skinKey, type PomoColors, type Scheme, type SkinKey } from './skins';
import { highContrast, palettes, pomoDefaults, type Palette } from './tokens';

export type Equipments = Record<string, string> | null | undefined;
export type ComposeOptions = { highContrast?: boolean };

export type ComposedTheme = {
  colors: Palette;
  pomo: PomoColors;
  bgPattern: number | null;
  chromeDeco: number | null;
};

/** 스킨 대표색 기준 7:1 글자·채움, 같은 색상(hue) 3:1 테두리. 웹 [data-skin-bg][data-contrast="high"] 블록과 동일 값 */
const SKIN_HIGH_CONTRAST: Record<SkinKey, Record<Scheme, Pick<Palette, 'accentText' | 'accentFill' | 'line'>>> = {
  ocean: {
    light: { accentText: '#1F555E', accentFill: '#1F555E', line: '#538B7D' },
    dark:  { accentText: '#85C9D6', accentFill: '#85C9D6', line: '#638EAB' },
  },
  lavender: {
    light: { accentText: '#5F3998', accentFill: '#5F3998', line: '#8B6FB1' },
    dark:  { accentText: '#C9B5EE', accentFill: '#C9B5EE', line: '#8B7DB3' },
  },
  rose: {
    light: { accentText: '#853241', accentFill: '#853241', line: '#B26875' },
    dark:  { accentText: '#EEA7B4', accentFill: '#EEA7B4', line: '#A07A86' },
  },
  sprout: {
    light: { accentText: '#3B5826', accentFill: '#3B5826', line: '#638D3C' },
    dark:  { accentText: '#A2CA88', accentFill: '#A2CA88', line: '#6D9462' },
  },
  galaxy: {
    light: { accentText: '#3B43A1', accentFill: '#3B43A1', line: '#7078C0' },
    dark:  { accentText: '#A0A7EB', accentFill: '#A0A7EB', line: '#746EAF' },
  },
  wood: {
    light: { accentText: '#634524', accentFill: '#634524', line: '#94723A' },
    dark:  { accentText: '#D2AB77', accentFill: '#D2AB77', line: '#93774F' },
  },
  candy: {
    light: { accentText: '#941C46', accentFill: '#941C46', line: '#C05C88' },
    dark:  { accentText: '#F29EBB', accentFill: '#F29EBB', line: '#A36D8D' },
  },
};

/** 장착 스킨을 기본 팔레트에 합성한다 — 웹 CSS 캐스케이드와 같은 순서: 기본(light|dark) → BACKGROUND → CHROME → (옵션) 고대비. POMODORO는 전역 팔레트에 끼지 않고 따로 반환한다 (웹도 --pomo-* 별도 그룹). */
export function composeTheme(scheme: Scheme, equipments: Equipments, options: ComposeOptions = {}): ComposedTheme {
  const base = palettes[scheme];
  const bgKey = skinKey(equipments?.BACKGROUND);
  const chromeKey = skinKey(equipments?.CHROME);
  const pomoKey = skinKey(equipments?.POMODORO);

  const bgSkin = bgKey ? BG_SKINS[bgKey] : null;
  const chromeSkin = chromeKey ? CHROME_SKINS[chromeKey] : null;

  const withBg: Palette = { ...base, ...(bgSkin?.[scheme] ?? {}) };
  // BACKGROUND는 card/line까지 덮으므로, CHROME 미장착 시 크롬도 그 값을 따라가야 웹과 같아진다 (웹 :root의 --chrome-bg:var(--card) 참조와 동일).
  const withChrome: Palette = {
    ...withBg,
    chromeBg: chromeSkin?.[scheme].chromeBg ?? withBg.card,
    chromeLine: chromeSkin?.[scheme].chromeLine ?? withBg.line,
  };

  // 고대비는 마지막에 — 스킨이 bg/card를 바꿔도 글자·선은 고대비 값이 이긴다.
  // 고대비에서는 옅은 바탕을 쓰지 않는다(웹 --accent-soft:var(--accent-fill), --on-accent-soft:var(--on-accent)).
  let colors: Palette = withChrome;
  if (options.highContrast) {
    const hc: Palette = { ...withChrome, ...highContrast[scheme], ...(bgKey ? SKIN_HIGH_CONTRAST[bgKey][scheme] : {}) };
    colors = { ...hc, accentSoft: hc.accentFill, onAccentSoft: hc.onAccent };
    // CHROME 미장착이면 웹 --chrome-line:var(--line)처럼 고대비 line을 따른다.
    if (!chromeSkin) colors = { ...colors, chromeLine: hc.line };
  }

  // 스킨이 없으면 고대비까지 적용된 최종 팔레트를 따른다(웹 :root --pomo-*: var(--accent-*)).
  const pomoSkin = pomoKey ? POMO_SKINS[pomoKey][scheme] : null;
  const pomo: PomoColors = pomoSkin
    ? { ...pomoSkin, restLine: pomoSkin.restText, ring: pomoSkin.ring ?? pomoDefaults[scheme].ring }
    : {
        focus: colors.accentFill, rest: colors.accentSoft, restText: colors.onAccentSoft, restLine: colors.accentText,
        ring: pomoDefaults[scheme].ring, soft: pomoDefaults[scheme].soft,
      };

  return {
    colors,
    pomo,
    bgPattern: bgSkin?.pattern?.[scheme] ?? null,
    chromeDeco: chromeSkin?.deco?.[scheme] ?? null,
  };
}
