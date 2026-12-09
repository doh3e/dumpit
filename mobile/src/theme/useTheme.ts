import { useContext } from 'react';
import { useColorScheme } from 'react-native';
import { composeTheme } from './compose';
import { ThemeContext } from './context';
import type { PomoColors } from './skins';
import type { Palette } from './tokens';
import { fonts as defaultFonts, type Fonts } from './typography';

type ThemeValue = {
  colors: Palette;
  pomo: PomoColors;
  fonts: Fonts;
  scheme: 'light' | 'dark';
  bgPattern: number | null;
  chromeDeco: number | null;
  /** CHROME 스킨 장착 여부 — 미장착이면 앱바를 투명하게 둔다 */
  chromeEquipped: boolean;
};

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'; // 훅 규칙상 항상 호출
  if (ctx) {
    return {
      colors: ctx.colors, pomo: ctx.pomo, fonts: ctx.fonts, scheme: ctx.scheme,
      bgPattern: ctx.bgPattern, chromeDeco: ctx.chromeDeco, chromeEquipped: ctx.chromeEquipped,
    };
  }
  const { colors, pomo, bgPattern, chromeDeco, chromeEquipped } = composeTheme(system, null);
  return { colors, pomo, fonts: defaultFonts, scheme: system, bgPattern, chromeDeco, chromeEquipped };
}
