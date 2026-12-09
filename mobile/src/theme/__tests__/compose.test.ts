import { composeTheme } from '../compose';
import { contrastRatio } from '../contrast';
import { mixHex } from '../mix';
import { BG_SKINS, CHROME_SKINS, POMO_SKINS, skinKey, type SkinKey } from '../skins';
import { highContrast, palettes, pomoDefaults, type Palette } from '../tokens';

jest.mock('../../auth/AuthContext', () => ({}), { virtual: true });

// tokens.test.ts와 같은 본문 — Jest는 expect(actual, message)를 지원하지 않아 라벨을 직접 던진다
function expectMin(fg: string, bg: string, min: number, label: string) {
  const ratio = contrastRatio(fg, bg);
  if (!(ratio >= min)) {
    throw new Error(`${label}: ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`);
  }
  expect(ratio).toBeGreaterThanOrEqual(min);
}

const SKIN_KEYS = Object.keys(BG_SKINS) as SkinKey[];
const BACKGROUNDS = [null, ...SKIN_KEYS.map((skin) => `bg.${skin}`)];
const CHROMES = [null, ...SKIN_KEYS.map((skin) => `chrome.${skin}`)];

describe('skinKey', () => {
  it('아이템 코드의 마지막 세그먼트를 스킨 키로 쓴다 (웹 applySkins 규칙)', () => {
    expect(skinKey('bg.ocean')).toBe('ocean');
    expect(skinKey('chrome.wood')).toBe('wood');
    expect(skinKey('pomo.candy')).toBe('candy');
  });

  it('미장착·미지 코드는 null', () => {
    expect(skinKey(null)).toBeNull();
    expect(skinKey(undefined)).toBeNull();
    expect(skinKey('bg.nonexistent')).toBeNull();
    expect(skinKey('planet.crimson')).toBeNull();
  });
});

