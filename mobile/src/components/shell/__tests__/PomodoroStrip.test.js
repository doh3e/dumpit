const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Alert, StyleSheet, Text, View } = require('react-native');

let mockTheme;
let mockSession = null;
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
let mockWindowWidth = 360;
const mockListeners = new Set();
const mockPush = jest.fn();
const mockPause = jest.fn();
const mockResume = jest.fn();
const mockReset = jest.fn();
const mockAnnounce = jest.fn();

jest.mock('../../../a11y/announce', () => ({ announce: (...a) => mockAnnounce(...a) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 780, scale: 1, fontScale: 1 }),
}));
jest.mock('expo-router', () => ({ router: { push: (...a) => mockPush(...a) } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: { View: ReactNative.View },
    FadeInDown: { duration: () => ({}) },
    FadeOutDown: { duration: () => ({}) },
  };
});
// engine(deriveState)은 실제 — 스토어는 세션 읽기·알림·조작만 바꿔 낀다
jest.mock('../../../pomodoro/store', () => ({
  getSession: () => mockSession,
  subscribe: (fn) => {
    mockListeners.add(fn);
    return () => mockListeners.delete(fn);
  },
  pauseSession: (...a) => mockPause(...a),
  resumeSession: (...a) => mockResume(...a),
  resetSession: (...a) => mockReset(...a),
}));

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { BG_SKINS, POMO_SKINS } = require('../../../theme/skins');
const { resolveFonts } = require('../../../theme/typography');
const { SHELL } = require('../../../layout/homeMetrics');
const { touchExtent } = require('../../../test/touch');
const { default: PixelGlyph } = require('../../common/PixelGlyph');
const { ConfirmDialogProvider } = require('../../common/ConfirmDialogProvider');
const { ToastProvider, useToast } = require('../../retro/ToastProvider');
const { PomodoroStrip } = require('../PomodoroStrip');

global.IS_REACT_ACT_ENVIRONMENT = true;

const T0 = new Date(2026, 11, 9, 14, 0, 0).getTime();
const TITLE = '발표 자료 초안 정리하기';
const SETTINGS = { focusMin: 25, breakMin: 5, setsTarget: 4, longBreakMin: 15, longBreakEvery: 4 };

/** 지금(T0) 기준 이번 세션이 elapsedSec만큼 흘렀다 */
const sessionAt = (elapsedSec, extra = {}) => ({
  settings: SETTINGS, anchor: T0 - elapsedSec * 1000, pausedAt: null,
  taskId: 't1', taskTitle: TITLE, lastSettled: 0, ...extra,
});
const FOCUS_18_12 = 25 * 60 - (18 * 60 + 12); // 집중 18:12 남음
const BREAK_04_12 = 25 * 60 + 48; // 휴식 04:12 남음

function setTheme(scheme = 'light', equipments = null, highContrast = false) {
  mockTheme = { ...composeTheme(scheme, equipments, { highContrast }), fonts: resolveFonts(false), scheme };
}

// 렌더 중 바깥 변수를 다시 대입하면 컴파일러 린트가 막는다 — 배열에 쌓는다
const toastApis = [];
function ToastProbe() {
  toastApis.push(useToast());
  return null;
}
const toastApi = () => toastApis[toastApis.length - 1];

