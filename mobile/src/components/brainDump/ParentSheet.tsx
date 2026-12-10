import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { forwardRef } from 'react';
import { SelectSheet } from './SelectSheet';

type Props = {
  value: string | null;
  /** items.ts parentOptions(item, items) */
  options: { key: string; title: string }[];
  onChange: (parentKey: string | null) => void;
};

// 항목 key는 서버·구제 모두 비어 있지 않다 — 빈 문자열은 "없음" 줄 전용이다
const NONE = '';

/** 아이디어 머리글 고르기. 첫 줄 "없음"은 뿌리로 둔다 */
export const ParentSheet = forwardRef<BottomSheetModal, Props>(function ParentSheet({ value, options, onChange }, ref) {
  return (
    <SelectSheet
      ref={ref}
      title="머리글"
      closeLabel="머리글 닫기"
      options={[{ key: NONE, label: '없음' }, ...options.map((o) => ({ key: o.key, label: o.title }))]}
      value={value ?? NONE}
      onSelect={(key) => onChange(key === NONE ? null : key)}
    />
  );
});
