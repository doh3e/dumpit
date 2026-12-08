import type { Category } from '../api/types';
import { getCategory } from '../tasks/constants';

/** 문구는 웹 확인 창과 동일하게 유지 — 예전 값이 null(미분류)이면 '루틴'으로 표기 */
export function categoryChangePrompt(
  previous: Category | null | undefined,
  next: Category | null,
  isEditing: boolean,
): { title: string; message: string } | null {
  if (!isEditing || !next || (previous ?? null) === next) return null;
  const before = previous ? getCategory(previous).label : '루틴';
  return {
    title: '카테고리 변경',
    message: `이전에 실행했던 루틴의 카테고리도 수정할까요?\n${before} → ${getCategory(next).label}`,
  };
}
