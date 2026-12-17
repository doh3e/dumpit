const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text, View } = require('react-native');

let mockTheme;
let mockWindow = { width: 360, height: 780, scale: 1, fontScale: 1 };
const mockToastShow = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('../../common/ToastProvider', () => ({ useToast: () => ({ show: mockToastShow }) }));
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { View: ReactNative.View },
    useSharedValue: (value) => ({ value }),
    useAnimatedStyle: (factory) => factory(),
    withSequence: (...values) => values.at(-1),
    withSpring: (value) => value,
  };
});

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { CHROME_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { LOGOS } = require('../../../assets/pixel/logo.generated');
const { HOME } = require('../../../layout/homeMetrics');
const { touchExtent } = require('../../../test/touch');
const { HomeAppBar } = require('../HomeAppBar');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

const usage = (remaining) => ({ used: 100 - remaining, limit: 100, remaining, resetAt: '2026-09-13T00:00:00' });
const me = { name: '덤핏', coins: 420, equipments: {} };

async function render(props = {}) {
  let tree;
  await act(async () => {
    tree = create(<HomeAppBar me={me} aiUsage={usage(85)} {...props} />);
  });
  return tree;
}

const barOf = (tree) => tree.root.find(
  (n) => n.type === View && StyleSheet.flatten(n.props.style)?.height === HOME.appBar + 24,
);

beforeEach(() => {
  setTheme();
  mockWindow = { width: 360, height: 780, scale: 1, fontScale: 1 };
  mockToastShow.mockClear();
});

describe('HomeAppBar', () => {
  it('로고·에너지·코인 순서이고 그 밖의 글자가 없다', async () => {
    const tree = await render();
    const names = tree.root
      .findAll((n) => typeof n.type === 'string' && typeof n.props.accessibilityLabel === 'string')
      .map((n) => n.props.accessibilityLabel);
    expect(names).toEqual(['덤핏', 'AI 사용량 85/100', '보유 코인 420개']);
    const visible = tree.root.findAllByType(Text).map((n) => String(n.props.children));
    expect(visible).toEqual(['85', '420']);
    expect(visible.join('')).not.toMatch(/AI|월|DUMPIT|★/);
  });

  it('스킨 없으면 바탕 투명·아래 선 없음, CHROME 스킨이면 chromeBg와 장식', async () => {
    let tree = await render();
    let style = StyleSheet.flatten(barOf(tree).props.style);
    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderBottomWidth ?? 0).toBe(0);
    expect(tree.root.findAllByType(require('react-native').Image)).toHaveLength(0);

    const code = Object.keys(CHROME_SKINS)[0];
    setTheme('light', { CHROME: `chrome.${code}` });
    tree = await render();
    style = StyleSheet.flatten(barOf(tree).props.style);
    expect(mockTheme.chromeEquipped).toBe(true);
    expect(style.backgroundColor).toBe(mockTheme.colors.chromeBg);
    expect(style.borderBottomWidth ?? 0).toBe(0);
    expect(style.paddingLeft).toBe(16);
    expect(style.paddingRight).toBe(16);
  });

  it('로고는 scale 1 글자 로고, 아이콘은 PixelGlyph energy·coin 24', async () => {
    const tree = await render();
    const svgs = tree.root.findAllByType('Svg');
    expect(svgs).toHaveLength(3);
    expect(svgs[0].props.viewBox).toBe(`0 0 ${LOGOS.text.w} ${LOGOS.text.h}`);
    expect(svgs[0].props.width).toBe(LOGOS.text.w);
    expect(svgs[1].props.width).toBe(24);
    expect(svgs[2].props.width).toBe(24);
    expect(svgs[1].findAllByType('Path').length).toBeGreaterThan(0);
  });

  it('에너지 조작은 48dp 이상', async () => {
    const tree = await render();
    const energy = tree.root.find((n) => n.props.accessibilityLabel === 'AI 사용량 85/100' && typeof n.props.onPress === 'function');
    const style = typeof energy.props.style === 'function' ? energy.props.style({ pressed: false }) : energy.props.style;
    const ext = touchExtent({ props: { style } });
    expect(ext.height).toBeGreaterThanOrEqual(48);
    expect(ext.width).toBeGreaterThanOrEqual(48);
    await act(async () => energy.props.onPress());
    expect(mockToastShow).toHaveBeenCalledWith('오늘 AI 15/100점 사용 · 자정에 초기화돼요');
  });

  it('미수신이면 -- 와 AI 사용량 확인 중, 0을 보이지 않는다', async () => {
    const tree = await render({ aiUsage: undefined });
    const names = tree.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityLabel).map((n) => n.props.accessibilityLabel);
    expect(names).toContain('AI 사용량 확인 중');
    const texts = tree.root.findAllByType(Text).map((n) => String(n.props.children));
    expect(texts).toContain('--');
    expect(texts).not.toContain('0');
    expect(tree.root.findAll((n) => typeof n.props.onPress === 'function')).toHaveLength(0);
  });

  it.each(['light', 'dark'])('%s 기본·고대비·스킨에서 숫자 글자가 바탕 위 4.5:1', async (scheme) => {
    const cases = [null, ...Object.keys(CHROME_SKINS).map((c) => ({ CHROME: `chrome.${c}` }))];
    for (const equipments of cases) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, equipments, highContrast);
        for (const remaining of [85, 25, 5]) {
          const tree = await render({ aiUsage: usage(remaining) });
          const bg = mockTheme.chromeEquipped ? mockTheme.colors.chromeBg : mockTheme.colors.bg;
          for (const text of tree.root.findAllByType(Text)) {
            expect(contrastRatio(StyleSheet.flatten(text.props.style).color, bg)).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it('130% 글자 배율·360dp 폭에서 앱바가 넘치지 않는다', async () => {
    mockWindow = { width: 360, height: 780, scale: 1, fontScale: 1.3 };
    const tree = await render({ me: { ...me, coins: 99999 }, aiUsage: usage(100) });
    const bar = StyleSheet.flatten(barOf(tree).props.style);
    // 고정 높이: 글자가 커져도 줄 높이(20)×배율이 에너지 조작 높이 안에 든다
    expect(bar.height).toBe(HOME.appBar + 24);
    const texts = tree.root.findAllByType(Text);
    for (const t of texts) {
      const s = StyleSheet.flatten(t.props.style);
      expect(t.props.numberOfLines).toBe(1);
      expect(s.lineHeight * mockWindow.fontScale).toBeLessThanOrEqual(48);
    }
    // 가로: 고정 폭 합 + 등폭 글자 추정(글자 폭 ≈ 0.6em)이 360 안에 든다
    const glyph = 24;
    const digits = (t) => String(t.props.children).length;
    const fontPx = StyleSheet.flatten(texts[0].props.style).fontSize * mockWindow.fontScale;
    const energyW = Math.max(48, glyph + 4 + digits(texts[0]) * fontPx * 0.6);
    const coinW = glyph + 4 + digits(texts[1]) * fontPx * 0.6;
    const total = bar.paddingLeft + bar.paddingRight + LOGOS.text.w + 10 + energyW + 10 + coinW;
    expect(total).toBeLessThanOrEqual(360);
  });
});