describe('composeTheme', () => {
  it('미장착이면 기본 팔레트 그대로', () => {
    const { colors, pomo, bgPattern, chromeDeco, chromeEquipped } = composeTheme('light', null);
    const p = palettes.light;
    expect(colors).toMatchObject(p);
    expect({
      pxLine: colors.pxLine, pxDot: colors.pxDot, highlight: colors.highlight,
      accentDrop: colors.accentDrop, gcal: colors.gcal,
    }).toEqual({
      pxLine: p.edge,
      pxDot: mixHex(p.line, p.edge, 0.8),
      highlight: mixHex(p.accent, p.card, 0.42),
      accentDrop: mixHex(p.accentFill, p.edge, 0.62),
      gcal: '#5B84AE',
    });
    expect(pomo).toEqual({
      focus: p.accentFill, onFocus: p.onAccent, rest: p.accentSoft, restText: p.onAccentSoft,
      restLine: p.accentText, ring: pomoDefaults.light.ring, soft: pomoDefaults.light.soft,
    });
    expect(bgPattern).toBeNull();
    expect(chromeDeco).toBeNull();
    expect(chromeEquipped).toBe(false);
  });

  it('pxLine: 라이트 = edge, 다크 = 크림 50%, 다크 고대비 = 크림 78%', () => {
    expect(composeTheme('light', null).colors.pxLine).toBe('#3A2C21');
    expect(composeTheme('light', null, { highContrast: true }).colors.pxLine).toBe('#1A120C');
    expect(composeTheme('dark', null).colors.pxLine).toBe('#8F878D');
    expect(composeTheme('dark', null, { highContrast: true }).colors.pxLine).toBe('#C6BEB7');
    // 배경 스킨이 card를 바꾸므로 파생은 합성 뒤에 계산된다
    expect(composeTheme('dark', { BACKGROUND: 'bg.ocean' }).colors.pxLine).toBe('#888E8C');
    expect(composeTheme('light', { BACKGROUND: 'bg.ocean' }).colors.pxLine).toBe(BG_SKINS.ocean.light.edge);
  });

  // 목록은 bg 위에 놓이므로 체크 상자·계단 테두리의 실제 이웃은 bg다
  it('8 배경 × 라이트/다크 × 일반/고대비에서 pxLine이 bg 위 3:1 이상', () => {
    const failures: string[] = [];
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const hc of [false, true]) {
          const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: hc }).colors;
          const ratio = contrastRatio(c.pxLine, c.bg);
          if (ratio < 3) {
            failures.push(`${background ?? 'default'}/${scheme}/${hc ? 'high' : 'normal'} ${c.pxLine} on ${c.bg} = ${ratio.toFixed(2)}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('8 배경 × 라이트/다크 × 일반/고대비에서 fg가 highlight 위 4.5:1(고대비 7:1) 이상', () => {
    const failures: string[] = [];
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const hc of [false, true]) {
          const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: hc }).colors;
          expect(c.highlight).toBe(mixHex(c.accent, c.card, hc ? 0.31 : 0.42));
          const min = hc ? 7 : 4.5;
          const ratio = contrastRatio(c.fg, c.highlight);
          if (ratio < min) {
            failures.push(`${background ?? 'default'}/${scheme}/${hc ? 'high' : 'normal'} ${c.fg} on ${c.highlight} = ${ratio.toFixed(2)} < ${min}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('CHROME 스킨을 끼웠을 때만 chromeEquipped', () => {
    expect(composeTheme('light', null).chromeEquipped).toBe(false);
    expect(composeTheme('light', { BACKGROUND: 'bg.ocean', POMODORO: 'pomo.ocean' }).chromeEquipped).toBe(false);
    expect(composeTheme('light', { CHROME: 'chrome.deleted-skin' }).chromeEquipped).toBe(false);
    for (const scheme of ['light', 'dark'] as const) {
      for (const name of SKIN_KEYS) {
        expect(composeTheme(scheme, { CHROME: `chrome.${name}` }).chromeEquipped).toBe(true);
        expect(composeTheme(scheme, { CHROME: `chrome.${name}` }, { highContrast: true }).chromeEquipped).toBe(true);
      }
    }
  });

  it('pomo.onFocus는 스킨 없으면 onAccent, 스킨이면 표 값이고 focus 위 4.5:1 이상', () => {
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const hc of [false, true]) {
          const { colors: c, pomo } = composeTheme(
            scheme, background ? { BACKGROUND: background } : null, { highContrast: hc },
          );
          const label = `${background ?? 'default'} ${scheme} ${hc ? 'hc' : 'normal'}`;
          expect({ label, onFocus: pomo.onFocus }).toEqual({ label, onFocus: c.onAccent });
          expectMin(pomo.onFocus, pomo.focus, 4.5, `${label} onFocus/focus`);
        }
      }
    }
    const table: Record<SkinKey, Record<'light' | 'dark', string>> = {
      ocean: { light: '#F4FBF9', dark: '#0F1D26' },
      lavender: { light: '#FBF9FF', dark: '#1D1630' },
      sprout: { light: '#F7FCF0', dark: '#131C0E' },
      galaxy: { light: '#F8F9FF', dark: '#12102A' },
      rose: { light: '#FFF7F8', dark: '#251318' },
      wood: { light: '#FFF9EC', dark: '#1D150A' },
      candy: { light: '#FFF6FA', dark: '#2A1220' },
    };
    for (const name of SKIN_KEYS) {
      for (const scheme of ['light', 'dark'] as const) {
        const { pomo } = composeTheme(scheme, { POMODORO: `pomo.${name}` });
        expect(pomo.onFocus).toBe(table[name][scheme]);
        expectMin(pomo.onFocus, pomo.focus, 4.5, `pomo.${name} ${scheme} onFocus/focus`);
      }
    }
  });

  it('BACKGROUND 스킨이 기본 팔레트를 덮는다', () => {
    const { colors } = composeTheme('light', { BACKGROUND: 'bg.ocean' });
    expect(colors.bg).toBe(BG_SKINS.ocean.light.bg);
    expect(colors.accent).toBe(BG_SKINS.ocean.light.accent);
  });

  it('BACKGROUND는 fg·sub를 건드리지 않는다 (웹 동일)', () => {
    const { colors } = composeTheme('light', { BACKGROUND: 'bg.galaxy' });
    expect(colors.fg).toBe(palettes.light.fg);
    expect(colors.sub).toBe(palettes.light.sub);
  });

  it('CHROME 미장착 시 크롬은 BACKGROUND가 덮은 card/line을 따라간다', () => {
    const { colors } = composeTheme('light', { BACKGROUND: 'bg.ocean' });
    expect(colors.chromeBg).toBe(BG_SKINS.ocean.light.card);
    expect(colors.chromeLine).toBe(BG_SKINS.ocean.light.line);
  });

  it('CHROME 스킨은 크롬만 덮고 배경은 두 번째로 적용된다', () => {
    const { colors } = composeTheme('light', { BACKGROUND: 'bg.ocean', CHROME: 'chrome.wood' });
    expect(colors.bg).toBe(BG_SKINS.ocean.light.bg);
    expect(colors.chromeBg).toBe(CHROME_SKINS.wood.light.chromeBg);
    expect(colors.chromeLine).toBe(CHROME_SKINS.wood.light.chromeLine);
  });

  it('8 BACKGROUND × 8 CHROME × light/dark × normal/high에서 크롬 글자가 4.5:1 이상', () => {
    const failures: string[] = [];
    for (const background of BACKGROUNDS) {
      for (const chrome of CHROMES) {
        for (const scheme of ['light', 'dark'] as const) {
          for (const highContrast of [false, true]) {
            const colors = composeTheme(
              scheme,
              {
                ...(background ? { BACKGROUND: background } : {}),
                ...(chrome ? { CHROME: chrome } : {}),
              },
              { highContrast },
            ).colors;
            for (const foreground of ['fg', 'sub'] as const) {
              const ratio = contrastRatio(colors[foreground], colors.chromeBg);
              if (ratio < 4.5) {
                failures.push(
                  `${background ?? 'default'}/${chrome ?? 'default'}/${scheme}/${highContrast ? 'high' : 'normal'} ${foreground}=${ratio.toFixed(6)}`,
                );
              }
            }
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('POMODORO는 전역 팔레트에 섞이지 않는다', () => {
    const { colors, pomo } = composeTheme('light', { POMODORO: 'pomo.rose' });
    expect(colors).toEqual(composeTheme('light', null).colors);
    expect(pomo.focus).toBe('#BD4D62');
    expect(pomo.rest).toBe('#F4E0E3');
    expect(pomo.restText).toBe('#AA3F53');
  });

  it('뽀모도로 restText/rest 4.5:1', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const name of [null, ...SKIN_KEYS]) {
        const { pomo } = composeTheme(scheme, name ? { POMODORO: `pomo.${name}` } : null);
        expectMin(pomo.restText, pomo.rest, 4.5, `${name ?? 'default'} ${scheme} restText/rest`);
      }
    }
  });

  it('뽀모도로 스킨이 없으면 고대비까지 적용된 현재 테마 색을 따른다 (8 배경 × 라이트/다크 × 일반/고대비)', () => {
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const hc of [false, true]) {
          const { colors: c, pomo } = composeTheme(
            scheme, background ? { BACKGROUND: background } : null, { highContrast: hc },
          );
          const label = `${background ?? 'default'} ${scheme} ${hc ? 'hc' : 'normal'}`;
          expect({ label, pomo }).toEqual({
            label,
            pomo: {
              focus: c.accentFill, onFocus: c.onAccent, rest: c.accentSoft, restText: c.onAccentSoft,
              restLine: c.accentText, ring: pomoDefaults[scheme].ring, soft: pomoDefaults[scheme].soft,
            },
          });
          expectMin(pomo.restText, pomo.rest, 4.5, `${label} restText/rest`);
          expectMin(pomo.restLine, c.card, 3, `${label} restLine/card`);
          expectMin(pomo.restLine, c.bg, 3, `${label} restLine/bg`);
        }
      }
    }
  });

  it('뽀모도로 스킨은 고대비와 무관하게 스킨 값을 쓰고 restLine = restText', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const name of SKIN_KEYS) {
        const normal = composeTheme(scheme, { POMODORO: `pomo.${name}` }).pomo;
        const hc = composeTheme(scheme, { POMODORO: `pomo.${name}` }, { highContrast: true }).pomo;
        expect(normal.focus).toBe(POMO_SKINS[name][scheme].focus);
        expect(normal.restLine).toBe(normal.restText);
        expect(hc).toEqual(normal);
      }
    }
  });

  it('ring을 주지 않는 스킨은 기본 ring을 유지한다', () => {
    const { pomo } = composeTheme('light', { POMODORO: 'pomo.rose' });
    expect(pomo.ring).toBe(pomoDefaults.light.ring);
  });

  it('candy 스킨은 자체 ring을 쓴다', () => {
    const { pomo } = composeTheme('dark', { POMODORO: 'pomo.candy' });
    expect(pomo.ring).toBe(POMO_SKINS.candy.dark.ring);
  });

  it('다크 스킴은 스킨의 dark 벌을 쓴다', () => {
    const { colors } = composeTheme('dark', { BACKGROUND: 'bg.candy' });
    expect(colors.bg).toBe(BG_SKINS.candy.dark.bg);
  });

  it('패턴·데코가 있는 스킨만 이미지를 내려준다', () => {
    expect(composeTheme('light', { BACKGROUND: 'bg.wood' }).bgPattern).toBeTruthy();
    expect(composeTheme('light', { BACKGROUND: 'bg.ocean' }).bgPattern).toBeNull();
    expect(composeTheme('light', { CHROME: 'chrome.galaxy' }).chromeDeco).toBeTruthy();
    expect(composeTheme('light', { CHROME: 'chrome.rose' }).chromeDeco).toBeNull();
  });

  it('미지 코드가 장착돼 있어도 기본값으로 떨어진다', () => {
    const { colors } = composeTheme('light', { BACKGROUND: 'bg.deleted-skin' });
    expect(colors).toEqual(composeTheme('light', null).colors);
    expect(colors).toMatchObject(palettes.light);
  });
});

