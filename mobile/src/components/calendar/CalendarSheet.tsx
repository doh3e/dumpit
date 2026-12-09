import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetFocus } from '../../a11y/useSheetFocus';
import type { TaskResponse } from '../../api/types';
import { useCalendarImport } from '../../hooks/useCalendarImport';
import { useContentFrame } from '../../layout/useContentFrame';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import { MiniCalendar } from '../home/MiniCalendar';

type Props = {
  tasks: TaskResponse[];
  onTaskAdded(): Promise<boolean>;
  syncKey: number;
};

// CalendarView 격자가 이 좌우 여백을 전제로 밖으로 나간다(GRID_BLEED)
const SHEET_PAD = 16;

/** 달력 바텀시트 — 홈 "달력 보기"가 연다(설계 §4.1-9 모바일) */
export const CalendarSheet = forwardRef<BottomSheetModal, Props>(
  function CalendarSheet({ tasks, onTaskAdded, syncKey }, ref) {
    const { colors, fonts } = useTheme();
    const insets = useSafeAreaInsets();
    const frame = useContentFrame(SHEET_PAD);
    const { height: windowHeight } = useWindowDimensions();
    const topInset = insets.top + 12;
    // 날짜를 고르면 목록이 격자 아래로 붙는다 — 화면 비율로 자르지 않고 남은 높이까지 키운다
    const maxContentHeight = Math.max(0, windowHeight - topInset - insets.bottom - 12);
    // gorhom은 렌더마다 새 핸들을 내준다 — 위임 객체를 한 번 내줘서 콜백 ref·객체 ref 모두 최신 시트를 부르게 한다
    const sheetRef = useRef<BottomSheetModal>(null);
    const { headingRef, onChange } = useSheetFocus(() => sheetRef.current?.dismiss());
    // 시트 내용은 닫힐 때 언마운트된다 — 가져오기 잠금은 여기(항상 마운트)에 둬야 닫았다 열어도 남는다
    const { importStateOf, onImport } = useCalendarImport({ tasks, onTaskAdded, syncKey });
    useImperativeHandle(ref, (): BottomSheetModal => ({
      present: (...args) => sheetRef.current?.present(...args),
      dismiss: (...args) => sheetRef.current?.dismiss(...args),
      snapToIndex: (...args) => sheetRef.current?.snapToIndex(...args),
      snapToPosition: (...args) => sheetRef.current?.snapToPosition(...args),
      expand: (...args) => sheetRef.current?.expand(...args),
      collapse: (...args) => sheetRef.current?.collapse(...args),
      close: (...args) => sheetRef.current?.close(...args),
      forceClose: (...args) => sheetRef.current?.forceClose(...args),
    }), []);

    return (
      <BottomSheetModal
        ref={sheetRef}
        enableDynamicSizing
        topInset={topInset}
        maxDynamicContentSize={maxContentHeight}
        onChange={onChange}
        backgroundStyle={{ backgroundColor: colors.card, borderRadius: 0, borderTopWidth: 2, borderTopColor: colors.pxLine }}
        handleIndicatorStyle={{ backgroundColor: colors.line, width: 40, height: 4, borderRadius: 0 }}
      >
        {/* 일반 ScrollView는 시트 팬 제스처에 먹혀 스크롤 불가 — 시트 전용 스크롤러.
            하단 인셋 — 고정 paddingBottom만 두면 edge-to-edge에서 마지막 행이 OS 내비 바에 가려진다 */}
        <BottomSheetScrollView
          accessibilityViewIsModal
          contentContainerStyle={StyleSheet.flatten([frame, { paddingBottom: insets.bottom + 24 }])}
        >
          <View style={styles.headingRow}>
            <Text
              ref={headingRef}
              accessibilityRole="header"
              style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
            >
              달력
            </Text>
            <Pressable
              onPress={() => sheetRef.current?.dismiss()}
              accessibilityRole="button"
              accessibilityLabel="달력 닫기"
              style={styles.close}
            >
              {({ pressed }) => (
                <Text style={[styles.closeText, { color: pressed ? colors.fg : colors.sub, fontFamily: fonts.body }]}>닫기</Text>
              )}
            </Pressable>
          </View>
          <MiniCalendar tasks={tasks} importStateOf={importStateOf} onImport={onImport} />
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

const styles = StyleSheet.create({
  headingRow: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, lineHeight: 22 },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 13, lineHeight: 18 },
});
