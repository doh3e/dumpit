const { describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { Text } = require('react-native');

jest.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ me: null, loading: false }) }));
jest.mock('../../widget/mirror', () => ({ mirrorTheme: jest.fn() }));

const { ThemeProvider } = require('../../theme/ThemeProvider');
const { RoutineRecordCard } = require('../RoutineRecordCard');

global.IS_REACT_ACT_ENVIRONMENT = true;

async function render(props) {
  let r;
  await act(async () => {
    r = create(
      <ThemeProvider>
        <RoutineRecordCard period="30d" onPeriodChange={() => {}} data={undefined} isPending={false} isError={false} {...props} />
      </ThemeProvider>,
    );
    await Promise.resolve();
  });
  return r;
}
const texts = (r) => r.root.findAllByType(Text).map((n) => [n.props.children].flat(Infinity).filter((c) => typeof c === 'string').join(''));
const has = (r, s) => texts(r).some((t) => t.includes(s));

const DATA = {
  totalCompleted: 5,
  periodSuccessRate: 0.5,
  routines: [{ routineId: 'a', name: '운동', category: null, enabled: true, succeeded: 1, counted: 2, successRate: 0.5 }],
};

describe('RoutineRecordCard', () => {
  it('최초 로딩 중에도 토글을 보여준다', async () => {
    const r = await render({ isPending: true });
    expect(has(r, '30일')).toBe(true);
    expect(has(r, '전체')).toBe(true);
    expect(has(r, '불러오는 중')).toBe(true);
  });

  it('실패하면 오류 문구와 함께 토글이 남고 눌러 전환할 수 있다', async () => {
    const onPeriodChange = jest.fn();
    const r = await render({ isError: true, onPeriodChange });
    expect(has(r, '루틴 기록을 불러오지 못했어요.')).toBe(true);
    const chip = r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function');
    expect(chip.length).toBeGreaterThanOrEqual(2);
    act(() => chip[1].props.onPress());
    expect(onPeriodChange).toHaveBeenCalledWith('all');
  });

  it('이전 데이터가 있으면 전환 중에도 목록을 유지한다', async () => {
    const r = await render({ data: DATA, isPending: false });
    expect(has(r, '총 완수 5회 · 평균 성공률 50%')).toBe(true);
    expect(has(r, '운동')).toBe(true);
  });

  it('빈 목록이면 안내 문구', async () => {
    const r = await render({ data: { ...DATA, routines: [] } });
    expect(has(r, '아직 루틴 기록이 없어요.')).toBe(true);
  });
});
