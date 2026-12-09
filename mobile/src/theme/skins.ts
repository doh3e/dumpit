// 값 원본: docs/superpowers/specs/2026-12-08-one-color-theme-design.md 표 — frontend/src/index.css, mobile/src/theme/tokens.ts·skins.ts·compose.ts, WidgetTheme.kt와 동기화
/**
 * 상점 테마 스킨 팔레트 — 웹 `frontend/src/index.css`의 스킨 블록 1:1 이식.
 * **웹 CSS 값이 바뀌면 이 파일도 함께 고칠 것.**
 *
 * 웹은 CSS 캐스케이드로 `:root → [data-skin-bg] → [data-skin-chrome]` 순서로 덮는다.
 * RN에는 CSS 변수가 없으므로 composeTheme()이 같은 순서로 팔레트를 합성한다.
 *
 * 주의: 웹 BACKGROUND 스킨은 `--fg`/`--sub`를 건드리지 않는다(본문 색은 기본 유지).
 * 앱도 동일하게 두어 웹과 화면이 갈리지 않게 한다.
 */
import type { BasePalette } from './tokens';

/** 아이템 코드(`bg.ocean` / `chrome.ocean` / `pomo.ocean`) 공통 접미사 */
export type SkinKey = 'ocean' | 'lavender' | 'rose' | 'sprout' | 'galaxy' | 'wood' | 'candy';
export type Scheme = 'light' | 'dark';

export type ChromeColors = { chromeBg: string; chromeLine: string };
/**
 * restLine = 휴식 진행 링·선(웹 --pomo-break-line). 고대비에선 restText가 채움 위 글자(크림)가 되므로 따로 둔다.
 * onFocus = focus 채움 위 글자(웹 --on-pomo-focus).
 */
export type PomoColors = {
  focus: string; onFocus: string; rest: string; restText: string; restLine: string; ring: string; soft: string;
};

type BgSkin = {
  light: Partial<BasePalette>;
  dark: Partial<BasePalette>;
  /** 배경 타일 무늬 (--bg-pattern) */
  pattern?: { light: number; dark: number };
};
type ChromeSkin = {
  light: ChromeColors;
  dark: ChromeColors;
  /** 사이드바·상단바 장식 타일 */
  deco?: { light: number; dark: number };
};
/** ring 생략 시 기본 팔레트의 line을 쓴다 (웹도 candy만 --pomo-ring을 따로 준다). restLine은 composeTheme이 restText로 채운다 */
type PomoSkinColors = Omit<PomoColors, 'ring' | 'restLine'> & { ring?: string };
type PomoSkin = { light: PomoSkinColors; dark: PomoSkinColors };

