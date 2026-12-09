import { palettes, pomoDefaults } from '../tokens';
import { fonts } from '../typography';
import { useTheme } from '../useTheme';

// react-native 전체를 모킹하면 jest-expo 셋업이 깨지므로 useColorScheme 모듈만 교체
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(),
}));
// 렌더 밖 직접 호출 테스트 — ThemeProvider 부재(ctx null) 폴백 경로를 검증한다
jest.mock('react', () => ({ ...jest.requireActual('react'), useContext: () => null }));

const mocked = jest.requireMock<{
  default: jest.MockedFunction<
    () => ReturnType<typeof import('react-native').useColorScheme> | null
  >;
}>('react-native/Libraries/Utilities/useColorScheme').default;

// 뽀모도로 스킨이 없으면 테마 색을 따른다 — ring·soft만 고정 기본값
function themePomo(scheme: 'light' | 'dark') {
  const p = palettes[scheme];
  return {
    focus: p.accentFill, onFocus: p.onAccent, rest: p.accentSoft, restText: p.onAccentSoft, restLine: p.accentText,
    ring: pomoDefaults[scheme].ring, soft: pomoDefaults[scheme].soft,
  };
}

// 파생 토큰(pxLine 등) 값은 compose.test가 검증한다 — 여기서는 폴백 경로의 모양만 본다
it('dark 스킴이면 dark 팔레트', () => {
  mocked.mockReturnValue('dark');
  expect(useTheme()).toEqual({
    colors: expect.objectContaining({ ...palettes.dark, pxLine: '#8F878D' }), pomo: themePomo('dark'), fonts,
    scheme: 'dark', bgPattern: null, chromeDeco: null, chromeEquipped: false,
  });
});

it('light 스킴이면 light 팔레트', () => {
  mocked.mockReturnValue('light');
  expect(useTheme()).toEqual({
    colors: expect.objectContaining({ ...palettes.light, pxLine: palettes.light.edge }), pomo: themePomo('light'), fonts,
    scheme: 'light', bgPattern: null, chromeDeco: null, chromeEquipped: false,
  });
});

it('null(미지정)이면 light 폴백', () => {
  mocked.mockReturnValue(null);
  expect(useTheme().scheme).toBe('light');
});

it('Provider 밖에서는 스킨이 적용되지 않는다', () => {
  mocked.mockReturnValue('light');
  const { colors } = useTheme();
  expect(colors.chromeBg).toBe(palettes.light.card);
});
