const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ReactNative = require('react-native');

const { AccessibilityInfo, StyleSheet, Text } = ReactNative;

let mockTheme;
let mockWindowWidth = 360;
const mockNow = new Date(2026, 11, 9, 10, 0, 0);
const mockCreateTask = jest.fn();
const mockFetchEvents = jest.fn();
const mockToastShow = jest.fn();
const mockToastError = jest.fn();
const mockAnnounce = jest.fn();
const mockDismiss = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: 780, scale: 1, fontScale: 1 }),
}));
// gorhom BottomSheetModal처럼 열린 동안만 내용을 마운트한다(닫으면 언마운트). onChange는 내용이 붙은 뒤에 부른다.
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Modal = React.forwardRef(function Modal({ children, onChange, ...props }, ref) {
    const [open, setOpen] = React.useState(false);
    const wasOpen = React.useRef(false);
    React.useImperativeHandle(ref, () => ({
      present: () => setOpen(true),
      dismiss: () => { setOpen(false); mockDismiss(); },
    }));
    React.useEffect(() => {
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
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 8, left: 0 }) }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../../api/tasks', () => ({ createTask: (...args) => mockCreateTask(...args) }));
jest.mock('../../../api/calendar', () => ({ fetchCalendarEvents: (...args) => mockFetchEvents(...args) }));
jest.mock('../../common/ToastProvider', () => ({ useToast: () => ({ show: mockToastShow, error: mockToastError }) }));
jest.mock('../../../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));
jest.mock('../../../hooks/useMinuteClock', () => ({ useMinuteClock: () => mockNow }));

const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const { composeTheme } = require('../../../theme/compose');
const { contrastRatio } = require('../../../theme/contrast');
const { resolveFonts } = require('../../../theme/typography');
const { touchExtent } = require('../../../test/touch');
const { buttonInset } = require('../../../test/frameGap');
const { default: PixelButton } = require('../../common/PixelButton');
const { default: PixelDots } = require('../../common/PixelDots');
const { default: PixelMark } = require('../../common/PixelMark');
const { CalendarSheet } = require('../CalendarSheet');
const { CalendarView } = require('../CalendarView');

global.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = mockNow;
const EVENT = { id: 'ev-1', summary: '팀 회의', start: '2026-12-10T10:00:00', end: '2026-12-10T11:00:00', memo: null };
const EVENT_2 = { id: 'ev-2', summary: '저녁 약속', start: '2026-12-10T19:00:00', end: '2026-12-10T21:00:00', memo: null };

function task(overrides = {}) {
  return {
    taskId: 't-1',
    parentTaskId: null,
    title: '보고서 제출',
    description: null,
    status: 'TODO',
    category: 'WORK',
    aiPriorityScore: 0.5,
    userPriorityScore: null,
    effectivePriority: 0.5,
    deadline: '2026-12-10T18:00:00',
    estimatedMinutes: 30,
    startTime: null,
    endTime: null,
    isLocked: false,
    routineId: null,
    routineScheduledDate: null,
    syncSource: 'LOCAL',
    createdAt: '2026-12-01T09:00:00',
    completedAt: null,
    stickerCode: null,
    coinsGranted: 0,
    ...overrides,
  };
}

const importedTask = () => task({ taskId: 't-imp', title: '팀 회의', deadline: EVENT.end, startTime: EVENT.start, endTime: EVENT.end });

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}

const flat = (node) => StyleSheet.flatten(node.props.style) || {};
const textOf = (node) => [].concat(node.props.children).filter((c) => typeof c === 'string' || typeof c === 'number').join('');
const texts = (node) => node.findAllByType(Text).map(textOf);
const byTestId = (root, id) => root.find((n) => typeof n.type === 'string' && n.props.testID === id);
// Pressable은 memo로 감싸여 type 비교가 안 된다 — onPress 키(비활성이면 undefined)를 가진 가장 바깥 합성 요소
function pressable(root, match) {
  const found = root.findAll((n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n))[0];
  if (!found) throw new Error('pressable not found');
  return found;
}
const pressableById = (root, id) => pressable(root, (n) => n.props.testID === id);
const pressableByLabel = (root, label) => pressable(root, (n) => n.props.accessibilityLabel === label);

let trees = [];
let queryClient = null;

async function render(element) {
  let tree;
  await act(async () => { tree = create(element); });
  trees.push(tree);
  return tree;
}

async function flush() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  setTheme('light');
  mockWindowWidth = 360;
  mockCreateTask.mockReset();
  mockFetchEvents.mockReset();
  mockFetchEvents.mockResolvedValue([EVENT]);
  mockToastShow.mockReset();
  mockToastError.mockReset();
  mockAnnounce.mockReset();
  mockDismiss.mockReset();
});

