import { SKIN_HIGH_CONTRAST } from '../../theme/compose';
import { BG_SKINS, POMO_SKINS, type SkinKey } from '../../theme/skins';
import { highContrast, palettes } from '../../theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('fs');

// tsconfig types가 jest뿐이라 Node 전역이 선언돼 있지 않다 — cwd에 기대지 않으려고 __dirname을 쓴다
declare const __dirname: string;

const WIDGET_THEME_KT = `${__dirname}/../../../modules/dumpit-widget/android/src/main/java/kr/dumpit/widget/WidgetTheme.kt`;

/** WPalette에서 파생 토큰(pxLine·pxDot·accentDrop)을 뺀 필드 — 위젯에 없는 키(subOnChip 등)는 비교하지 않는다 */
const WIDGET_FIELDS = [
  'bg', 'card', 'fg', 'sub', 'line', 'edge', 'chip',
  'onAccent', 'accentFill', 'accentText', 'accentSoft', 'onAccentSoft',
  'warn', 'warnText', 'dangerText',
];
const POMO_FIELDS = ['focus', 'onFocus', 'rest', 'restText'];
const SCHEMES = ['light', 'dark'] as const;

type Table = Record<string, string>;

function pick(source: object, fields: string[]): Table {
  const values = source as Record<string, string | undefined>;
  return Object.fromEntries(
    fields.flatMap((field) => (values[field] === undefined ? [] : [[field, values[field].toUpperCase()]])),
  );
}

/** `// sync:<표>:<키>:<light|dark>` 표지 바로 아래 호출을 첫 `)` 줄까지 읽어 이름 = "#hex" 쌍을 모은다 */
function kotlinTables(source: string): { tables: Record<string, Table>; duplicates: string[] } {
  const lines = source.split(/\r?\n/);
  const tables: Record<string, Table> = {};
  const duplicates: string[] = [];
  lines.forEach((line, index) => {
    const marker = line.match(/^\s*\/\/ sync:(\w+:\w+:(?:light|dark))\s*$/);
    if (!marker) return;
    const key = marker[1];
    if (key in tables) duplicates.push(key);
    const end = lines.findIndex((candidate, at) => at > index && candidate.includes(')'));
    const body = end < 0 ? '' : lines.slice(index + 1, end + 1).join('\n');
    tables[key] = Object.fromEntries(
      [...body.matchAll(/(\w+)\s*=\s*"(#[0-9A-Fa-f]{6})"/g)].map(([, name, hex]) => [name, hex.toUpperCase()]),
    );
  });
  return { tables, duplicates };
}

function appTables(): Record<string, Table> {
  const tables: Record<string, Table> = {};
  for (const scheme of SCHEMES) {
    tables[`palette:base:${scheme}`] = pick(palettes[scheme], WIDGET_FIELDS);
    tables[`hc:base:${scheme}`] = pick(highContrast[scheme], WIDGET_FIELDS);
    for (const skin of Object.keys(SKIN_HIGH_CONTRAST) as SkinKey[]) {
      tables[`skinhc:${skin}:${scheme}`] = pick(SKIN_HIGH_CONTRAST[skin][scheme], WIDGET_FIELDS);
    }
    for (const skin of Object.keys(BG_SKINS) as SkinKey[]) {
      tables[`bg:${skin}:${scheme}`] = pick(BG_SKINS[skin][scheme], WIDGET_FIELDS);
    }
    for (const skin of Object.keys(POMO_SKINS) as SkinKey[]) {
      tables[`pomo:${skin}:${scheme}`] = pick(POMO_SKINS[skin][scheme], POMO_FIELDS);
    }
  }
  return tables;
}

describe('WidgetTheme.kt 색 표는 앱 토큰과 같다', () => {
  const kotlin = kotlinTables(readFileSync(WIDGET_THEME_KT, 'utf8'));
  const app = appTables();

  it('표지가 빠지거나 남거나 겹치지 않는다', () => {
    expect(kotlin.duplicates).toEqual([]);
    expect(Object.keys(kotlin.tables).sort()).toEqual(Object.keys(app).sort());
  });

  it('기본 팔레트 표는 위젯 필드 15개를 모두 적는다', () => {
    expect(Object.keys(app['palette:base:light'])).toHaveLength(WIDGET_FIELDS.length);
    expect(Object.keys(app['palette:base:dark'])).toHaveLength(WIDGET_FIELDS.length);
  });

  it.each(Object.keys(app))('%s', (key) => {
    expect(kotlin.tables[key]).toEqual(app[key]);
  });
});