describe('스킨 레지스트리 정합성', () => {
  const keys = Object.keys(BG_SKINS) as (keyof typeof BG_SKINS)[];

  it('세 슬롯 모두 같은 7종 키를 갖는다', () => {
    expect(keys).toHaveLength(7);
    expect(Object.keys(CHROME_SKINS).sort()).toEqual([...keys].sort());
    expect(Object.keys(POMO_SKINS).sort()).toEqual([...keys].sort());
  });

  it('모든 스킨이 light·dark 두 벌을 갖는다', () => {
    keys.forEach((k) => {
      expect(BG_SKINS[k].light.bg).toMatch(/^#[0-9A-F]{6}$/i);
      expect(BG_SKINS[k].dark.bg).toMatch(/^#[0-9A-F]{6}$/i);
      expect(CHROME_SKINS[k].light.chromeBg).toMatch(/^#[0-9A-F]{6}$/i);
      expect(CHROME_SKINS[k].dark.chromeBg).toMatch(/^#[0-9A-F]{6}$/i);
      expect(POMO_SKINS[k].light.focus).toMatch(/^#[0-9A-F]{6}$/i);
      expect(POMO_SKINS[k].dark.focus).toMatch(/^#[0-9A-F]{6}$/i);
    });
  });
});

describe('composeTheme 고대비', () => {
  it('옵션이 없으면 기본 팔레트', () => {
    expect(composeTheme('light', null).colors.fg).toBe(palettes.light.fg);
  });
  it('highContrast면 글자·선 토큰이 오버레이 값', () => {
    const c = composeTheme('light', null, { highContrast: true }).colors;
    expect(c.fg).toBe(highContrast.light.fg);
    expect(c.line).toBe(highContrast.light.line);
    expect(c.accentText).toBe(highContrast.light.accentText);
  });
  it('스킨 위 고대비는 스킨 accent 기준 7:1 값', () => {
    const c = composeTheme('light', { BACKGROUND: 'bg.ocean' }, { highContrast: true }).colors;
    expect(c.accentText).toBe('#1F555E');
    expect(c.line).toBe('#538B7D');
    expect(c.bg).toBe('#E4EFEC');
  });
  it('다크 스킨 고대비도 스킨 대표색 기준 설계 표 값', () => {
    const c = composeTheme('dark', { BACKGROUND: 'bg.ocean' }, { highContrast: true }).colors;
    expect(c.accentText).toBe('#85C9D6');
    expect(c.accentFill).toBe('#85C9D6');
    expect(c.line).toBe('#638EAB');
    expect(c.fg).toBe('#FFFFFF');
  });
  it('8 배경 × 라이트/다크 고대비에서 accentText·accentFill 7:1, line 3:1', () => {
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: true }).colors;
        const label = `${background ?? 'default'} ${scheme} hc`;
        for (const surface of ['bg', 'card'] as const) {
          expectMin(c.accentText, c[surface], 7, `${label} accentText/${surface}`);
          expectMin(c.accentFill, c[surface], 7, `${label} accentFill/${surface}`);
        }
        expectMin(c.onAccent, c.accentFill, 7, `${label} onAccent/accentFill`);
        for (const surface of ['bg', 'card', 'chip'] as const) {
          expectMin(c.line, c[surface], 3, `${label} line/${surface}`);
        }
      }
    }
  });
  it('CHROME 스킨이 없으면 고대비에서 chromeLine이 고대비 line을 따른다', () => {
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: true }).colors;
        expect(c.chromeLine).toBe(c.line);
      }
    }
  });
  it('고대비 accentSoft = accentFill', () => {
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: true }).colors;
        expect([c.accentSoft, c.onAccentSoft]).toEqual([c.accentFill, c.onAccent]);
      }
    }
  });
  it('8 배경 × 라이트/다크 × 일반/고대비에서 dangerText가 bg·card·chip 위 4.5 이상, 라이트 고대비 bg·card는 7 이상', () => {
    const failures: string[] = [];
    for (const background of BACKGROUNDS) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const hc of [false, true]) {
          const c = composeTheme(scheme, background ? { BACKGROUND: background } : null, { highContrast: hc }).colors;
          for (const surface of ['bg', 'card', 'chip'] as const) {
            const min = scheme === 'light' && hc && surface !== 'chip' ? 7 : 4.5;
            const ratio = contrastRatio(c.dangerText, c[surface]);
            if (ratio < min) {
              failures.push(`${background ?? 'default'}/${scheme}/${hc ? 'high' : 'normal'} dangerText/${surface}=${ratio.toFixed(2)} < ${min}`);
            }
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });
  it('dangerText 값이 웹 --danger-text와 같고 다크 고대비는 다크 값을 유지한다', () => {
    expect(palettes.light.dangerText).toBe('#9E3E32');
    expect(palettes.dark.dangerText).toBe('#EA9585');
    expect(highContrast.light.dangerText).toBe('#803229');
    for (const background of BACKGROUNDS) {
      const skins = background ? { BACKGROUND: background } : null;
      expect(composeTheme('dark', skins, { highContrast: true }).colors.dangerText)
        .toBe(composeTheme('dark', skins).colors.dangerText);
    }
  });
  it('스킨 7종 라이트 고대비: 글자 토큰이 합성된 bg·card 위에서 7 이상', () => {
    const keys = Object.keys(BG_SKINS) as SkinKey[];
    expect(keys).toHaveLength(7);
    const textKeys: (keyof Palette)[] = ['fg', 'sub', 'accentText', 'warnText', 'dangerText'];
    for (const name of keys) {
      const c = composeTheme('light', { BACKGROUND: `bg.${name}` }, { highContrast: true }).colors;
      for (const k of textKeys) {
        expectMin(c[k], c.bg, 7, `${name} hc ${k}/bg`);
        expectMin(c[k], c.card, 7, `${name} hc ${k}/card`);
      }
    }
  });
});