afterEach(() => {
  trees.forEach((tree) => act(() => tree.unmount()));
  trees = [];
  queryClient?.clear();
  queryClient = null;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('CalendarView', () => {
  function renderView(props = {}) {
    return render(
      <CalendarView
        year={2026}
        month={11}
        today={NOW}
        tasks={[task()]}
        events={[EVENT]}
        selectedDay={null}
        onSelectDay={jest.fn()}
        onPrevMonth={jest.fn()}
        onNextMonth={jest.fn()}
        importStateOf={() => 'idle'}
        onImport={jest.fn()}
        {...props}
      />,
    );
  }

  const dayCells = (root) => root.findAll((n) => typeof n.type === 'string' && /^cal-day-\d+$/.test(n.props.testID ?? ''));

  it('7열 — 요일 줄과 12월 2026(화요일 시작) 앞뒤 빈 칸 4개·31일, 칸 폭은 1/7', async () => {
    const tree = await renderView();
    const weekdays = byTestId(tree.root, 'cal-weekdays');
    expect(texts(weekdays)).toEqual(['일', '월', '화', '수', '목', '금', '토']);
    const weekdayText = weekdays.findAllByType(Text)[0];
    expect(flat(weekdayText)).toMatchObject({ fontFamily: mockTheme.fonts.display, fontSize: 12, lineHeight: 17, color: mockTheme.colors.sub });
    expect(flat(weekdays).marginBottom).toBe(4);

    const blanks = tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'cal-blank');
    expect(blanks).toHaveLength(4);
    const days = dayCells(tree.root);
    expect(days).toHaveLength(31);
    for (const cell of [...blanks, ...days]) {
      expect(flat(cell).flex).toBe(1);
    }
  });

  it.each([[2026, 11, 5, 5], [2026, 7, 1, 6], [2026, 9, 31, 5]])(
    '%i년 month=%i의 토요일 %i일은 7번째 칸에 놓이고 선택된다', async (year, month, day, count) => {
      const onSelectDay = jest.fn();
      const date = new Date(year, month, day, 12);
      const tree = await renderView({
        year, month, onSelectDay, events: [],
        tasks: [task({ deadline: [year, month + 1, day, 12, 0] })],
      });
      const weeks = tree.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'cal-week');
      expect(weeks).toHaveLength(count);
      for (const week of weeks) {
        expect(flat(week).flexDirection).toBe('row');
        expect(flat(week).flexWrap).not.toBe('wrap');
        expect(week.children).toHaveLength(7);
      }
      expect(date.getDay()).toBe(6);
      const row = weeks[Math.floor((new Date(year, month, 1).getDay() + day - 1) / 7)];
      expect(row.children[6].props.testID).toBe(`cal-day-${day}`);
      act(() => pressableById(row, `cal-day-${day}`).props.onPress());
      expect(onSelectDay).toHaveBeenCalledWith(day);
    },
  );

  it('날짜 칸 높이 48, 가운데 32×32 상자에 숫자 chrome 12', async () => {
    const tree = await renderView();
    for (const cell of dayCells(tree.root)) expect(flat(cell).height).toBe(48);
    const box = byTestId(tree.root, 'cal-box-15');
    expect(flat(box)).toMatchObject({ width: 32, height: 32 });
    const number = box.findAllByType(Text)[0];
    expect(textOf(number)).toBe('15');
    expect(flat(number)).toMatchObject({ fontFamily: mockTheme.fonts.chrome, fontSize: 12, color: mockTheme.colors.fg });
  });

  it('오늘 상자는 2dp accentFill 테두리 + accentText 숫자, 다른 날은 투명 테두리', async () => {
    const tree = await renderView();
    const { colors } = mockTheme;
    const today = byTestId(tree.root, 'cal-box-9');
    expect(flat(today)).toMatchObject({ borderWidth: 2, borderColor: colors.accentFill });
    expect(flat(today).borderRadius ?? 0).toBe(0);
    expect(flat(today.findAllByType(Text)[0]).color).toBe(colors.accentText);
    const other = byTestId(tree.root, 'cal-box-15');
    expect(flat(other).borderColor).toBe('transparent');
  });

  it('선택한 날 상자는 accentSoft 바탕 + onAccentSoft 숫자', async () => {
    const tree = await renderView({ selectedDay: 10 });
    const { colors } = mockTheme;
    const box = byTestId(tree.root, 'cal-box-10');
    expect(flat(box).backgroundColor).toBe(colors.accentSoft);
    expect(flat(box.findAllByType(Text)[0]).color).toBe(colors.onAccentSoft);
  });

  it('점 두 종류 — 태스크 accentFill, 구글 gcal, 4×4 간격 2', async () => {
    const tree = await renderView();
    const { colors } = mockTheme;
    const cell = byTestId(tree.root, 'cal-day-10');
    const taskDot = byTestId(cell, 'cal-dot-task');
    const gcalDot = byTestId(cell, 'cal-dot-gcal');
    expect(flat(taskDot)).toMatchObject({ width: 4, height: 4, backgroundColor: colors.accentFill });
    expect(flat(gcalDot)).toMatchObject({ width: 4, height: 4, backgroundColor: colors.gcal });
    expect(flat(byTestId(cell, 'cal-dots')).gap).toBe(2);
    expect(byTestId(tree.root, 'cal-day-15').findAll((n) => /^cal-dot-/.test(n.props.testID ?? ''))).toHaveLength(0);
  });

  it('이름 — 할 일·일정 개수, 오늘은 ", 오늘"', async () => {
    const tree = await renderView({ tasks: [task({ deadline: '2026-12-09T20:00:00' }), task({ taskId: 't-2' })] });
    expect(byTestId(tree.root, 'cal-day-10').props.accessibilityLabel).toBe('12월 10일, 할 일 1개, 일정 1개');
    expect(byTestId(tree.root, 'cal-day-9').props.accessibilityLabel).toBe('12월 9일, 할 일 1개, 오늘');
    expect(byTestId(tree.root, 'cal-day-15').props.accessibilityLabel).toBe('12월 15일');
  });

  it('항목 없는 날은 누를 수 없고 disabled로 읽힌다, 있는 날을 누르면 onSelectDay(d)', async () => {
    const onSelectDay = jest.fn();
    const tree = await renderView({ onSelectDay });
    const empties = tree.root.findAll((n) => n.props.testID === 'cal-day-15');
    expect(empties.length).toBeGreaterThan(0);
    for (const node of empties) {
      expect('onPress' in node.props).toBe(false);
      expect(node.props.onClick).toBeUndefined();
      expect(node.props.onResponderRelease).toBeUndefined();
    }
    const empty = byTestId(tree.root, 'cal-day-15');
    expect(empty.props.accessibilityState).toEqual({ disabled: true });
    expect(empty.props.accessibilityLabel).toBe('12월 15일');
    expect(empty.props.accessibilityRole).toBeUndefined();

    const day = pressableById(tree.root, 'cal-day-10');
    expect(day.props.accessibilityRole).toBe('button');
    await act(async () => day.props.onPress());
    expect(onSelectDay).toHaveBeenCalledWith(10);
  });

  it('머리 띠 — 48dp 줄 안 36dp chip 띠, "2026. 12", 이전·다음 달 48×48 자기 영역', async () => {
    const onPrevMonth = jest.fn();
    const onNextMonth = jest.fn();
    const tree = await renderView({ onPrevMonth, onNextMonth });
    const { colors, fonts } = mockTheme;
    const head = byTestId(tree.root, 'cal-head');
    expect(flat(head).height).toBe(48);
    expect(flat(head).overflow).not.toBe('hidden');
    const band = byTestId(tree.root, 'cal-band');
    expect(flat(band)).toMatchObject({ position: 'absolute', top: 6, height: 36, backgroundColor: colors.chip });
    const label = head.findAllByType(Text).find((n) => textOf(n) === '2026. 12');
    expect(flat(label)).toMatchObject({ fontFamily: fonts.chrome, fontSize: 14 });

    for (const [name, handler] of [['이전 달', onPrevMonth], ['다음 달', onNextMonth]]) {
      const button = pressableByLabel(tree.root, name);
      const style = flat(button);
      expect(touchExtent(button)).toEqual({ width: 48, height: 48 });
      expect(style.margin ?? 0).toBe(0);
      expect(style.marginVertical ?? 0).toBe(0);
      expect(button.props.hitSlop).toBeUndefined();
      await act(async () => button.props.onPress());
      expect(handler).toHaveBeenCalledTimes(1);
    }
    expect(texts(head)).toEqual(expect.arrayContaining(['<', '>']));
  });

  it('범례 — 6×6 네모 + 태스크·구글 캘린더(body 12 sub)', async () => {
    const tree = await renderView();
    const { colors, fonts } = mockTheme;
    const legend = byTestId(tree.root, 'cal-legend');
    expect(flat(legend)).toMatchObject({ marginTop: 8, justifyContent: 'center', gap: 16 });
    expect(texts(legend)).toEqual(['태스크', '구글 캘린더']);
    for (const t of legend.findAllByType(Text)) expect(flat(t)).toMatchObject({ fontFamily: fonts.body, fontSize: 12, color: colors.sub });
    expect(flat(byTestId(legend, 'cal-legend-task'))).toMatchObject({ width: 6, height: 6, backgroundColor: colors.accentFill });
    expect(flat(byTestId(legend, 'cal-legend-gcal'))).toMatchObject({ width: 6, height: 6, backgroundColor: colors.gcal });
  });

  it('선택한 날 목록 — 머리 "12월 10일(목)", 태스크 "마감 HH:MM", 일정 "HH:MM ~ HH:MM", 줄 사이 점선', async () => {
    const tree = await renderView({ selectedDay: 10 });
    const { fonts } = mockTheme;
    expect(tree.root.findAll((n) => n.props.testID === 'cal-day-list')).not.toHaveLength(0);
    const list = byTestId(tree.root, 'cal-day-list');
    const head = list.findAllByType(Text).find((n) => textOf(n) === '12월 10일(목)');
    expect(flat(head)).toMatchObject({ fontFamily: fonts.displayBold, fontSize: 14 });
    const all = texts(list);
    expect(all).toEqual(expect.arrayContaining(['보고서 제출', '마감 18:00', '팀 회의', '10:00 ~ 11:00']));
    const title = list.findAllByType(Text).find((n) => textOf(n) === '보고서 제출');
    expect(flat(title)).toMatchObject({ fontFamily: fonts.bodyBold, fontSize: 13.5 });
    expect(title.props.numberOfLines).toBe(1);
    const time = list.findAllByType(Text).find((n) => textOf(n) === '마감 18:00');
    expect(flat(time)).toMatchObject({ fontFamily: fonts.chrome, fontSize: 12, color: mockTheme.colors.sub });
    // 목록 위 1 + 두 줄 사이 1
    expect(list.findAllByType(PixelDots)).toHaveLength(2);
    for (const row of list.findAll((n) => typeof n.type === 'string' && /^cal-row-/.test(n.props.testID ?? ''))) {
      expect(flat(row).minHeight).toBeGreaterThanOrEqual(48);
    }
  });

  it('항목 없는 날을 고른 상태면 목록을 그리지 않는다', async () => {
    const tree = await renderView({ selectedDay: 15 });
    expect(tree.root.findAll((n) => n.props.testID === 'cal-day-list')).toHaveLength(0);
  });

  it('가져오기 버튼 — idle 문구·48dp·누르면 onImport, busy·done은 비활성', async () => {
    const onImport = jest.fn();
    const { colors, fonts } = mockTheme;
    const idle = await renderView({ selectedDay: 10, onImport });
    const button = pressableById(idle.root, 'cal-import-ev-1');
    expect(texts(button)).toEqual(['+ 태스크로 가져오기']);
    expect(flat(button.findAllByType(Text)[0])).toMatchObject({ fontFamily: fonts.displayBold, fontSize: 12.5, color: colors.accentText });
    expect(touchExtent(button).height).toBeGreaterThanOrEqual(48);
    expect(button.props.accessibilityLabel).toBe('태스크로 가져오기 팀 회의');
    await act(async () => button.props.onPress());
    expect(onImport).toHaveBeenCalledWith(EVENT);

    const busy = await renderView({ selectedDay: 10, onImport, importStateOf: () => 'busy' });
    const busyButton = pressableById(busy.root, 'cal-import-ev-1');
    expect(texts(busyButton)).toEqual(['가져오는 중…']);
    expect(busyButton.props.onPress).toBeUndefined();
    expect(busyButton.props.accessibilityState).toEqual({ disabled: true, busy: true });

    const done = await renderView({ selectedDay: 10, onImport, importStateOf: () => 'done' });
    const doneButton = pressableById(done.root, 'cal-import-ev-1');
    expect(texts(doneButton)).toEqual(['태스크로 가져왔어요']);
    expect(flat(doneButton.findAllByType(Text)[0]).color).toBe(colors.sub);
    expect(doneButton.findAllByType(PixelMark)).toHaveLength(1);
    expect(doneButton.findByType(PixelMark).props).toMatchObject({ name: 'check', size: 12, color: colors.sub });
    expect(doneButton.props.onPress).toBeUndefined();
    expect(doneButton.props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect(doneButton.props.accessibilityLabel).toBe('태스크로 가져왔어요 팀 회의');
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('글자는 카드 바탕 위 4.5:1 이상(라이트·다크), 느낌표 없음', async () => {
    for (const scheme of ['light', 'dark']) {
      setTheme(scheme);
      const { colors } = mockTheme;
      for (const fg of [colors.fg, colors.sub, colors.accentText]) {
        expect(contrastRatio(fg, colors.card)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(colors.onAccentSoft, colors.accentSoft)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.fg, colors.chip)).toBeGreaterThanOrEqual(4.5);
      const tree = await renderView({ selectedDay: 10 });
      for (const t of texts(tree.root)) expect(t).not.toContain('!');
    }
  });
});

function sheetElement(props, ref) {
  return (
    <QueryClientProvider client={queryClient}>
      <CalendarSheet ref={ref} tasks={[]} onTaskAdded={jest.fn(async () => true)} syncKey={1} {...props} />
    </QueryClientProvider>
  );
}

// 실제 경로 그대로 — 가져오기 상태는 시트 본문(useCalendarImport), 달력 내용은 열린 시트 안 MiniCalendar
async function renderSheet(props = {}, { open = true } = {}) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const ref = React.createRef();
  let current = props;
  const tree = await render(sheetElement(current, ref));
  const present = async () => {
    await act(async () => ref.current.present());
    await flush();
  };
  const dismiss = async () => {
    await act(async () => ref.current.dismiss());
    await flush();
  };
  const update = async (next) => {
    current = { ...current, ...next };
    await act(async () => tree.update(sheetElement(current, ref)));
    await flush();
  };
  if (open) await present();
  return { tree, ref, present, dismiss, update };
}

async function openDay(tree, day = 10) {
  await act(async () => pressableById(tree.root, `cal-day-${day}`).props.onPress());
}

const importButton = (tree, id = 'ev-1') => pressableById(tree.root, `cal-import-${id}`);
const isMounted = (tree, id) => tree.root.findAll((n) => n.props.testID === id).length > 0;

describe('MiniCalendar(시트 안) — 조회·가져오기', () => {
  const renderMini = renderSheet;

  it('보이는 달의 1일 0시~말일 끝으로 일정을 불러온다', async () => {
    await renderMini();
    expect(mockFetchEvents).toHaveBeenCalledWith(new Date(2026, 11, 1), new Date(2026, 11, 31, 23, 59, 59, 999));
  });

  it('가져오기 페이로드 — 제목·isLocked·estimatedMinutes·시각', async () => {
    mockCreateTask.mockResolvedValue({ taskId: 'new' });
    const { tree } = await renderMini();
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask).toHaveBeenCalledWith({
      title: '팀 회의',
      description: '(구글 캘린더에서 가져옴)',
      deadline: '2026-12-10T11:00:00',
      startTime: '2026-12-10T10:00:00',
      endTime: '2026-12-10T11:00:00',
      estimatedMinutes: 60,
      isLocked: true,
    });
  });

  it('제목 없는 일정은 "(제목 없음)"으로 보이고 그 제목으로 가져온다', async () => {
    mockFetchEvents.mockResolvedValue([{ ...EVENT, summary: null }]);
    mockCreateTask.mockResolvedValue({ taskId: 'new' });
    const { tree } = await renderMini();
    await openDay(tree);
    expect(texts(byTestId(tree.root, 'cal-day-list'))).toContain('(제목 없음)');
    await act(async () => importButton(tree).props.onPress());
    expect(mockCreateTask.mock.calls[0][0].title).toBe('(제목 없음)');
  });

  it('같은 제목·시각 태스크가 있으면 "태스크로 가져왔어요"이고 눌러도 POST 0회', async () => {
    const { tree } = await renderMini({ tasks: [importedTask()] });
    await openDay(tree);
    const button = importButton(tree);
    expect(texts(button)).toEqual(['태스크로 가져왔어요']);
    expect(button.props.onPress).toBeUndefined();
    expect(button.props.accessibilityState.disabled).toBe(true);
    expect(mockCreateTask).not.toHaveBeenCalled();
  });

  it('성공 직후 다시 불러오기 전에도 done, 토스트는 제목과 함께 느낌표 없이 한 번만 읽힌다', async () => {
    mockCreateTask.mockResolvedValue({ taskId: 'new' });
    const onTaskAdded = jest.fn(() => new Promise(() => {}));
    const { tree } = await renderMini({ onTaskAdded });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(texts(importButton(tree))).toEqual(['태스크로 가져왔어요']);
    expect(importButton(tree).props.onPress).toBeUndefined();
    // toast.show가 스스로 알린다 — 따로 announce하면 두 번 읽힌다
    expect(mockToastShow.mock.calls).toEqual([['"팀 회의" 태스크로 가져왔어요']]);
    for (const [message] of mockToastShow.mock.calls) expect(message).not.toContain('!');
    expect(mockAnnounce).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
  });

  it('같은 틱 연타와 진행 중 누름은 POST 1회, 다른 일정은 따로 누를 수 있다', async () => {
    mockFetchEvents.mockResolvedValue([EVENT, EVENT_2]);
    const pending = deferred();
    mockCreateTask.mockReturnValueOnce(pending.promise);
    const { tree } = await renderMini();
    await openDay(tree);
    const first = importButton(tree);
    await act(async () => { first.props.onPress(); first.props.onPress(); });
    expect(mockCreateTask).toHaveBeenCalledTimes(1);

    const busy = importButton(tree);
    expect(texts(busy)).toEqual(['가져오는 중…']);
    expect(busy.props.onPress).toBeUndefined();
    expect(busy.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(texts(importButton(tree, 'ev-2'))).toEqual(['+ 태스크로 가져오기']);

    mockCreateTask.mockResolvedValueOnce({ taskId: 'second' });
    await act(async () => importButton(tree, 'ev-2').props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(2);

    await act(async () => { pending.resolve({ taskId: 'first' }); });
    await flush();
    expect(texts(importButton(tree))).toEqual(['태스크로 가져왔어요']);
    expect(mockCreateTask).toHaveBeenCalledTimes(2);
  });

  const AMBIGUOUS = [
    ['504', { isAxiosError: true, response: { status: 504, data: {} } }],
    ['응답 없음', { isAxiosError: true, code: 'ERR_NETWORK' }],
  ];

  it.each(AMBIGUOUS)('%s + 다시 불러오기 실패 → 잠금 유지, syncKey가 바뀌면 풀린다', async (_name, error) => {
    mockCreateTask.mockRejectedValueOnce(error);
    const onTaskAdded = jest.fn(async () => false);
    const { tree, update } = await renderMini({ onTaskAdded });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(texts(importButton(tree))).toEqual(['가져오는 중…']);
    expect(importButton(tree).props.onPress).toBeUndefined();

    await update({ syncKey: 2 });
    const released = importButton(tree);
    expect(texts(released)).toEqual(['+ 태스크로 가져오기']);
    mockCreateTask.mockResolvedValueOnce({ taskId: 'new' });
    await act(async () => released.props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(2);
  });

  it('5xx 뒤 다시 불러오기가 저장된 태스크를 가져오면 done, 성공했지만 없으면 다시 누를 수 있다', async () => {
    mockCreateTask.mockRejectedValueOnce({ isAxiosError: true, response: { status: 502, data: {} } });
    const { tree, update } = await renderMini({ onTaskAdded: jest.fn(async () => true) });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(texts(importButton(tree))).toEqual(['+ 태스크로 가져오기']);
    await update({ tasks: [importedTask()], syncKey: 2 });
    expect(texts(importButton(tree))).toEqual(['태스크로 가져왔어요']);
  });

  it('다시 불러오기가 예외를 던져도 실패로 보고 잠근다', async () => {
    mockCreateTask.mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: {} } });
    const { tree } = await renderMini({ onTaskAdded: jest.fn(async () => { throw new Error('offline'); }) });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(texts(importButton(tree))).toEqual(['가져오는 중…']);
  });

  it('분명한 4xx는 서버 문구 토스트 한 번, 다시 불러오지 않고 바로 풀린다', async () => {
    mockCreateTask.mockRejectedValueOnce({ isAxiosError: true, response: { status: 400, data: { error: '제목이 너무 길어요' } } });
    const onTaskAdded = jest.fn(async () => true);
    const { tree } = await renderMini({ onTaskAdded });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith('제목이 너무 길어요');
    expect(onTaskAdded).not.toHaveBeenCalled();
    expect(texts(importButton(tree))).toEqual(['+ 태스크로 가져오기']);
    mockCreateTask.mockResolvedValueOnce({ taskId: 'new' });
    await act(async () => importButton(tree).props.onPress());
    expect(mockCreateTask).toHaveBeenCalledTimes(2);
  });

  it('달을 바꾸면 선택을 풀고 그 달 일정을 불러온다', async () => {
    const { tree } = await renderMini();
    await openDay(tree);
    expect(tree.root.findAll((n) => n.props.testID === 'cal-day-list')).not.toHaveLength(0);
    await act(async () => pressableByLabel(tree.root, '다음 달').props.onPress());
    await flush();
    expect(tree.root.findAll((n) => n.props.testID === 'cal-day-list')).toHaveLength(0);
    expect(texts(byTestId(tree.root, 'cal-head'))).toContain('2027. 1');
    expect(mockFetchEvents).toHaveBeenLastCalledWith(new Date(2027, 0, 1), new Date(2027, 0, 31, 23, 59, 59, 999));
  });

  it('같은 날을 다시 누르면 목록을 닫는다', async () => {
    const { tree } = await renderMini();
    await openDay(tree);
    await openDay(tree);
    expect(tree.root.findAll((n) => n.props.testID === 'cal-day-list')).toHaveLength(0);
  });

  it('캘린더 권한이 없으면 안내 문구 + 연결 버튼(48dp 자기 영역)', async () => {
    mockFetchEvents.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { code: 'CALENDAR_PERMISSION_REQUIRED' } } });
    const { tree } = await renderMini();
    const hint = byTestId(tree.root, 'cal-permission');
    expect(texts(hint)).toContain('구글 캘린더를 연결하면 일정이 여기 보여요');
    expect(hint.findAllByType(PixelDots)).toHaveLength(1);
    const button = hint.findByType(PixelButton);
    expect(button.props.label).toBe('구글 캘린더 연결하기');
    expect(touchExtent(pressableByLabel(hint, '구글 캘린더 연결하기')).height).toBeGreaterThanOrEqual(48);
    // 안내 → 버튼 보이는 간격 8 = 안내 아래 여백 + 버튼 안쪽
    const line = hint.findAllByType(Text).find((n) => textOf(n) === '구글 캘린더를 연결하면 일정이 여기 보여요');
    expect(flat(line).marginBottom + buttonInset(pressableByLabel(hint, '구글 캘린더 연결하기'))).toBe(8);
  });
});