export const BG_SKINS: Record<SkinKey, BgSkin> = {
  ocean: {
    light: {
      bg: '#E4EFEC', card: '#FCFEFD', chip: '#D3E6E1', line: '#B7D4CD', edge: '#28423C',
      accent: '#2E7D8A', onAccent: '#F4FBF9',
      accentText: '#286E79', accentFill: '#2E7D8A', accentSoft: '#DBE9EB', onAccentSoft: '#286E79',
      shadowHero: '#A9CEC5', shadowSm: '#C6DDD7',
    },
    dark: {
      bg: '#152430', card: '#1E3240', chip: '#28414F', line: '#375366', edge: '#0B141C',
      accent: '#5FB8C9', onAccent: '#0F1D26',
      accentText: '#81C7D5', accentFill: '#5FB8C9', accentSoft: '#2C4F5E', onAccentSoft: '#81C7D5',
      shadowHero: '#0B141C', shadowSm: '#0B141C',
    },
  },
  lavender: {
    light: {
      bg: '#EEEAF4', card: '#FDFCFF', chip: '#E2DAEC', line: '#CBBEDC', edge: '#372C48',
      accent: '#8A63C4', onAccent: '#FBF9FF',
      accentText: '#794DBB', accentFill: '#875FC3', accentSoft: '#EAE3F5', onAccentSoft: '#794DBB',
      shadowHero: '#CDBEE2', shadowSm: '#D8CCE8',
    },
    dark: {
      bg: '#251D3A', card: '#32294E', chip: '#40355F', line: '#4F4373', edge: '#151022',
      accent: '#B79CE8', onAccent: '#1D1630',
      accentText: '#C6B1ED', accentFill: '#B79CE8', accentSoft: '#4F4270', onAccentSoft: '#C6B1ED',
      shadowHero: '#151022', shadowSm: '#151022',
    },
  },
  rose: {
    light: {
      bg: '#F5E9EA', card: '#FEFCFC', chip: '#EDD8DB', line: '#DDBCC2', edge: '#43282E',
      accent: '#C25B6E', onAccent: '#FFF7F8',
      accentText: '#AA3F53', accentFill: '#BD4D62', accentSoft: '#F4E0E3', onAccentSoft: '#AA3F53',
      shadowHero: '#E3C2C8', shadowSm: '#E9CFD4',
    },
    dark: {
      bg: '#2A1B20', card: '#3A282E', chip: '#48333A', line: '#5C424B', edge: '#170D10',
      accent: '#E8899B', onAccent: '#251318',
      accentText: '#EDA3B1', accentFill: '#E8899B', accentSoft: '#603D46', onAccentSoft: '#EDA3B1',
      shadowHero: '#170D10', shadowSm: '#170D10',
    },
  },
  sprout: {
    light: {
      bg: '#EAF2E3', card: '#FBFEF7', chip: '#DCEBCE', line: '#C2DBAA', edge: '#2F4224',
      accent: '#5C8A3C', onAccent: '#F7FCF0',
      accentText: '#4A7031', accentFill: '#547F37', accentSoft: '#E0EAD8', onAccentSoft: '#4A7031',
      shadowHero: '#BFD8A6', shadowSm: '#CFE2BA',
    },
    dark: {
      bg: '#1B2617', card: '#26351F', chip: '#31452A', line: '#40573A', edge: '#0E150B',
      accent: '#8FBF6F', onAccent: '#131C0E',
      accentText: '#A5CC8B', accentFill: '#8FBF6F', accentSoft: '#3D5331', onAccentSoft: '#A5CC8B',
      shadowHero: '#0E150B', shadowSm: '#0E150B',
    },
    pattern: {
      light: require('../../assets/shop/pattern_sprout_light.png'),
      dark: require('../../assets/shop/pattern_sprout_dark.png'),
    },
  },
  galaxy: {
    light: {
      bg: '#E9EAF6', card: '#FDFDFF', chip: '#DBDDF0', line: '#C2C5E4', edge: '#2E3050',
      accent: '#6D74C9', onAccent: '#F8F9FF',
      accentText: '#545CC0', accentFill: '#636BC5', accentSoft: '#E4E6F6', onAccentSoft: '#545CC0',
      shadowHero: '#C6C9E8', shadowSm: '#D2D5EC',
    },
    dark: {
      bg: '#151329', card: '#201D3D', chip: '#2B2750', line: '#3D3866', edge: '#0A0918',
      accent: '#8F97E8', onAccent: '#12102A',
      accentText: '#9CA3EB', accentFill: '#8F97E8', accentSoft: '#383863', onAccentSoft: '#9CA3EB',
      shadowHero: '#0A0918', shadowSm: '#0A0918',
    },
    pattern: {
      light: require('../../assets/shop/pattern_galaxy_light.png'),
      dark: require('../../assets/shop/pattern_galaxy_dark.png'),
    },
  },
  wood: {
    light: {
      bg: '#F1E5D2', card: '#FDF8EE', chip: '#E7D5B8', line: '#D6BE97', edge: '#3E2E1C',
      accent: '#A8763E', onAccent: '#FFF9EC',
      accentText: '#815A2F', accentFill: '#976A38', accentSoft: '#EDE1D1', onAccentSoft: '#815A2F',
      shadowHero: '#D9C29B', shadowSm: '#E3D2B2',
    },
    dark: {
      bg: '#241B10', card: '#2F2517', chip: '#3B2F1E', line: '#4E3F2A', edge: '#120C06',
      accent: '#C99B5C', onAccent: '#1D150A',
      accentText: '#D1A973', accentFill: '#C99B5C', accentSoft: '#513F26', onAccentSoft: '#D1A973',
      shadowHero: '#120C06', shadowSm: '#120C06',
    },
    pattern: {
      light: require('../../assets/shop/pattern_wood_light.png'),
      dark: require('../../assets/shop/pattern_wood_dark.png'),
    },
  },
  candy: {
    light: {
      bg: '#F7E7EE', card: '#FEFAFC', chip: '#F2D7E2', line: '#E5BCCE', edge: '#46243A',
      accent: '#E05C8A', onAccent: '#FFF6FA',
      accentText: '#B72357', accentFill: '#D62A66', accentSoft: '#F8D9E4', onAccentSoft: '#B72357',
      shadowHero: '#EBC4D4', shadowSm: '#F0D2DE',
    },
    dark: {
      bg: '#2A1722', card: '#3A2230', chip: '#482C3D', line: '#5E3B50', edge: '#160A11',
      accent: '#F08CAE', onAccent: '#2A1220',
      accentText: '#F29EBB', accentFill: '#F08CAE', accentSoft: '#62394C', onAccentSoft: '#F29EBB',
      shadowHero: '#160A11', shadowSm: '#160A11',
    },
    pattern: {
      light: require('../../assets/shop/pattern_candy_light.png'),
      dark: require('../../assets/shop/pattern_candy_dark.png'),
    },
  },
};

