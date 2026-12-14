import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { parseDate, toLocalDateTimeString } from '../../tasks/dates';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { PixelPickerField, type PixelFieldSurface } from '../common/PixelField';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

type Props = {
  value: string | null;              // "YYYY-MM-DDTHH:mm"
  onChange: (v: string | null) => void;
  minimumDate?: Date;
  placeholder?: string;
  dateLabel?: string;
  timeLabel?: string;
  disabled?: boolean;
  error?: boolean;
  surface?: PixelFieldSurface;
};

function formatDate(d: Date): string {
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]})`;
}

function formatTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 날짜·시각 분리 2칸 ㉯ 픽커(결정 6 · 설계 §4 · parts_v1 기준).
 * 각 칸을 누르면 안드로이드 기본 날짜/시각 선택 창을 호출한다.
 */
export function DateTimeField({
  value,
  onChange,
  minimumDate,
  placeholder = '선택 안 함',
  dateLabel = '날짜',
  timeLabel = '시각',
  disabled = false,
  error = false,
  surface = 'card',
}: Props) {
  const { colors, fonts } = useTheme();
  const [stage, setStage] = useState<'none' | 'date' | 'time'>('none');
  const [draft, setDraft] = useState<Date>(() => new Date());

  const current = parseDate(value);
  const dateDisplay = current ? formatDate(current) : null;
  const timeDisplay = current ? formatTime(current) : null;

  const openDate = () => {
    if (disabled) return;
    setDraft(current ?? new Date());
    setStage('date');
  };

  const openTime = () => {
    if (disabled) return;
    setDraft(current ?? new Date());
    setStage('time');
  };

  const onPickDate = (event: DateTimePickerEvent, picked?: Date) => {
    if (event.type !== 'set' || !picked) {
      setStage('none');
      return;
    }
    if (current) {
      const merged = new Date(picked);
      merged.setHours(current.getHours(), current.getMinutes(), 0, 0);
      setStage('none');
      onChange(toLocalDateTimeString(merged));
      return;
    }
    setDraft(picked);
    setStage('time');
  };

  const onPickTime = (event: DateTimePickerEvent, picked?: Date) => {
    setStage('none');
    if (event.type !== 'set' || !picked) return;
    const merged = new Date(current ?? draft);
    merged.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    onChange(toLocalDateTimeString(merged));
  };

  return (
    <>
      <View style={styles.row}>
        <PixelPickerField
          testID="datetime-date-field"
          label={dateLabel}
          value={dateDisplay}
          placeholder={placeholder}
          onPress={disabled ? undefined : openDate}
          disabled={disabled}
          error={error}
          surface={surface}
          accessibilityLabel={`${dateLabel} 선택, 현재 ${dateDisplay ?? placeholder}`}
          style={styles.dateField}
        />
        <PixelPickerField
          testID="datetime-time-field"
          label={timeLabel}
          value={timeDisplay}
          placeholder="--:--"
          onPress={disabled ? undefined : openTime}
          disabled={disabled}
          error={error}
          surface={surface}
          accessibilityLabel={`${timeLabel} 선택, 현재 ${timeDisplay ?? '선택 안 함'}`}
          style={styles.timeField}
        />
        {current && (
          <Pressable
            onPress={disabled ? undefined : () => onChange(null)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="일시 지우기"
            accessibilityState={{ disabled }}
            style={({ pressed }) => [
              styles.clearButton,
              { backgroundColor: pressed && !disabled ? colors.chip : 'transparent' },
            ]}
          >
            <Text style={[styles.clear, { color: colors.sub, fontFamily: fonts.chrome }]}>×</Text>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateField: { flex: 1.3, minWidth: 0 },
  timeField: { flex: 1, minWidth: 0 },
  clearButton: {
    width: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  clear: { fontSize: 16, lineHeight: 18 },
});