describe('가져오기 상태는 시트를 닫았다 열어도·달을 바꿔도 남는다', () => {
  it('진행 중에 닫았다 열면 그대로 busy이고 POST 1회, 닫힌 동안 끝난 성공은 열면 done', async () => {
    const pending = deferred();
    mockCreateTask.mockReturnValueOnce(pending.promise);
    const { tree, present, dismiss } = await renderSheet({ onTaskAdded: jest.fn(async () => false) });
    await openDay(tree);
    await act(async () => { importButton(tree).props.onPress(); });
    expect(mockCreateTask).toHaveBeenCalledTimes(1);

    await dismiss();
    expect(isMounted(tree, 'cal-head')).toBe(false);
    await present();
    await openDay(tree);
    const busy = importButton(tree);
    expect(texts(busy)).toEqual(['가져오는 중…']);
    expect(busy.props.onPress).toBeUndefined();
    expect(mockCreateTask).toHaveBeenCalledTimes(1);

    await dismiss();
    await act(async () => { pending.resolve({ taskId: 'new' }); });
    await flush();
    await present();
    await openDay(tree);
    // 성공 뒤 다시 불러오기가 실패해 tasks에 아직 없어도 done(importedIds)
    expect(texts(importButton(tree))).toEqual(['태스크로 가져왔어요']);
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
  });

  it('애매한 실패 뒤 잠금은 닫았다 열어도 남고, syncKey가 바뀌어야 풀린다', async () => {
    mockCreateTask.mockRejectedValueOnce({ isAxiosError: true, response: { status: 504, data: {} } });
    const { tree, present, dismiss, update } = await renderSheet({ onTaskAdded: jest.fn(async () => false) });
    await openDay(tree);
    await act(async () => importButton(tree).props.onPress());
    await flush();
    expect(texts(importButton(tree))).toEqual(['가져오는 중…']);

    await dismiss();
    await present();
    await openDay(tree);
    expect(texts(importButton(tree))).toEqual(['가져오는 중…']);
    expect(importButton(tree).props.onPress).toBeUndefined();

    await update({ syncKey: 2 });
    expect(texts(importButton(tree))).toEqual(['+ 태스크로 가져오기']);
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
  });

  it('진행 중에 달을 옮겼다 돌아와도 busy', async () => {
    const pending = deferred();
    mockCreateTask.mockReturnValueOnce(pending.promise);
    const { tree } = await renderSheet();
    await openDay(tree);
    await act(async () => { importButton(tree).props.onPress(); });
    await act(async () => pressableByLabel(tree.root, '다음 달').props.onPress());
    await flush();
    await act(async () => pressableByLabel(tree.root, '이전 달').props.onPress());
    await flush();
    await openDay(tree);
    expect(texts(importButton(tree))).toEqual(['가져오는 중…']);
    await act(async () => { pending.resolve({ taskId: 'new' }); });
    await flush();
  });
});

