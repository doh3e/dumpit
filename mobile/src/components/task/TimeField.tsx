import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { PixelPickerField, type PixelFieldSurface } from '../common/PixelField';

type Props = {
  value: string;                     // "HH:mm"
  onChange: (v: string) => void;
  accessibilityLabel?: string;
  label?: string;
  disabled?: boolean;
  surface?: PixelFieldSurface;
};

function toDate(value: string): Date {
  const [h, m] = value.split(':').map(Number);
  const d = new Date();
  d.setHours(Number.isNaN(h) ? 0 : h, Number.isNaN(m) ? 0 : m, 0, 0);
  return d;
}

/** 시간 단독 ㉯ 픽커 — 안드로이드 기본 시간 선택 창 호출(루틴 시각용) */
export function TimeField({ value, onChange, accessibilityLabel, label, disabled = false, surface = 'card' }: Props) {
  const [open, setOpen] = useState(false);

  const onPick = (event: DateTimePickerEvent, picked?: Date) => {
    setOpen(false);
    if (event.type !== 'set' || !picked) return;
    onChange(`${String(picked.getHours()).padStart(2, '0')}:${String(picked.getMinutes()).padStart(2, '0')}`);
  };

  return (
    <>
      <PixelPickerField
        label={label}
        value={value}
        onPress={() => setOpen(true)}
        disabled={disabled}
        surface={surface}
        accessibilityLabel={accessibilityLabel ?? `시간 선택, 현재 ${value}`}
      />
      {open && !disabled && <DateTimePicker value={toDate(value)} mode="time" is24Hour onChange={onPick} />}
    </>
  );
}
