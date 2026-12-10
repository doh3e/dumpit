import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { forwardRef } from 'react';
import type { Category } from '../../api/types';
import { TASK_CATEGORIES } from '../../tasks/constants';
import { SelectSheet, type SelectOption } from './SelectSheet';

type Props = { value: string; onChange: (category: Category) => void };

// 루틴은 루틴 화면에서만 만든다(루틴 카테고리 분리) — 할 일·아이디어 카테고리 7개
const OPTIONS: SelectOption[] = TASK_CATEGORIES.map((c) => ({ key: c.value, label: c.label, glyph: c.catKey }));

/** 결과 편집의 카테고리 고르기 — 360폭에서는 아이콘 줄 대신 한 줄 선택 칸이 이 시트를 연다 */
export const CategorySheet = forwardRef<BottomSheetModal, Props>(function CategorySheet({ value, onChange }, ref) {
  return (
    <SelectSheet
      ref={ref}
      title="카테고리"
      closeLabel="카테고리 닫기"
      options={OPTIONS}
      value={value}
      onSelect={(key) => onChange(key as Category)}
    />
  );
});