describe('CalendarSheet', () => {
  it('콜백 ref로도 열고 닫힌다', async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    let handle = null;
    const tree = await render(sheetElement({}, (instance) => { handle = instance; }));
    expect(isMounted(tree, 'cal-head')).toBe(false);
    await act(async () => handle.present());
    await flush();
    expect(isMounted(tree, 'cal-head')).toBe(true);
    await act(async () => handle.dismiss());
    expect(isMounted(tree, 'cal-head')).toBe(false);
  });

  it('둥근 모서리 없음 — card 바탕, 위 2dp pxLine 선, 손잡이 line 40×4', async () => {
    const { tree } = await renderSheet();
    const { colors } = mockTheme;
    const modal = byTestId(tree.root, 'bottom-sheet-modal');
    expect(StyleSheet.flatten(modal.props.backgroundStyle)).toEqual({
      backgroundColor: colors.card, borderRadius: 0, borderTopWidth: 2, borderTopColor: colors.pxLine,
    });
    expect(StyleSheet.flatten(modal.props.handleIndicatorStyle)).toEqual({
      backgroundColor: colors.line, width: 40, height: 4, borderRadius: 0,
    });
    expect(modal.props.enableDynamicSizing).toBe(true);
    expect(modal.props.topInset).toBe(24 + 12);
  });

  it('제목 "달력"(머리, displayBold 16)과 48dp "달력 닫기"', async () => {
    const { tree } = await renderSheet();
    const { fonts } = mockTheme;
    const heading = tree.root.findAllByType(Text).find((n) => textOf(n) === '달력');
    expect(heading.props.accessibilityRole).toBe('header');
    expect(flat(heading)).toMatchObject({ fontFamily: fonts.displayBold, fontSize: 16 });
    const close = pressableByLabel(tree.root, '달력 닫기');
    expect(touchExtent(close)).toEqual({ width: 48, height: 48 });
    await act(async () => close.props.onPress());
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('열린 동안 하드웨어 뒤로가기는 화면을 떠나지 않고 시트를 닫는다', async () => {
    const handlers = [];
    const remove = jest.fn();
    jest.spyOn(ReactNative.BackHandler, 'addEventListener').mockImplementation((event, handler) => {
      handlers.push({ event, handler });
      return { remove };
    });
    const { tree, present } = await renderSheet({}, { open: false });
    expect(handlers).toHaveLength(0);

    await present();
    expect(handlers).toHaveLength(1);
    expect(handlers[0].event).toBe('hardwareBackPress');
    let consumed;
    await act(async () => { consumed = handlers[0].handler(); });
    await flush();
    expect(consumed).toBe(true);
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(isMounted(tree, 'cal-head')).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('열리면 50ms 뒤 제목으로 TalkBack 포커스(useSheetFocus)', async () => {
    jest.useFakeTimers();
    const focus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {});
    jest.spyOn(ReactNative, 'findNodeHandle', 'get').mockReturnValue(
      (inst) => (inst?.props?.accessibilityRole === 'header' && inst?.props?.children === '달력' ? 101 : 999),
    );
    const { ref } = await renderSheet({}, { open: false });
    act(() => ref.current.present());
    act(() => { jest.advanceTimersByTime(49); });
    expect(focus).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });
    expect(focus).toHaveBeenCalledWith(101);
  });

  it.each([
    [360, 48],
    [320, 44],
    [384, 53],
    [412, 57],
  ])('시트 폭 %idp에서 날짜 칸 폭 ≥ %idp(판정 최소: 360은 44, 320은 40)', async (width, min) => {
    mockWindowWidth = width;
    const { tree } = await renderSheet();
    const scroll = byTestId(tree.root, 'bottom-sheet-scroll-content');
    const { paddingLeft, paddingRight } = flat(scroll);
    const grid = byTestId(tree.root, 'cal-grid');
    const bleed = -(flat(grid).marginHorizontal ?? 0);
    const gridWidth = width - paddingLeft - paddingRight + bleed * 2;
    const cell = byTestId(tree.root, 'cal-day-15');
    expect(flat(cell).flex).toBe(1);
    const cellWidth = gridWidth / 7;
    expect(cellWidth).toBeGreaterThanOrEqual(min);
    // 칸 위 조상이 터치 영역을 자르지 않는다
    for (let node = cell.parent; node; node = node.parent) {
      if (typeof node.type === 'string') expect(flat(node).overflow).not.toBe('hidden');
    }
  });
});