let mounted = [];
function render() {
  let tree;
  act(() => {
    tree = create(
      <ToastProvider>
        <ConfirmDialogProvider>
          <PomodoroStrip />
          <ToastProbe />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
  });
  mounted.push(tree);
  return tree;
}
const emit = () => act(() => { mockListeners.forEach((fn) => fn()); });
const tick = (ms) => act(() => { jest.advanceTimersByTime(ms); });

const flat = (style) => StyleSheet.flatten(style) || {};
const styleOf = (node, pressed = false) =>
  flat(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style);
const stripOf = (tree) => tree.root.findAll((n) => n.props.testID === 'pomodoro-strip' && n.type === View)[0] ?? null;
const named = (n) => n.props.accessibilityRole === 'button';
const controls = (tree) => {
  const strip = stripOf(tree);
  return strip ? strip.findAll((n) => named(n) && !(n.parent && named(n.parent))) : [];
};
const body = (tree) => controls(tree)[0];
const control = (tree, label) => controls(tree).find((n) => n.props.accessibilityLabel === label);
const textsIn = (node) => node.findAll((n) => n.type === Text);
const textOf = (n) => [].concat(n.props.children).join('');
const visibleTexts = (tree) => (stripOf(tree) ? textsIn(stripOf(tree)).map(textOf) : []);
const fillOf = (tree) => stripOf(tree).findByProps({ testID: 'pomodoro-strip-fill' });
const trackOf = (tree) => stripOf(tree).findByProps({ testID: 'pomodoro-strip-bar' });
const toastWrap = (tree) => tree.root.findAll(
  (n) => n.type === View && flat(n.props.style).position === 'absolute' && flat(n.props.style).left === 24,
)[0];

beforeEach(() => {
  setTheme();
  jest.useFakeTimers();
  jest.setSystemTime(T0);
  mockSession = null;
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockWindowWidth = 360;
  mockListeners.clear();
  mockPush.mockReset();
  mockPause.mockReset().mockResolvedValue(undefined);
  mockResume.mockReset().mockResolvedValue(undefined);
  mockReset.mockReset();
  mockAnnounce.mockReset();
  toastApis.length = 0;
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  act(() => { for (const t of mounted) t.unmount(); });
  mounted = [];
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('하단 뽀모도로 줄', () => {
  it('세션이 없거나 DONE이면 그리지 않는다', () => {
    const tree = render();
    expect(stripOf(tree)).toBeNull();

    mockSession = sessionAt(FOCUS_18_12);
    emit();
    expect(stripOf(tree)).not.toBeNull();

    // 4세트를 다 지난 세션
    mockSession = sessionAt(4 * 25 * 60 + 3 * 5 * 60 + 10);
    emit();
    expect(stripOf(tree)).toBeNull();
  });

  it('집중: 제목 줄과 "집중 · 18:12 남음", 1초 뒤 18:11', () => {
    mockSession = sessionAt(FOCUS_18_12);
    const tree = render();
    const { colors, pomo, fonts } = mockTheme;

    expect(flat(stripOf(tree).props.style).backgroundColor).toBe(colors.card);
    const [title, status] = textsIn(body(tree));
    expect(textOf(title)).toBe(TITLE);
    expect(title.props.numberOfLines).toBe(1);
    expect(flat(title.props.style)).toMatchObject({ fontFamily: fonts.displayBold, fontSize: 12.5, lineHeight: 19, color: colors.fg });
    expect(textOf(status)).toBe('집중 · 18:12 남음');
    expect(flat(status.props.style)).toMatchObject({ fontFamily: fonts.chrome, fontSize: 11.5, lineHeight: 17, color: colors.accentText });
    for (const t of [title, status]) expect(flat(t.props.style).fontWeight).toBeUndefined();

    expect(body(tree).findByType(PixelGlyph).props).toMatchObject({ name: 'clock', size: 24 });
    expect(body(tree).props.accessibilityLabel).toBe(`${TITLE}, 집중, 19분 남음`);
    expect(body(tree).props.accessibilityHint).toBe('뽀모도로 화면 열기');

    expect(flat(trackOf(tree).props.style)).toMatchObject({ height: 3, backgroundColor: colors.line });
    expect(flat(fillOf(tree).props.style)).toMatchObject({
      height: 3, backgroundColor: pomo.focus, width: `${(FOCUS_18_12 * 100) / 1500}%`,
    });

    const pause = control(tree, '일시정지');
    expect(pause.findByType(PixelGlyph).props).toMatchObject({ name: 'pause', size: 24, color: pomo.focus });
    expect(control(tree, '그만하기').findByType(PixelGlyph).props).toMatchObject({ name: 'stop', size: 24, color: colors.fg });

    tick(1000);
    expect(textOf(textsIn(body(tree))[1])).toBe('집중 · 18:11 남음');
  });

  it('읽기 이름은 분 단위(올림)라 1초 틱에는 그대로이고 분 경계에서만 바뀐다', () => {
    mockSession = sessionAt(FOCUS_18_12);
    const tree = render();
    const name = () => body(tree).props.accessibilityLabel;
    expect(name()).toBe(`${TITLE}, 집중, 19분 남음`);
    tick(1000);
    expect(textOf(textsIn(body(tree))[1])).toBe('집중 · 18:11 남음');
    expect(name()).toBe(`${TITLE}, 집중, 19분 남음`);
    tick(10_000); // 18:01
    expect(name()).toBe(`${TITLE}, 집중, 19분 남음`);
    tick(1000); // 18:00
    expect(textOf(textsIn(body(tree))[1])).toBe('집중 · 18:00 남음');
    expect(name()).toBe(`${TITLE}, 집중, 18분 남음`);

    // 1분 아래는 "1분 미만"
    mockSession = sessionAt(0, { anchor: Date.now() - (25 * 60 - 60) * 1000 });
    emit();
    expect(name()).toBe(`${TITLE}, 집중, 1분 남음`);
    tick(1000);
    expect(textOf(textsIn(body(tree))[1])).toBe('집중 · 00:59 남음');
    expect(name()).toBe(`${TITLE}, 집중, 1분 미만 남음`);
    // 틱·단계 변화는 줄이 알리지 않는다
    expect(mockAnnounce).not.toHaveBeenCalled();
  });

  it('일시정지: "일시정지 · mm:ss 남음"이 멈추고 ▶ 다시 시작', () => {
    mockSession = sessionAt(FOCUS_18_12, { pausedAt: T0 });
    const tree = render();
    const { colors, pomo } = mockTheme;

    const status = () => textsIn(body(tree))[1];
    expect(textOf(status())).toBe('일시정지 · 18:12 남음');
    expect(flat(status().props.style).color).toBe(colors.sub);
    expect(body(tree).props.accessibilityLabel).toBe(`${TITLE}, 일시정지, 19분 남음`);
    // 일시정지 동안은 1초 틱이 없다
    expect(jest.getTimerCount()).toBe(0);
    tick(5000);
    expect(textOf(status())).toBe('일시정지 · 18:12 남음');

    expect(control(tree, '일시정지')).toBeUndefined();
    const play = control(tree, '다시 시작');
    expect(play.findByType(PixelGlyph).props).toMatchObject({ name: 'play', size: 24, color: pomo.focus });
  });

  it('휴식: 바탕 pomo.rest·글자 pomo.restText·채움 restLine, 긴 휴식도 "휴식"', () => {
    mockSession = sessionAt(BREAK_04_12);
    const tree = render();
    const { pomo } = mockTheme;

    expect(flat(stripOf(tree).props.style).backgroundColor).toBe(pomo.rest);
    const [title, status] = textsIn(body(tree));
    expect(flat(title.props.style).color).toBe(pomo.restText);
    expect(textOf(status)).toBe('휴식 · 04:12 남음');
    expect(flat(status.props.style).color).toBe(pomo.restText);
    expect(flat(fillOf(tree).props.style)).toMatchObject({ backgroundColor: pomo.restLine, width: `${(48 * 100) / 300}%` });
    expect(body(tree).findByType(PixelGlyph).props.color).toBe(pomo.restText);
    expect(control(tree, '일시정지').findByType(PixelGlyph).props.color).toBe(pomo.restText);
    expect(control(tree, '그만하기').findByType(PixelGlyph).props.color).toBe(pomo.restText);

    // 긴 휴식(15분)
    mockSession = sessionAt(BREAK_04_12, { settings: { ...SETTINGS, longBreakEvery: 1 } });
    emit();
    expect(textOf(textsIn(body(tree))[1])).toBe('휴식 · 14:12 남음');
    expect(body(tree).props.accessibilityLabel).toBe(`${TITLE}, 휴식, 15분 남음`);
    expect(flat(fillOf(tree).props.style).width).toBe(`${(48 * 100) / 900}%`);

    // 휴식 중 일시정지는 이름이 일시정지, 색은 휴식 그대로
    mockSession = sessionAt(BREAK_04_12, { pausedAt: T0 });
    emit();
    expect(textOf(textsIn(body(tree))[1])).toBe('일시정지 · 04:12 남음');
    expect(flat(textsIn(body(tree))[1].props.style).color).toBe(pomo.restText);
    expect(flat(stripOf(tree).props.style).backgroundColor).toBe(pomo.rest);
  });

  it('제목 없이 시작한 세션은 상태 줄 하나', () => {
    mockSession = sessionAt(FOCUS_18_12, { taskId: null, taskTitle: null });
    const tree = render();
    expect(textsIn(body(tree)).map(textOf)).toEqual(['집중 · 18:12 남음']);
    expect(body(tree).props.accessibilityLabel).toBe('집중, 19분 남음');
  });

  it('보이는 글자에 "뽀모도로"가 없다(힌트만 이동할 화면 이름을 쓴다)', () => {
    const cases = [
      sessionAt(FOCUS_18_12),
      sessionAt(FOCUS_18_12, { pausedAt: T0 }),
      sessionAt(BREAK_04_12),
      sessionAt(FOCUS_18_12, { taskTitle: null }),
    ];
    const tree = render();
    for (const s of cases) {
      mockSession = s;
      emit();
      const texts = visibleTexts(tree);
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) expect(t).not.toContain('뽀모도로');
      for (const c of controls(tree)) expect(c.props.accessibilityLabel).not.toContain('뽀모도로');
    }
  });

  it('본문을 누르면 /pomodoro, ❚❚ pauseSession, ▶ resumeSession, ■ 리셋 확인 Alert', async () => {
    mockSession = sessionAt(FOCUS_18_12);
    const tree = render();

    act(() => body(tree).props.onPress());
    expect(mockPush).toHaveBeenCalledWith('/pomodoro');

    // 스토어 호출이 끝난 뒤에만 알린다
    let finishPause;
    mockPause.mockReturnValueOnce(new Promise((resolve) => { finishPause = resolve; }));
    act(() => control(tree, '일시정지').props.onPress());
    expect(mockPause).toHaveBeenCalledTimes(1);
    expect(mockAnnounce).not.toHaveBeenCalled();
    await act(async () => { finishPause(); });
    expect(mockAnnounce.mock.calls).toEqual([['일시정지했어요']]);

    mockSession = sessionAt(FOCUS_18_12, { pausedAt: T0 });
    emit();
    await act(async () => { control(tree, '다시 시작').props.onPress(); });
    expect(mockResume).toHaveBeenCalledTimes(1);
    expect(mockAnnounce.mock.calls).toEqual([['일시정지했어요'], ['다시 시작했어요']]);

    act(() => control(tree, '그만하기').props.onPress());
    expect(Alert.alert).not.toHaveBeenCalled();
    const dialog = tree.root.findByProps({ testID: 'confirm-dialog' });
    const dialogTexts = dialog.findAllByType(Text).map(textOf);
    expect(dialogTexts).toContain('타이머 리셋');
    expect(dialogTexts).toContain('지금까지 완료한 세트는 정산돼요.');
    expect(mockReset).not.toHaveBeenCalled();

    // 정산 실패(오프라인)면 세션을 남기고 오류 토스트
    mockReset.mockResolvedValueOnce(false);
    const confirmBtn = dialog.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '리셋');
    await act(async () => { confirmBtn.props.onPress(); });
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(tree.root.findAll((n) => n.type === Text).map(textOf))
      .toContain('오프라인이라 완료 세트를 정산하지 못했어요. 연결 후 다시 리셋해주세요.');

    // 성공이면 토스트 없이 세션이 사라지고 줄도 사라진다
    mockReset.mockImplementationOnce(async () => { mockSession = null; mockListeners.forEach((fn) => fn()); return true; });
    act(() => control(tree, '그만하기').props.onPress());
    const dialog2 = tree.root.findByProps({ testID: 'confirm-dialog' });
    const confirmBtn2 = dialog2.find((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '리셋');
    await act(async () => { confirmBtn2.props.onPress(); });
    expect(stripOf(tree)).toBeNull();
  });

  it('일시정지·다시 시작이 실패하면 오류 토스트만 — 성공 알림은 읽지 않는다', async () => {
    mockSession = sessionAt(FOCUS_18_12);
    const tree = render();
    const toastTexts = () => tree.root.findAll((n) => n.type === Text).map(textOf).filter((t) => t === '타이머를 바꾸지 못했어요');

    mockPause.mockRejectedValueOnce(new Error('저장 실패'));
    await act(async () => { control(tree, '일시정지').props.onPress(); });
    expect(mockPause).toHaveBeenCalledTimes(1);
    expect(toastTexts()).toHaveLength(1);
    // 오류 토스트 자신이 한 번 읽는다
    expect(mockAnnounce.mock.calls).toEqual([['타이머를 바꾸지 못했어요']]);

    mockSession = sessionAt(FOCUS_18_12, { pausedAt: T0 });
    emit();
    mockResume.mockRejectedValueOnce(new Error('저장 실패'));
    await act(async () => { control(tree, '다시 시작').props.onPress(); });
    expect(mockResume).toHaveBeenCalledTimes(1);
    expect(mockAnnounce.mock.calls).toEqual([['타이머를 바꾸지 못했어요'], ['타이머를 바꾸지 못했어요']]);
  });

  it('▶·■는 44×48, 본문은 높이 48, 전체 높이 51', () => {
    for (const width of [320, 360]) {
      mockWindowWidth = width;
      mockSession = sessionAt(FOCUS_18_12);
      const tree = render();
      const strip = stripOf(tree);
      const stripStyle = flat(strip.props.style);
      expect(stripStyle.height).toBe(SHELL.strip);
      expect(flat(trackOf(tree).props.style).height + flat(strip.findByProps({ testID: 'pomodoro-strip-row' }).props.style).height)
        .toBe(SHELL.strip);

      // 위 2dp 선은 상자 밖(위)에 그린다 — 시안 box-shadow 0 -2px. 시안의 진한 선에 가까운 pxLine
      const line = strip.findByProps({ testID: 'pomodoro-strip-line' });
      expect(flat(line.props.style)).toMatchObject({
        position: 'absolute', top: -2, height: 2, left: 0, right: 0, backgroundColor: mockTheme.colors.pxLine,
      });

      for (const label of ['일시정지', '그만하기']) {
        expect(touchExtent({ props: { style: styleOf(control(tree, label)) } })).toEqual({ width: 44, height: 48 });
      }
      const bodyStyle = styleOf(body(tree));
      expect(bodyStyle.flex).toBe(1);
      expect(bodyStyle.height).toBe(48);
      // 조상이 잘라 내지 않는다
      for (const c of controls(tree)) {
        for (let p = c.parent; p; p = p.parent) {
          if (typeof p.type === 'string' || p.type === View) expect(flat(p.props.style).overflow).not.toBe('hidden');
        }
      }
      act(() => tree.unmount());
      mounted = mounted.filter((t) => t !== tree);
    }
  });

  it('줄 글자는 한 줄이고, 글자를 키워도 두 줄이 48 안에 든다', () => {
    mockSession = sessionAt(FOCUS_18_12);
    const tree = render();
    const [title, status] = textsIn(body(tree));
    for (const t of [title, status]) {
      expect(t.props.numberOfLines).toBe(1);
      expect(t.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(1);
    }
    const lines = flat(title.props.style).lineHeight * title.props.maxFontSizeMultiplier
      + flat(status.props.style).lineHeight * status.props.maxFontSizeMultiplier;
    expect(lines).toBeLessThanOrEqual(48);
  });

  it('누르면 chip 바탕에 fg — 어느 상태든 4.5:1', () => {
    for (const s of [sessionAt(FOCUS_18_12), sessionAt(BREAK_04_12)]) {
      mockSession = s;
      const tree = render();
      const { colors } = mockTheme;
      for (const c of controls(tree)) {
        expect(styleOf(c, true).backgroundColor).toBe(colors.chip);
        let pressed;
        act(() => { pressed = create(<>{c.props.children({ pressed: true })}</>); });
        for (const g of pressed.root.findAllByType(PixelGlyph)) expect(g.props.color).toBe(colors.fg);
        for (const t of pressed.root.findAllByType(Text)) expect(flat(t.props.style).color).toBe(colors.fg);
        act(() => pressed.unmount());
      }
      expect(contrastRatio(colors.fg, colors.chip)).toBeGreaterThanOrEqual(4.5);
      act(() => tree.unmount());
      mounted = mounted.filter((t) => t !== tree);
    }
  });

  it('앞에서 마지막 세트가 끝나면 알림 없이도 줄이 사라지고 토스트가 내려온다', () => {
    mockSession = sessionAt(25 * 60 - 2, { settings: { ...SETTINGS, setsTarget: 1 } });
    const tree = render();
    act(() => toastApi().error('정산 실패'));
    expect(stripOf(tree)).not.toBeNull();
    expect(flat(toastWrap(tree).props.style).bottom).toBe(84 + SHELL.strip);

    tick(2000);
    expect(stripOf(tree)).toBeNull();
    expect(flat(toastWrap(tree).props.style).bottom).toBe(84);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('ToastProvider', () => {
  it('줄이 보이면 아래 위치가 51 올라간다', () => {
    mockInsets = { top: 0, right: 0, bottom: 16, left: 0 };
    const tree = render();
    act(() => toastApi().error('안내'));
    expect(flat(toastWrap(tree).props.style).bottom).toBe(16 + 84);

    mockSession = sessionAt(FOCUS_18_12, { pausedAt: T0 });
    emit();
    expect(flat(toastWrap(tree).props.style).bottom).toBe(16 + 84 + SHELL.strip);

    mockSession = null;
    emit();
    expect(flat(toastWrap(tree).props.style).bottom).toBe(16 + 84);
  });
});

describe('줄 색 대비', () => {
  it.each(['light', 'dark'])('%s 기본·고대비·스킨: 휴식 글자 restText가 rest 위 4.5:1, 집중·일시정지 글자가 card 위 4.5:1', (scheme) => {
    const equipmentCases = [
      null,
      ...Object.keys(BG_SKINS).map((skin) => ({ BACKGROUND: `bg.${skin}` })),
      ...Object.keys(POMO_SKINS).map((skin) => ({ POMODORO: `pomo.${skin}` })),
      { BACKGROUND: 'bg.galaxy', POMODORO: 'pomo.candy' },
    ];
    const ratio = (tree, i) => {
      const bg = flat(stripOf(tree).props.style).backgroundColor;
      return contrastRatio(flat(textsIn(body(tree))[i].props.style).color, bg);
    };
    for (const equipments of equipmentCases) {
      for (const highContrast of [false, true]) {
        setTheme(scheme, equipments, highContrast);
        const where = `${scheme} ${JSON.stringify(equipments)} hc=${highContrast}`;
        mockSession = sessionAt(BREAK_04_12);
        const tree = render();
        expect([where, ratio(tree, 0) >= 4.5, ratio(tree, 1) >= 4.5]).toEqual([where, true, true]);

        mockSession = sessionAt(FOCUS_18_12);
        emit();
        expect([where, ratio(tree, 0) >= 4.5, ratio(tree, 1) >= 4.5]).toEqual([where, true, true]);

        mockSession = sessionAt(FOCUS_18_12, { pausedAt: T0 });
        emit();
        expect([where, ratio(tree, 1) >= 4.5]).toEqual([where, true]);
        act(() => tree.unmount());
        mounted = mounted.filter((t) => t !== tree);
      }
    }
  });
});
