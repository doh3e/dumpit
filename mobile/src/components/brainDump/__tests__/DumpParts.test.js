const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const ReactNative = require('react-native');
const { act, create } = require('react-test-renderer');

const { AccessibilityInfo, PixelRatio, StyleSheet, Text } = ReactNative;

let mockTheme;
const mockAnim = { repeats: [], cancels: [] };
const mockDismiss = jest.fn();

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 8, left: 0 }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 780, scale: 1, fontScale: 1 }),
}));
jest.mock('../../shop/PixelSprite', () => ({ PixelSprite: 'PixelSprite' }));
// 애니메이션은 값 대신 무엇을 걸었는지(단계·지연·반복)를 남긴다
jest.mock('react-native-reanimated', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: { View: 'AnimatedView' },
    useSharedValue: (initial) => ReactActual.useRef({ value: initial }).current,
    useAnimatedStyle: (factory) => factory(),
    withTiming: (toValue, config) => ({ toValue, config }),
    withDelay: (delayMs, animation) => ({ delayMs, animation }),
    withSequence: (...steps) => ({ steps }),
    withRepeat: (animation, reps) => {
      mockAnim.repeats.push({ animation, reps });
      return { animation, reps };
    },
    cancelAnimation: (shared) => mockAnim.cancels.push(shared),
  };
});
// gorhom BottomSheetModal처럼 열린 동안만 내용을 마운트한다(닫으면 언마운트). onChange는 내용이 붙은 뒤에 부른다.
jest.mock('@gorhom/bottom-sheet', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const Modal = ReactActual.forwardRef(function Modal({ children, onChange, ...props }, ref) {
    const [open, setOpen] = ReactActual.useState(false);
    const wasOpen = ReactActual.useRef(false);
    ReactActual.useImperativeHandle(ref, () => ({
      present: () => setOpen(true),
      dismiss: () => { setOpen(false); mockDismiss(); },
    }));
    ReactActual.useEffect(() => {
      if (open === wasOpen.current) return;
      wasOpen.current = open;
      onChange?.(open ? 0 : -1);
    }, [open, onChange]);
    return <View testID="bottom-sheet-modal" {...props}>{open ? children : null}</View>;
  });
  function Scroll({ children, contentContainerStyle, ...props }) {
    return <View testID="bottom-sheet-scroll-content" style={contentContainerStyle} {...props}>{children}</View>;
  }
  return { BottomSheetModal: Modal, BottomSheetScrollView: Scroll };
});

const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { resolveFonts } = require('../../../theme/typography');
const { SHELL } = require('../../../layout/homeMetrics');
const { PLANET_SPRITES, spriteFor } = require('../../../shop/spriteRegistry');
const { TASK_CATEGORIES } = require('../../../tasks/constants');
const { BAR } = require('../../../brainDump/flow');
const { MIN_TOUCH } = require('../../common/hit');
const { crispDp } = require('../../common/PixelGlyph');
const { default: PixelMark } = require('../../common/PixelMark');
const { default: SegmentBar } = require('../../common/SegmentBar');
const { default: FloatingPlanet, PLANET_STAGE, planetStage, twinkleSchedule } = require('../FloatingPlanet');
const { default: DumpProcess, PROCESS, retryCopy } = require('../DumpProcess');
const { default: PixelButton, BUTTON_SIZES } = require('../../common/PixelButton');
const { CategorySheet } = require('../CategorySheet');
const { ParentSheet } = require('../ParentSheet');
const { default: DeadlineModeRow } = require('../DeadlineModeRow');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}
setTheme();

let trees = [];
function render(el) {
  let tree;
  act(() => { tree = create(el); });
  trees.push(tree);
  return tree;
}
async function renderAsync(el) {
  let tree;
  await act(async () => { tree = create(el); });
  trees.push(tree);
  return tree;
}

beforeEach(() => {
  mockAnim.repeats = [];
  mockAnim.cancels = [];
  mockDismiss.mockClear();
  jest.spyOn(PixelRatio, 'get').mockReturnValue(2.625);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
});

afterEach(() => {
  act(() => trees.forEach((tree) => tree.unmount()));
  trees = [];
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
  setTheme();
});

