const { describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text } = require('react-native');

jest.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ me: null, loading: false }) }));
jest.mock('../../widget/mirror', () => ({ mirrorTheme: jest.fn() }));

const { ThemeProvider } = require('../../theme/ThemeProvider');
const { palettes } = require('../../theme/tokens');
const { RoutineRecordCard } = require('../RoutineRecordCard');

global.IS_REACT_ACT_ENVIRONMENT = true;

async function render(props) {
  let r;
  await act(async () => {
    r = create(
      <ThemeProvider>
        <RoutineRecordCard
          period="30d"
          onPeriodChange={() => {}}
          data={undefined}
          isPending={false}
          isError={false}
          {...props}
        />
      </ThemeProvider>,
    );
    await Promise.resolve();
  });
  return r;
}

const texts = (r) =>
  r.root
    .findAllByType(Text)
    .map((n) => [n.props.children].flat(Infinity).filter((c) => typeof c === 'string' || typeof c === 'number').join(''));
const has = (r, s) => texts(r).some((t) => t.includes(s));

const DATA = {
  totalCompleted: 5,
  periodSuccessRate: 0.5,
  routines: [
    { routineId: 'a', name: '운동', category: null, enabled: true, succeeded: 1, counted: 2, successRate: 0.5 },
    { routineId: 'b', name: '영양제', category: 'HEALTH', enabled: false, succeeded: 0, counted: 0, successRate: null },
  ],
};

describe('RoutineRecordCard', () => {
  it('최초 로딩 중에도 기간 탭 띠를 보여준다', async () => {
    const r = await render({ isPending: true });
    expect(has(r, '30일')).toBe(true);
    expect(has(r, '전체')).toBe(true);
    expect(has(r, '불러오는 중')).toBe(true);
  });

  it('실패하면 오류 문구와 다시 시도 버튼, 기간 탭 띠가 남는다', async () => {
    const onPeriodChange = jest.fn();
    const onRetry = jest.fn();
    const r = await render({ isError: true, onPeriodChange, onRetry });
    expect(has(r, '루틴 기록을 불러오지 못했어요.')).toBe(true);

    const tabs = r.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
    expect(tabs.length).toBe(2);
    act(() => tabs[1].props.onPress());
    expect(onPeriodChange).toHaveBeenCalledWith('all');

    const retry = r.root.find(
      (n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === '루틴 기록 다시 시도',
    );
    act(() => retry.props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('데이터가 있으면 형광펜 요약, 20칸 본문색 막대, 꺼짐 꼬리표, n번 중 m번 / 회차 없음을 표시한다', async () => {
    const r = await render({ data: DATA, isPending: false });
    expect(has(r, '총 완수 · 전체 누적')).toBe(true);
    expect(has(r, '5회')).toBe(true);
    expect(has(r, '평균 성공률 · 최근 30일')).toBe(true);
    expect(has(r, '50%')).toBe(true);
    expect(has(r, '운동')).toBe(true);
    expect(has(r, '2번 중 1번')).toBe(true);
    expect(has(r, '영양제')).toBe(true);
    expect(has(r, '꺼짐')).toBe(true);
    expect(has(r, '회차 없음')).toBe(true);

    // 형광펜 적용 확인
    expect(r.root.findByProps({ testID: 'routine-total-completed' })).toBeTruthy();
    expect(r.root.findByProps({ testID: 'routine-avg-rate' })).toBeTruthy();

    // 20칸 막대가 빨강(accentFill)이 아닌 본문색(fg)으로 채워진다
    const filledCell = r.root.findByProps({ testID: 'routine-bar-a-cell-0' });
    expect(StyleSheet.flatten(filledCell.props.style).backgroundColor).toBe(palettes.light.fg);
    expect(StyleSheet.flatten(filledCell.props.style).backgroundColor).not.toBe(palettes.light.accentFill);
  });

  it('빈 목록이면 안내 문구', async () => {
    const r = await render({ data: { ...DATA, routines: [] } });
    expect(has(r, '아직 루틴 기록이 없어요.')).toBe(true);
  });
});
