import { categoryChangePrompt } from '../categoryChange';

describe('categoryChangePrompt', () => {
  it('생성 중이거나 값이 같으면 확인 없음', () => {
    expect(categoryChangePrompt(undefined, 'WORK', false)).toBeNull();
    expect(categoryChangePrompt('WORK', 'WORK', true)).toBeNull();
  });

  it('편집 중 값이 바뀌면 예전 → 새 라벨 안내', () => {
    expect(categoryChangePrompt('WORK', 'HEALTH', true)).toEqual({
      title: '카테고리 변경',
      message: '이전에 실행했던 루틴의 카테고리도 수정할까요?\n업무 → 건강',
    });
  });

  it('예전 값이 null이면 루틴으로 표기', () => {
    expect(categoryChangePrompt(null, 'HEALTH', true)?.message).toBe(
      '이전에 실행했던 루틴의 카테고리도 수정할까요?\n루틴 → 건강',
    );
  });
});