const flat = (node) => {
  const style = typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style;
  return StyleSheet.flatten(style) || {};
};
const extent = (node) => {
  const s = flat(node);
  return { width: s.width ?? s.minWidth ?? 0, height: s.height ?? s.minHeight ?? 0 };
};
const textOf = (node) => [].concat(node.props.children)
  .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : (c && c.props ? textOf(c) : '')))
  .join('');
const texts = (root) => root.findAllByType(Text).filter((n) => !(n.parent && n.parent.type === Text)).map(textOf);
const byTestId = (root, id) => root.findAll((n) => typeof n.type === 'string' && n.props.testID === id);
// Pressable은 memo라 타입으로 못 찾는다 — 같은 role·onPress를 가진 조상-자손 중 가장 바깥만 고른다
function pressables(root, match) {
  const hit = (n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n);
  return root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
}
const byRole = (root, role) => pressables(root, (n) => n.props.accessibilityRole === role);
const byLabel = (root, label) => pressables(root, (n) => Boolean(n.props.accessibilityRole) && n.props.accessibilityLabel === label)[0];
const cells = (tree) => byTestId(tree.root, 'segment');
const colorOf = (cell) => flat(cell).backgroundColor;

describe('PixelMark', () => {
  it('PixelMark_plus와_chevron_경로 — 웹 PixelMark.jsx와 같은 경로, rotate는 View 회전', () => {
    const plus = render(<PixelMark name="plus" color="#111111" />);
    expect(plus.root.findByType('Path').props.d).toBe('M5 2h2v3h3v2h-3v3h-2v-3h-3v-2h3z');
    expect(plus.root.findByType('Svg').props.viewBox).toBe('0 0 12 12');
    expect(plus.root.findByType('Svg').props.width).toBe(crispDp(12, 12, 2.625));

    const chevron = render(<PixelMark name="chevron" color="#111111" />);
    expect(chevron.root.findByType('Path').props.d).toBe(
      'M2 4h2v1h-2zM3 5h2v1h-2zM4 6h2v1h-2zM5 7h2v1h-2zM6 6h2v1h-2zM7 5h2v1h-2zM8 4h2v1h-2z',
    );
    expect(byTestId(chevron.root, 'pixel-mark-rotate')).toHaveLength(0);

    const up = render(<PixelMark name="chevron" color="#111111" rotate={180} />);
    const [turn] = byTestId(up.root, 'pixel-mark-rotate');
    expect(flat(turn).transform).toEqual([{ rotate: '180deg' }]);
    expect(turn.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('SegmentBar 경고 칸·머리 깜빡임', () => {
  it('SegmentBar_warn_9_20은_경고색_12칸 — 켠 칸은 켠 색이 이긴다', () => {
    const tree = render(<SegmentBar filled={8} warn={[9, 20]} label="정리하다 멈췄어요" />);
    const all = cells(tree);
    expect(all.filter((c) => colorOf(c) === mockTheme.colors.warn)).toHaveLength(12);
    expect(all.filter((c) => colorOf(c) === mockTheme.colors.accentFill)).toHaveLength(8);
    expect(all.slice(8).every((c) => colorOf(c) === mockTheme.colors.warn)).toBe(true);

    const overlap = render(<SegmentBar filled={10} warn={[9, 20]} label="x" />);
    expect(cells(overlap).filter((c) => colorOf(c) === mockTheme.colors.accentFill)).toHaveLength(10);
    expect(cells(overlap).filter((c) => colorOf(c) === mockTheme.colors.warn)).toHaveLength(10);
  });

  it('blinkHead면 마지막 켠 칸이 0.5초마다 켜짐·꺼짐(웹 1초 주기), 다른 칸은 그대로', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    const tree = await renderAsync(<SegmentBar filled={5} label="x" blinkHead />);
    const head = () => cells(tree)[4];
    expect(colorOf(head())).toBe(mockTheme.colors.accentFill);
    act(() => jest.advanceTimersByTime(500));
    expect(colorOf(head())).toBe(mockTheme.colors.line);
    expect(cells(tree).slice(0, 4).every((c) => colorOf(c) === mockTheme.colors.accentFill)).toBe(true);
    act(() => jest.advanceTimersByTime(500));
    expect(colorOf(head())).toBe(mockTheme.colors.accentFill);
  });

  it('움직임 줄이기면 머리 칸이 깜빡이지 않고 타이머도 없다', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    const tree = await renderAsync(<SegmentBar filled={5} label="x" blinkHead />);
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(1500));
    expect(colorOf(cells(tree)[4])).toBe(mockTheme.colors.accentFill);
  });

  it('blinkHead가 없거나 켠 칸이 없으면 타이머를 걸지 않는다', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    await renderAsync(<SegmentBar filled={5} label="x" />);
    await renderAsync(<SegmentBar filled={0} label="x" blinkHead />);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('FloatingPlanet', () => {
  const sprite = PLANET_SPRITES.default;
  const body = (tree) => byTestId(tree.root, 'planet-body')[0];
  const stars = (tree) => byTestId(tree.root, 'planet-star');
  const translateY = (node) => flat(node).transform[0].translateY;

  it('FloatingPlanet_움직임_줄이기면_정적 — withRepeat 0번, 오프셋 0, 별 불투명 1, 프레임 멈춤', () => {
    const tree = render(<FloatingPlanet state="run" sprite={sprite} reduceMotion />);
    expect(mockAnim.repeats).toHaveLength(0);
    expect(translateY(body(tree))).toBe(0);
    expect(stars(tree).map((s) => flat(s).opacity)).toEqual([1, 1, 1]);
    expect(tree.root.findByType('PixelSprite').props.paused).toBe(true);
  });

  it('FloatingPlanet_rest도_정적', () => {
    const tree = render(<FloatingPlanet state="rest" sprite={sprite} reduceMotion={false} />);
    expect(mockAnim.repeats).toHaveLength(0);
    expect(translateY(body(tree))).toBe(0);
    expect(stars(tree).map((s) => flat(s).opacity)).toEqual([1, 1, 1]);
    expect(tree.root.findByType('PixelSprite').props.paused).toBe(true);
  });

  it('run이면 300ms마다 정수 물리 픽셀 계단(0→−4→0)을 끝없이, 별 셋도 끝없이 반복한다', () => {
    const tree = render(<FloatingPlanet state="run" sprite={sprite} reduceMotion={false} />);
    expect(mockAnim.repeats).toHaveLength(4);
    expect(mockAnim.repeats.every((r) => r.reps === -1)).toBe(true);
    const [bob] = mockAnim.repeats;
    const steps = bob.animation.steps;
    expect(steps.map((s) => s.delayMs)).toEqual(Array(8).fill(300));
    expect(steps.every((s) => s.animation.config.duration === 0)).toBe(true);
    const offsets = steps.map((s) => s.animation.toValue);
    expect(offsets).toEqual([-1, -2, -3, -4, -3, -2, -1, 0].map((k) => PixelRatio.roundToNearestPixel(k)));
    // 물리 픽셀로 옮기면 정수다(반 픽셀 위치 없음)
    expect(offsets.every((v) => Math.abs(v * 2.625 - Math.round(v * 2.625)) < 1e-9)).toBe(true);
    expect(tree.root.findByType('PixelSprite').props.paused).toBe(false);
  });

  it('run → rest(막대가 다 참·오류)면 애니메이션을 멈추고 오프셋 0·별 1로 돌린다', () => {
    const tree = render(<FloatingPlanet state="run" sprite={sprite} reduceMotion={false} />);
    act(() => tree.update(<FloatingPlanet state="rest" sprite={sprite} reduceMotion={false} />));
    expect(mockAnim.cancels).toHaveLength(4);
    act(() => tree.update(<FloatingPlanet state="rest" sprite={sprite} reduceMotion={false} />));
    expect(translateY(body(tree))).toBe(0);
    expect(stars(tree).map((s) => flat(s).opacity)).toEqual([1, 1, 1]);
    expect(mockAnim.repeats).toHaveLength(4);
  });

  it('별 깜빡임은 웹 박자 — 주기 안 55%~75%만 .15, 음수 지연만큼 앞당겨 시작', () => {
    const total = (s) => s.steps.reduce((sum, step) => sum + step.delayMs, 0);
    const first = twinkleSchedule(3600, 0);
    expect(first).toEqual({ initial: 1, steps: [{ delayMs: 1980, value: 0.15 }, { delayMs: 720, value: 1 }, { delayMs: 900, value: 1 }] });
    // 4.4초 주기를 1.4초 앞당김: 2.42초·3.3초 → 1.02초 뒤 .15, 0.88초 뒤 1
    const second = twinkleSchedule(4400, 1400);
    expect(second.initial).toBe(1);
    expect(second.steps.slice(0, 2)).toEqual([{ delayMs: 1020, value: 0.15 }, { delayMs: 880, value: 1 }]);
    // 3.1초 주기를 2.2초 앞당기면 흐린 구간(1.705~2.325초) 안에서 시작한다
    const third = twinkleSchedule(3100, 2200);
    expect(third.initial).toBe(0.15);
    expect(third.steps[0]).toEqual({ delayMs: 125, value: 1 });
    expect([first, second, third].map(total)).toEqual([3600, 4400, 3100]);
    for (const s of [first, second, third]) expect(s.steps[s.steps.length - 1].value).toBe(s.initial);

    render(<FloatingPlanet state="run" sprite={PLANET_SPRITES.default} reduceMotion={false} />);
    const starRuns = mockAnim.repeats.slice(1).map((r) => r.animation.steps.map((s) => ({ delayMs: s.delayMs, value: s.animation.toValue })));
    expect(starRuns).toEqual([first.steps, second.steps, third.steps]);
  });

  it('장착_코드로_그림을_고른다 — spriteFor(PLANET_SPRITES, 코드), 없으면 default', () => {
    const tree = render(
      <FloatingPlanet state="run" sprite={spriteFor(PLANET_SPRITES, 'planet.blackhole')} reduceMotion={false} />,
    );
    expect(tree.root.findByType('PixelSprite').props.sprite).toBe(PLANET_SPRITES['planet.blackhole']);
    const fallback = render(<FloatingPlanet state="rest" sprite={spriteFor(PLANET_SPRITES, 'planet.nope')} reduceMotion={false} />);
    expect(fallback.root.findByType('PixelSprite').props.sprite).toBe(PLANET_SPRITES.default);
  });

  it('행성은_crispDp(64,32,r) — 배율 2.625면 물리 160px(32의 5배), 무대가 행성을 담는다', () => {
    const tree = render(<FloatingPlanet state="rest" sprite={sprite} reduceMotion={false} />);
    const size = tree.root.findByType('PixelSprite').props.size;
    expect(size).toBe(crispDp(64, 32, 2.625));
    expect(size * 2.625).toBeCloseTo(160, 9);
    const stage = byTestId(tree.root, 'planet-stage')[0];
    expect(flat(stage)).toEqual(expect.objectContaining(planetStage(2.625)));
    expect(flat(stage).marginBottom).toBe(PLANET_STAGE.overlap);
    expect(stage.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(stage.props.accessibilityElementsHidden).toBe(true);
    // 배율 1이면 시안 그대로 112×72, 1.25면 행성 76.8을 담도록 무대가 자란다
    expect(planetStage(1)).toEqual({ width: 112, height: 72 });
    for (const r of [1, 1.25, 1.5, 2, 2.625, 3, 3.5]) {
      const planet = crispDp(64, 32, r);
      expect(planetStage(r).height).toBeGreaterThanOrEqual(PLANET_STAGE.top + planet);
      expect(planetStage(r).width).toBeGreaterThanOrEqual(PLANET_STAGE.left + planet);
    }
  });

  it('별 셋은 2dp, 색은 starlight·pxDot·starlight', () => {
    const tree = render(<FloatingPlanet state="rest" sprite={sprite} reduceMotion={false} />);
    const all = stars(tree).map(flat);
    expect(all.map((s) => s.backgroundColor)).toEqual([
      mockTheme.colors.starlight, mockTheme.colors.pxDot, mockTheme.colors.starlight,
    ]);
    expect(all.every((s) => s.width === 2 && s.height === 2)).toBe(true);
  });
});

describe('DumpProcess', () => {
  const sprite = PLANET_SPRITES.default;
  const base = {
    filled: 0, warn: null, lines: [], label: '', sprite, reduceMotion: false,
    retry: null, onRetry: () => {}, onRestart: () => {},
  };

  it('정리하는 중: 행성 run, 막대 머리 깜빡임, 로그 줄 색(진행 sub)', () => {
    const tree = render(
      <DumpProcess
        {...base}
        phase="extracting"
        filled={14}
        label="정리하는 중"
        lines={[{ text: '문장 21개로 나눴어요', tone: null }, { text: '할 일과 아이디어를 뽑는 중…', tone: 'run' }]}
      />,
    );
    expect(tree.root.findByType(FloatingPlanet).props.state).toBe('run');
    expect(tree.root.findByType(SegmentBar).props).toEqual(expect.objectContaining({ filled: 14, blinkHead: true, label: '정리하는 중' }));
    const lines = byTestId(tree.root, 'dump-log-line');
    expect(lines.map((l) => l.props.accessibilityLabel)).toEqual(['문장 21개로 나눴어요', '할 일과 아이디어를 뽑는 중…']);
    expect(flat(lines[0]).color).toBe(mockTheme.colors.fg);
    expect(flat(lines[1]).color).toBe(mockTheme.colors.sub);
    // 시안 .phone .log 13px × .log 1.6
    expect(flat(lines[0])).toEqual(expect.objectContaining({ fontSize: 13, lineHeight: 20.8 }));
    expect(texts(tree.root)).toContain('정리하는 중');
  });

  it('움직임 줄이기면 행성도 막대 머리도 멈춘다', () => {
    const tree = render(<DumpProcess {...base} phase="classifying" filled={7} label="정리하는 중" reduceMotion />);
    expect(tree.root.findByType(FloatingPlanet).props.reduceMotion).toBe(true);
    expect(tree.root.findByType(SegmentBar).props.blinkHead).toBe(false);
  });

  it('DumpProcess_뽑기_실패는_다시시도_1번_남음_전체폭', () => {
    const onRetry = jest.fn();
    const retry = retryCopy({ failedStage: 'extract', error: { kind: 'extractFailed', message: '', attemptsLeft: 1 } });
    expect(retry).toEqual({ label: '다시 시도 (1번 남음)', note: '다시 시도해도 점수는 그대로예요.' });
    const tree = render(
      <DumpProcess
        {...base}
        phase="error"
        filled={8}
        warn={[9, 20]}
        label="정리하다 멈췄어요"
        lines={[{ text: '항목을 뽑다가 멈췄어요', tone: 'err' }]}
        retry={retry}
        onRetry={onRetry}
      />,
    );
    expect(tree.root.findByType(FloatingPlanet).props.state).toBe('rest');
    expect(tree.root.findByType(SegmentBar).props.warn).toEqual([9, 20]);
    expect(tree.root.findByType(SegmentBar).props.blinkHead).toBe(false);
    expect(flat(byTestId(tree.root, 'dump-log-line')[0]).color).toBe(mockTheme.colors.warnText);
    const button = byLabel(tree.root, '다시 시도 (1번 남음)');
    expect(flat(button).alignSelf).toBe('stretch');
    expect(tree.root.findByType(PixelButton).props.size).toBe('lg');
    expect(extent(button).height).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(texts(tree.root)).toContain('다시 시도해도 점수는 그대로예요.');
    act(() => button.props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('다시 시도 안내 — 1단계 실패는 "다시 시도"와 환불 안내, 마지막 기회가 아니면 남은 횟수를 쓰지 않는다', () => {
    expect(retryCopy({ failedStage: 'classify', error: { kind: 'classifyFailed', message: '', refunded: true } }))
      .toEqual({ label: '다시 시도', note: '점수는 돌려드렸어요.' });
    expect(retryCopy({ failedStage: 'classify', error: { kind: 'timeout', message: '' } }))
      .toEqual({ label: '다시 시도', note: null });
    expect(retryCopy({ failedStage: 'classify', error: { kind: 'requestIdReused', message: '이미 쓴 요청이에요. 새로 쏟아내 주세요.' } }))
      .toEqual({ label: '다시 시도', note: '이미 쓴 요청이에요. 새로 쏟아내 주세요.' });
    expect(retryCopy({ failedStage: 'extract', error: { kind: 'timeout', message: '' } }).label).toBe('다시 시도');
  });

  it('환불: 막대 전체 경고색, 안내 한 줄, [처음부터 다시 (5점)] 전체폭, 적은 글은 그대로', () => {
    const onRestart = jest.fn();
    const tree = render(
      <DumpProcess
        {...base}
        phase="refunded"
        warn={[1, BAR.total]}
        label="정리하다 멈췄어요"
        keptText={'회의 자료 만들기\n운동 가기'}
        onRestart={onRestart}
      />,
    );
    expect(tree.root.findByType(FloatingPlanet).props.state).toBe('rest');
    expect(cells(tree).every((c) => colorOf(c) === mockTheme.colors.warn)).toBe(true);
    expect(texts(tree.root)).toEqual(expect.arrayContaining([
      '정리하지 못했어요. 점수는 돌려드렸어요.', '적은 글', '회의 자료 만들기\n운동 가기',
    ]));
    expect(byTestId(tree.root, 'dump-log-line')).toHaveLength(0);
    // 시안 .phone .keep 14px × 1.75
    const kept = tree.root.findAllByType(Text).find((n) => n.props.children === '회의 자료 만들기\n운동 가기');
    expect(flat(kept)).toEqual(expect.objectContaining({ fontSize: 14, lineHeight: 24.5 }));
    const restart = byLabel(tree.root, '처음부터 다시 (5점)');
    expect(flat(restart).alignSelf).toBe('stretch');
    expect(tree.root.findByType(PixelButton).props.size).toBe('lg');
    act(() => restart.props.onPress());
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('만료는 시간 안내, 점수가 모자라면 처음부터 다시를 막고 까닭을 적는다', () => {
    const tree = render(
      <DumpProcess {...base} phase="expired" warn={[1, BAR.total]} label="정리하다 멈췄어요" keptText="글" canAfford={false} />,
    );
    expect(texts(tree.root)).toContain('정리할 수 있는 시간이 지났어요.');
    expect(texts(tree.root)).toContain('사용 가능 횟수를 모두 사용했어요.');
    const restart = byLabel(tree.root, '처음부터 다시 (5점)');
    expect(restart.props.onPress).toBeUndefined();
    expect(restart.props.accessibilityState.disabled).toBe(true);
  });

  it('DumpProcess_첫화면_안 — 360×780에서 상태바·머리줄·제스처를 빼도 로그 끝과 다시 시도가 첫 화면 안', () => {
    const fold = SHELL.screenH - SHELL.statusBar - SHELL.stackHeader - SHELL.gestureBar;
    for (const r of [1, 1.25, 1.5, 2, 2.625, 3, 3.5]) {
      const logBottom = PROCESS.top + planetStage(r).height + PLANET_STAGE.overlap
        + PROCESS.gap + PROCESS.labelLine
        + PROCESS.gap + PROCESS.cell
        + PROCESS.gap + PROCESS.logMinHeight;
      expect(logBottom).toBeLessThanOrEqual(fold);
      const retryBottom = logBottom - PROCESS.retryPull + PROCESS.gap + BUTTON_SIZES.lg.target;
      expect(retryBottom).toBeLessThanOrEqual(fold);
    }
    // 위 계산이 그린 값과 같은 상수를 쓰는지
    const tree = render(<DumpProcess {...base} phase="extracting" filled={9} label="정리하는 중" />);
    const block = byTestId(tree.root, 'dump-process')[0];
    expect(flat(block)).toEqual(expect.objectContaining({ marginTop: PROCESS.top, gap: PROCESS.gap }));
    const label = tree.root.findAllByType(Text).find((n) => textOf(n) === '정리하는 중');
    expect(flat(label).lineHeight).toBe(PROCESS.labelLine);
    expect(tree.root.findByType(SegmentBar).props).toEqual(expect.objectContaining({ cell: PROCESS.cell, gap: PROCESS.cellGap }));
    expect(flat(byTestId(tree.root, 'dump-log')[0]).minHeight).toBe(PROCESS.logMinHeight);
    expect(BAR.total * PROCESS.cell + (BAR.total - 1) * PROCESS.cellGap).toBe(PROCESS.barWidth);
    expect(flat(byTestId(tree.root, 'dump-log')[0]).width).toBe(PROCESS.barWidth);
  });

  it('다시 시도가 있으면 로그 최소 높이를 당긴 만큼 줄여 글자가 커져도 로그를 덮지 않는다', () => {
    const tree = render(
      <DumpProcess {...base} phase="error" label="정리하다 멈췄어요" retry={{ label: '다시 시도', note: null }} />,
    );
    expect(flat(byTestId(tree.root, 'dump-log')[0]).minHeight).toBe(PROCESS.logMinHeight - PROCESS.retryPull);
  });
});

describe('CategorySheet', () => {
  async function renderSheet(props) {
    const ref = React.createRef();
    const tree = await renderAsync(<CategorySheet ref={ref} {...props} />);
    await act(async () => ref.current.present());
    return { tree, ref };
  }

  it('CategorySheet_7줄_루틴없음_48dp_고르면_onChange — 고른 줄은 accentSoft, 고르면 닫힌다', async () => {
    const onChange = jest.fn();
    const { tree } = await renderSheet({ value: 'WORK', onChange });
    const rows = byRole(tree.root, 'radio');
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual(TASK_CATEGORIES.map((c) => c.label));
    expect(rows).toHaveLength(7);
    expect(rows.map((r) => r.props.accessibilityLabel)).not.toContain('루틴');
    expect(rows.every((r) => extent(r).height >= MIN_TOUCH)).toBe(true);
    expect(rows.map((r) => r.props.accessibilityState.selected)).toEqual([true, false, false, false, false, false, false]);
    expect(flat(rows[0]).backgroundColor).toBe(mockTheme.colors.accentSoft);
    expect(flat(rows[1]).backgroundColor).not.toBe(mockTheme.colors.accentSoft);
    const glyphs = rows[5].findAll((n) => n.props.viewBox === '0 0 24 24');
    expect(glyphs).toHaveLength(1);
    const heading = tree.root.findAllByType(Text).find((n) => textOf(n) === '카테고리');
    expect(heading.props.accessibilityRole).toBe('header');
    await act(async () => rows[5].props.onPress());
    expect(onChange).toHaveBeenCalledWith('HOBBY');
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('CategorySheet_하드웨어_뒤로는_시트를_닫는다', async () => {
    const handlers = [];
    const remove = jest.fn();
    jest.spyOn(ReactNative.BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      handlers.push({ event, handler });
      return { remove };
    });
    const { tree } = await renderSheet({ value: 'WORK', onChange: jest.fn() });
    expect(handlers).toHaveLength(1);
    expect(handlers[0].event).toBe('hardwareBackPress');
    let consumed;
    await act(async () => { consumed = handlers[0].handler(); });
    expect(consumed).toBe(true);
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(byRole(tree.root, 'radio')).toHaveLength(0);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['light', false], ['dark', false], ['light', true], ['dark', true],
  ])('고른 줄 글자는 accentSoft 위 4.5:1 이상(%s, 고대비 %s)', async (scheme, highContrast) => {
    mockTheme = { ...composeTheme(scheme, null, { highContrast }), fonts: resolveFonts(false), scheme };
    const { tree } = await renderSheet({ value: 'STUDY', onChange: jest.fn() });
    const [selected] = byRole(tree.root, 'radio').filter((r) => r.props.accessibilityState.selected);
    const name = selected.findAllByType(Text).find((n) => textOf(n) === '학업');
    expect(contrastRatio(flat(name).color, mockTheme.colors.accentSoft)).toBeGreaterThanOrEqual(4.5);
  });

  it('닫기 버튼은 48dp이고 시트를 닫는다', async () => {
    const { tree } = await renderSheet({ value: 'WORK', onChange: jest.fn() });
    const close = byLabel(tree.root, '카테고리 닫기');
    expect(extent(close)).toEqual({ width: MIN_TOUCH, height: MIN_TOUCH });
    await act(async () => close.props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ParentSheet', () => {
  it('첫 줄 "없음", 고르면 key(없음은 null)로 알리고 닫는다', async () => {
    const onChange = jest.fn();
    const ref = React.createRef();
    const options = [{ key: 'i3', title: '여행 앱' }, { key: 'i5', title: '블로그 글감' }];
    const tree = await renderAsync(<ParentSheet ref={ref} value="i5" options={options} onChange={onChange} />);
    await act(async () => ref.current.present());
    const rows = byRole(tree.root, 'radio');
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual(['없음', '여행 앱', '블로그 글감']);
    expect(rows.map((r) => r.props.accessibilityState.selected)).toEqual([false, false, true]);
    expect(rows.every((r) => extent(r).height >= MIN_TOUCH)).toBe(true);
    expect(tree.root.findAllByType(Text).find((n) => textOf(n) === '머리글').props.accessibilityRole).toBe('header');
    await act(async () => rows[0].props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(null);
    await act(async () => ref.current.present());
    await act(async () => byRole(tree.root, 'radio')[1].props.onPress());
    expect(onChange).toHaveBeenLastCalledWith('i3');
  });

  it('머리글이 없으면 "없음"이 고른 줄이다', async () => {
    const ref = React.createRef();
    const tree = await renderAsync(<ParentSheet ref={ref} value={null} options={[]} onChange={jest.fn()} />);
    await act(async () => ref.current.present());
    expect(byRole(tree.root, 'radio').map((r) => r.props.accessibilityState.selected)).toEqual([true]);
  });
});

describe('DeadlineModeRow', () => {
  const chips = (tree) => byRole(tree.root, 'radio');

  it('DeadlineModeRow_AI_모드가_없다 — 오늘까지·언젠가·직접 입력, 48dp, 고른 칸 accentSoft', () => {
    const onModeChange = jest.fn();
    const tree = render(
      <DeadlineModeRow mode="TODAY" onModeChange={onModeChange} deadline="2026-12-10T23:59:00" onDeadlineChange={jest.fn()} />,
    );
    expect(chips(tree).map((c) => c.props.accessibilityLabel)).toEqual(['오늘까지', '언젠가', '직접 입력']);
    expect(texts(tree.root).join(' ')).not.toMatch(/AI/);
    expect(chips(tree).every((c) => extent(c).height >= MIN_TOUCH && extent(c).width >= MIN_TOUCH)).toBe(true);
    expect(chips(tree).map((c) => c.props.accessibilityState.selected)).toEqual([true, false, false]);
    const visual = byTestId(tree.root, 'deadline-mode-TODAY')[0];
    expect(flat(visual).backgroundColor).toBe(mockTheme.colors.accentSoft);
    expect(texts(tree.root)).toContain('오늘 밤 11시 59분 마감으로 만들어요.');
    act(() => chips(tree)[1].props.onPress());
    expect(onModeChange).toHaveBeenCalledWith('NONE');
  });

  it('도움말은 12, 항목 색 바탕 위라 fg(U37) — 언젠가는 AI 문구 없이', () => {
    const tree = render(<DeadlineModeRow mode="NONE" onModeChange={jest.fn()} deadline={null} onDeadlineChange={jest.fn()} />);
    const help = tree.root.findAllByType(Text).find((n) => textOf(n) === '기한 없는 일로 만들어요.');
    expect(flat(help)).toEqual(expect.objectContaining({ fontSize: 12, color: mockTheme.colors.fg }));
    expect(tree.root.findAllByType('DateTimePicker')).toHaveLength(0);
  });

  it('직접 입력이면 날짜·시각 2칸 DateTimeField, 고른 시각은 항목 형식(초까지)으로 알린다', () => {
    const onDeadlineChange = jest.fn();
    const tree = render(
      <DeadlineModeRow mode="CUSTOM" onModeChange={jest.fn()} deadline="2026-12-12T18:00:00" onDeadlineChange={onDeadlineChange} />,
    );
    const dateField = byLabel(tree.root, '날짜 선택, 현재 12/12 (토)');
    const timeField = byLabel(tree.root, '시각 선택, 현재 18:00');
    expect(dateField).toBeDefined();
    expect(timeField).toBeDefined();
    expect(texts(tree.root)).not.toContain('기한 없는 일로 만들어요.');
    act(() => dateField.props.onPress());
    act(() => tree.root.findByType('DateTimePicker').props.onChange({ type: 'set' }, new Date(2026, 11, 13)));
    expect(onDeadlineChange).toHaveBeenCalledWith('2026-12-13T18:00:00');
    act(() => timeField.props.onPress());
    act(() => tree.root.findByType('DateTimePicker').props.onChange({ type: 'set' }, new Date(2026, 11, 13, 9, 30)));
    expect(onDeadlineChange).toHaveBeenCalledWith('2026-12-12T09:30:00');
    act(() => byLabel(tree.root, '일시 지우기').props.onPress());
    expect(onDeadlineChange).toHaveBeenLastCalledWith(null);
  });

  it('disabled면 세 칸과 일시 선택·지우기를 막는다(확정 중)', () => {
    const tree = render(
      <DeadlineModeRow mode="CUSTOM" onModeChange={jest.fn()} deadline="2026-12-12T18:00:00" onDeadlineChange={jest.fn()} disabled />,
    );
    expect(chips(tree)).toHaveLength(3);
    for (const chip of chips(tree)) {
      expect(chip.props.onPress).toBeUndefined();
      expect(chip.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    }
    for (const label of ['날짜 선택, 현재 12/12 (토)', '시각 선택, 현재 18:00', '일시 지우기']) {
      const control = byLabel(tree.root, label);
      expect(control.props.onPress).toBeUndefined();
      expect(control.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    }
    expect(tree.root.findAllByType('DateTimePicker')).toHaveLength(0);
  });
});
