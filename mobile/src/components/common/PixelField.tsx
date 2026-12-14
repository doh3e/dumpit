import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useState, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from './hit';
import PixelMark from './PixelMark';

export type PixelFieldSurface = 'card' | 'page';

export type PixelFieldProps = {
  /** 한글 IME 조합 보호용 비제어 입력(defaultValue + inputRef) 또는 숫자 등 제어 입력(value) 모두 지원 */
  defaultValue?: string;
  value?: string;
  onChangeText?: (text: string) => void;
  inputRef?: Ref<TextInput>;
  /** 바텀시트 안에서 키보드 회피가 필요할 때 BottomSheetTextInput을 사용 */
  inSheet?: boolean;
  surface?: PixelFieldSurface;
  label?: string;
  helper?: string;
  error?: string | null;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
  numberOfLines?: number;
  autoFocus?: boolean;
  editable?: boolean;
  keyboardType?: KeyboardTypeOptions;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  /** 글자 수 표시(multiline/긴 입력) — value 또는 별도 currentLength 전달 */
  currentLength?: number;
  showCount?: boolean;
  onFocus?: TextInputProps['onFocus'];
  onBlur?: TextInputProps['onBlur'];
  testID?: string;
};

/**
 * ㉯ 옅은 바탕 + 밑줄 입력 칸(설계 §4 · parts_v1 기준).
 * 기본 2px sub 밑줄, 초점 4px accentText 밑줄, 오류 4px warnText 밑줄 + 칸 아래 한 줄 알림.
 */
export function PixelField({
  defaultValue,
  value,
  onChangeText,
  inputRef,
  inSheet = false,
  surface = 'card',
  label,
  helper,
  error,
  placeholder,
  maxLength,
  multiline = false,
  numberOfLines,
  autoFocus,
  editable = true,
  keyboardType,
  accessibilityLabel,
  style,
  inputStyle,
  currentLength,
  showCount = false,
  onFocus,
  onBlur,
  testID,
}: PixelFieldProps) {
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);

  const hasError = Boolean(error);
  const bg = surface === 'page' ? colors.card : colors.bg;
  const lineWidth = hasError || focused ? 4 : 2;
  const lineColor = hasError ? colors.warnText : focused ? colors.accentText : colors.sub;
  const padBottom = multiline ? (lineWidth === 4 ? 8 : 10) : (lineWidth === 4 ? 8 : 10);

  const InputComponent = inSheet ? BottomSheetTextInput : TextInput;
  const controlledProps = value !== undefined ? { value } : { defaultValue };
  const count = currentLength ?? value?.length ?? defaultValue?.length ?? 0;

  return (
    <View style={[styles.wrap, style]}>
      {label || (showCount && maxLength != null) ? (
        <View style={styles.labelRow}>
          {label ? (
            <Text style={[styles.label, { color: colors.sub, fontFamily: fonts.chrome }]}>
              {label}
            </Text>
          ) : <View />}
          {showCount && maxLength != null ? (
            <Text style={[styles.count, { color: colors.sub, fontFamily: fonts.chrome }]}>
              {count.toLocaleString()} / {maxLength.toLocaleString()}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View
        testID={testID ? `${testID}-box` : undefined}
        style={[
          styles.box,
          {
            backgroundColor: bg,
            borderBottomWidth: lineWidth,
            borderBottomColor: lineColor,
            paddingBottom: padBottom,
            opacity: editable ? 1 : 0.55,
          },
        ]}
      >
        <InputComponent
          // BottomSheetTextInput의 ref 타입은 TextInput과 호환된다
          ref={inputRef as never}
          {...controlledProps}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.sub}
          maxLength={maxLength}
          multiline={multiline}
          numberOfLines={numberOfLines}
          autoFocus={autoFocus}
          editable={editable}
          keyboardType={keyboardType}
          accessibilityLabel={accessibilityLabel}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            multiline && styles.multiline,
            { color: colors.fg, fontFamily: keyboardType === 'number-pad' ? fonts.chrome : fonts.body },
            inputStyle,
          ]}
        />
      </View>
      {hasError ? (
        <Text
          accessibilityRole="alert"
          style={[styles.error, { color: colors.warnText, fontFamily: fonts.body }]}
        >
          {error}
        </Text>
      ) : helper ? (
        <Text style={[styles.helper, { color: colors.sub, fontFamily: fonts.body }]}>
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

export type PixelPickerFieldProps = {
  /** 칸 안 이름표(parts_v1 고르는 칸 규칙) */
  label?: string;
  value: string | null;
  placeholder?: string;
  onPress?: () => void;
  disabled?: boolean;
  error?: boolean;
  surface?: PixelFieldSurface;
  leading?: ReactNode;
  showChevron?: boolean;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** ㉯ 고르는 칸(날짜·시각·선택 메뉴용) — 옅은 바탕 + 밑줄 + 이름표 안쪽 + ▾ */
export function PixelPickerField({
  label,
  value,
  placeholder = '선택',
  onPress,
  disabled = false,
  error = false,
  surface = 'card',
  leading,
  showChevron = true,
  accessibilityLabel,
  style,
  testID,
}: PixelPickerFieldProps) {
  const { colors, fonts } = useTheme();
  const bg = surface === 'page' ? colors.card : colors.bg;
  const lineWidth = error ? 4 : 2;
  const lineColor = error ? colors.warnText : colors.sub;
  const display = value || placeholder;
  const isPlaceholder = !value;

  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.picker,
        {
          backgroundColor: pressed && !disabled ? colors.chip : bg,
          borderBottomWidth: lineWidth,
          borderBottomColor: lineColor,
          paddingBottom: lineWidth === 4 ? 6 : 8,
          opacity: disabled ? 0.55 : 1,
        },
        style,
      ]}
    >
      {leading}
      <View style={styles.pickerTextCol}>
        {label ? (
          <Text style={[styles.pickerLabel, { color: colors.sub, fontFamily: fonts.chrome }]} numberOfLines={1}>
            {label}
          </Text>
        ) : null}
        <Text
          style={[
            styles.pickerValue,
            {
              color: isPlaceholder ? colors.sub : colors.fg,
              fontFamily: fonts.chrome,
            },
          ]}
          numberOfLines={1}
        >
          {display}
        </Text>
      </View>
      {showChevron ? <PixelMark name="chevron" size={12} color={colors.sub} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, lineHeight: 16 },
  count: { fontSize: 12, lineHeight: 16 },
  box: {
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  input: {
    fontSize: 14,
    lineHeight: 20,
    padding: 0,
    margin: 0,
    minHeight: 24,
  },
  multiline: {
    minHeight: 56,
    textAlignVertical: 'top',
  },
  error: { fontSize: 12, lineHeight: 18 },
  helper: { fontSize: 12, lineHeight: 18 },
  picker: {
    minHeight: MIN_TOUCH,
    borderRadius: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  pickerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pickerLabel: { fontSize: 12, lineHeight: 14 },
  pickerValue: { fontSize: 13, lineHeight: 18 },
});
