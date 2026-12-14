import type { TaskResponse } from '../../api/types';
import { dayTitle } from '../dayTitle';

const NOW = new Date(2026, 11, 8, 12, 0);
const mk = (extra: Record<string, unknown>) => extra as unknown as TaskResponse;
const at = (category: string | undefined, hh: number, mm = 0, extra: Record<string, unknown> = {}) => mk({
  category,
  status: 'TODO',
  deadline: `2026-12-08T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`,
  ...extra,
});

describe('dayTitle', () => {
  it('체험판 데이터', () => {
    expect(dayTitle([at('WORK', 18), at('HEALTH', 19, 30), at('STUDY', 21)], NOW))
      .toBe('낮엔 업무, 저녁엔 개인 일정');
  });

  it('빈 목록·CANCELLED만이면 빈 하루', () => {
    expect(dayTitle([], NOW)).toBe('오늘 할 일이 아직 없어요');
    expect(dayTitle(null, NOW)).toBe('오늘 할 일이 아직 없어요');
    expect(dayTitle([at('WORK', 10, 0, { status: 'CANCELLED' })], NOW)).toBe('오늘 할 일이 아직 없어요');
  });

  it('낮·저녁 대표가 같으면 단일 문구', () => {
    expect(dayTitle([at('WORK', 10), at('WORK', 20)], NOW)).toBe('업무가 중심인 하루');
  });

  it('낮만', () => {
    expect(dayTitle([at('STUDY', 14)], NOW)).toBe('낮에 공부할 일이 있는 하루');
  });

  it('저녁만', () => {
    expect(dayTitle([at('APPOINTMENT', 19)], NOW)).toBe('저녁에 약속이 있는 하루');
  });

  it('18:00 정각은 낮, 18:01은 저녁', () => {
    expect(dayTitle([at('STUDY', 18, 0)], NOW)).toBe('낮에 공부할 일이 있는 하루');
    expect(dayTitle([at('STUDY', 18, 1)], NOW)).toBe('저녁에 공부할 일이 있는 하루');
  });

  it('DONE도 포함한다', () => {
    expect(dayTitle([at('WORK', 9, 0, { status: 'DONE' }), at('HOBBY', 20)], NOW))
      .toBe('낮엔 업무, 저녁엔 개인 일정');
  });

  it('동수면 더 이른 마감의 묶음이 대표', () => {
    expect(dayTitle([at('STUDY', 11), at('CHORE', 10)], NOW)).toBe('낮에 집안일이 있는 하루');
  });

  it('어제·내일 마감과 마감 없음은 무시한다', () => {
    const tasks = [
      mk({ category: 'WORK', status: 'TODO', deadline: '2026-12-07T10:00:00' }),
      mk({ category: 'WORK', status: 'TODO', deadline: '2026-12-09T10:00:00' }),
      mk({ category: 'WORK', status: 'TODO', deadline: null }),
    ];
    expect(dayTitle(tasks, NOW)).toBe('오늘 할 일이 아직 없어요');
  });

  it('Jackson 배열 날짜를 처리한다', () => {
    expect(dayTitle([mk({ category: 'WORK', status: 'TODO', deadline: [2026, 12, 8, 18, 0] })], NOW))
      .toBe('낮에 업무가 있는 하루');
  });

  it('카테고리 없음·OTHER는 할 일, ROUTINE은 개인 일정', () => {
    expect(dayTitle([at(undefined, 10), at('OTHER', 11)], NOW)).toBe('낮에 할 일이 있는 하루');
    expect(dayTitle([at('ROUTINE', 10)], NOW)).toBe('낮에 개인 일정이 있는 하루');
  });
});
