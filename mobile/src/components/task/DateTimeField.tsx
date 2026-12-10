import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { parseDate, toLocalDateTimeString } from '../../tasks/dates';
import { useTheme } from '../../theme/useTheme';
import { PixelIcon } from '../common/PixelIcon';

type Props = {
  value: string | null;              // "YYYY-MM-DDTHH:mm"
  onChange: (v: string | null) => void;
  minimumDate?: Date;
  placeholder?: string;
  disabled?: boolean;
};

/** 날짜→시간 2단계 안드로이드 픽커. 표시 "M/D HH:mm" (둥근모) */
export function DateTimeField({ value, onChange, minimumDate, placeholder = '선택 안 함', disabled = false }: Props) {
  const { colors, fonts } = useTheme();
  const [stage, setStage] = useState<'none' | 'date' | 'time'>('none');
  const [draft, setDraft] = useState<Date>(new Date());

  const current = parseDate(value);
  const label = current
    ? `${current.getMonth() + 1}/${current.getDate()} ${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`
    : placeholder;

  const onPickDate = (event: DateTimePickerEvent, picked?: Date) => {
    if (event.type !== 'set' || !picked) {
      setStage('none');
      return;
    }
    setDraft(picked);
    setStage('time');
  };

  const onPickTime = (event: DateTimePickerEvent, picked?: Date) => {
    setStage('none');
    if (event.type !== 'set' || !picked) return;
    const merged = new Date(draft);
    merged.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    onChange(toLocalDateTimeString(merged));
  };

  return (
    <>
      <View style={[styles.field, { borderColor: colors.line, backgroundColor: colors.card }]}>
        <Pressable
          onPress={disabled ? undefined : () => {
            setDraft(current ?? new Date());
            setStage('date');
          }}
          accessibilityRole="button"
          accessibilityLabel={`일시 선택, 현재 ${label}`}
          accessibilityState={{ disabled }}
          style={({ pressed }) => [styles.choose, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
        >
        <Text style={[styles.text, { color: colors.fg, fontFamily: fonts.chrome }]}>
          <PixelIcon name="calendar" size={12} /> {label}
        </Text>
        </Pressable>
        {current && (
          <Pressable
            onPress={disabled ? undefined : () => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel="일시 지우기"
            accessibilityState={{ disabled }}
            style={({ pressed }) => [styles.clearButton, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
          >
            <Text style={[styles.clear, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>✕</Text>
          </Pressable>
        )}
      </View>
      {stage === 'date' && !disabled && (
        <DateTimePicker value={draft} mode="date" minimumDate={minimumDate} onChange={onPickDate} />
      )}
      {stage === 'time' && !disabled && (
        <DateTimePicker value={draft} mode="time" is24Hour onChange={onPickTime} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, minHeight: 48,
  },
  choose: { flex: 1, minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8 },
  clearButton: { width: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  text: { fontSize: 12 },
  clear: { fontSize: 12 },
});