export const CHROME_SKINS: Record<SkinKey, ChromeSkin> = {
  ocean: {
    light: { chromeBg: '#E4EFEC', chromeLine: '#B7D4CD' },
    dark: { chromeBg: '#1E3240', chromeLine: '#375366' },
  },
  lavender: {
    light: { chromeBg: '#EEEAF4', chromeLine: '#CBBEDC' },
    dark: { chromeBg: '#32294E', chromeLine: '#4F4373' },
  },
  rose: {
    light: { chromeBg: '#F5E9EA', chromeLine: '#DDBCC2' },
    dark: { chromeBg: '#3A282E', chromeLine: '#5C424B' },
  },
  sprout: {
    light: { chromeBg: '#EAF2E3', chromeLine: '#C2DBAA' },
    dark: { chromeBg: '#26351F', chromeLine: '#40573A' },
    deco: {
      light: require('../../assets/shop/deco_sprout_light.png'),
      dark: require('../../assets/shop/deco_sprout_dark.png'),
    },
  },
  galaxy: {
    light: { chromeBg: '#E9EAF6', chromeLine: '#C2C5E4' },
    dark: { chromeBg: '#201D3D', chromeLine: '#3D3866' },
    deco: {
      light: require('../../assets/shop/deco_galaxy_light.png'),
      dark: require('../../assets/shop/deco_galaxy_dark.png'),
    },
  },
  wood: {
    light: { chromeBg: '#F1E5D2', chromeLine: '#D6BE97' },
    dark: { chromeBg: '#2A2118', chromeLine: '#4A3A28' },
    deco: {
      light: require('../../assets/shop/deco_wood_light.png'),
      dark: require('../../assets/shop/deco_wood_dark.png'),
    },
  },
  candy: {
    light: { chromeBg: '#F7E7EE', chromeLine: '#E5BCCE' },
    dark: { chromeBg: '#3A2230', chromeLine: '#5E3B50' },
    deco: {
      light: require('../../assets/shop/deco_candy_light.png'),
      dark: require('../../assets/shop/deco_candy_dark.png'),
    },
  },
};

export const POMO_SKINS: Record<SkinKey, PomoSkin> = {
  ocean: {
    light: { focus: '#2E7D8A', onFocus: '#F4FBF9', rest: '#DBE9EB', restText: '#286E79', soft: '#E4EFEC' },
    dark: { focus: '#5FB8C9', onFocus: '#0F1D26', rest: '#2C4F5E', restText: '#81C7D5', soft: '#1E3240' },
  },
  lavender: {
    light: { focus: '#875FC3', onFocus: '#FBF9FF', rest: '#EAE3F5', restText: '#794DBB', soft: '#EEEAF4' },
    dark: { focus: '#B79CE8', onFocus: '#1D1630', rest: '#4F4270', restText: '#C6B1ED', soft: '#32294E' },
  },
  rose: {
    light: { focus: '#BD4D62', onFocus: '#FFF7F8', rest: '#F4E0E3', restText: '#AA3F53', soft: '#F5E9EA' },
    dark: { focus: '#E8899B', onFocus: '#251318', rest: '#603D46', restText: '#EDA3B1', soft: '#3A282E' },
  },
  sprout: {
    light: { focus: '#547F37', onFocus: '#F7FCF0', rest: '#E0EAD8', restText: '#4A7031', soft: '#EAF2E3' },
    dark: { focus: '#8FBF6F', onFocus: '#131C0E', rest: '#3D5331', restText: '#A5CC8B', soft: '#1B2617' },
  },
  galaxy: {
    light: { focus: '#636BC5', onFocus: '#F8F9FF', rest: '#E4E6F6', restText: '#545CC0', soft: '#E9EAF6' },
    dark: { focus: '#8F97E8', onFocus: '#12102A', rest: '#383863', restText: '#9CA3EB', soft: '#151329' },
  },
  wood: {
    light: { focus: '#976A38', onFocus: '#FFF9EC', rest: '#EDE1D1', restText: '#815A2F', soft: '#F1E5D2' },
    dark: { focus: '#C99B5C', onFocus: '#1D150A', rest: '#513F26', restText: '#D1A973', soft: '#241B10' },
  },
  candy: {
    light: { focus: '#D62A66', onFocus: '#FFF6FA', rest: '#F8D9E4', restText: '#B72357', ring: '#F0C4D8', soft: '#FBE4EE' },
    dark: { focus: '#F08CAE', onFocus: '#2A1220', rest: '#62394C', restText: '#F29EBB', ring: '#5A3A48', soft: '#402832' },
  },
};

const SKIN_KEYS = new Set<string>(Object.keys(BG_SKINS));

/** `bg.ocean` → `ocean`. 미지 코드·미장착은 null (웹 applySkins.js의 code.split('.').pop()과 동일 규칙) */
export function skinKey(code: string | null | undefined): SkinKey | null {
  if (!code) return null;
  const key = code.split('.').pop();
  return key && SKIN_KEYS.has(key) ? (key as SkinKey) : null;
}
