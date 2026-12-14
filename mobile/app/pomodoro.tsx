import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { announce } from '../src/a11y/announce';
import { PomodoroSettingsSheet } from '../src/components/pomodoro/PomodoroSettingsSheet';
import { TaskPickerSheet, type PickedTask } from '../src/components/pomodoro/TaskPickerSheet';
import { TimerRing } from '../src/components/pomodoro/TimerRing';
import { RetroButton } from '../src/components/retro/RetroButton';
import { RetroCard } from '../src/components/retro/RetroCard';
import { useToast } from '../src/components/retro/ToastProvider';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import PixelGlyph from '../src/components/common/PixelGlyph';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useContentFrame } from '../src/layout/useContentFrame';
import { DEFAULT_SETTINGS, deriveState, phaseTotalSec, type PomodoroSettings } from '../src/pomodoro/engine';
import {
  checkExactAlarm, openAlarmSettings, requestNotificationPermission,
} from '../src/pomodoro/notifications';
import { loadSettings, saveSettings } from '../src/pomodoro/persistence';
import {
  getSession, initPomodoro, isPomodoroLoaded, pauseSession, reconcile, resumeSession, startSession, subscribe,
} from '../src/pomodoro/store';
import { resetPomodoro, useResetConfirm } from '../src/pomodoro/useResetConfirm';
import { usePomodoroClock } from '../src/pomodoro/useSessionClock';
import { keys } from '../src/query/keys';
import { mirrorPomodoroIdle } from '../src/widget/mirror';
import { useTheme } from '../src/theme/useTheme';

// 저장된 세션을 읽기 전(위젯 딥링크 콜드 스타트)이거나 그 사이 세션이 생겼으면 시작하지 않는다 — 시작은 진행 중 세션을 덮어쓴다
function canStartNewSession(): boolean {
  return isPomodoroLoaded() && !getSession();
}

export default function PomodoroScreen() {
  const { sheet } = useLocalSearchParams<{ sheet?: string }>();
  const { colors, fonts, pomo } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame(24);
  const toast = useToast();
  const confirmDialog = useConfirm();
  const qc = useQueryClient();
  const { session, now } = usePomodoroClock();
  const loaded = useSyncExternalStore(subscribe, isPomodoroLoaded);

  const [settings, setSettings] = useState<PomodoroSettings>(DEFAULT_SETTINGS);
  const [picked, setPicked] = useState<PickedTask | null>(null);
  const [starting, setStarting] = useState(false);
  const settingsSheet = useRef<BottomSheetModal>(null);
  const pickerSheet = useRef<BottomSheetModal>(null);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  // 위젯 딥링크 콜드 스타트는 (tabs)를 거치지 않아 저장된 세션을 읽지 않은 채 이 화면이 열린다.
  // 이미 읽었으면 다시 읽지 않는다 — 다시 읽으면 저장 중인 세션을 옛 값으로 덮을 수 있다.
  useEffect(() => {
    if (!isPomodoroLoaded()) void initPomodoro();
  }, []);

  // 위젯 딥링크 — 고정 열거값만 받는다(보안 감사 재감사 트리거 참조). 값에 id·토큰을 싣지 않는다.
  // 저장된 세션을 읽은 뒤에만 판단한다 — 읽기 전의 null로 시트를 열면 진행 중 세션을 새로 시작해 덮을 수 있다.
  useEffect(() => {
    if (!sheet || !loaded) return;
    if (!getSession()) {
      if (sheet === 'task') pickerSheet.current?.present();
      else if (sheet === 'settings') settingsSheet.current?.present();
    }
    router.setParams({ sheet: undefined });
  }, [sheet, loaded]);

  const derived = session ? deriveState(session, now) : null;

  const phase = derived?.phase ?? null;
  const longBreak = derived?.long ?? false;

  const prevPhase = useRef<string | null>(null);
  useEffect(() => {
    if (prevPhase.current && phase && phase !== prevPhase.current) {
      if (phase === 'BREAK') announce(`집중 끝. ${longBreak ? '긴 ' : ''}휴식을 시작해요`);
      else if (phase === 'FOCUS') announce('휴식 끝. 집중을 시작해요');
      else if (phase === 'DONE') announce('모든 세트를 완료했어요');
    }
    prevPhase.current = phase;
  }, [phase, longBreak]);

  // 정산 결과 표시는 홈의 보류 소비가 담당(전역 토스트) — 여기선 정산·알림 재계획만 트리거
  useFocusEffect(
    useCallback(() => {
      reconcile();
    }, []),
  );

  const doStart = useCallback(async () => {
    if (!canStartNewSession()) return;
    setStarting(true);
    try {
      await startSession(settings, picked);
      qc.invalidateQueries({ queryKey: keys.planning });
    } catch (e) {
      toast.error(getApiErrorMessage(e, '타이머를 시작하지 못했어요.'));
    } finally {
      setStarting(false);
    }
  }, [settings, picked, qc, toast]);

  const onStart = useCallback(async () => {
    if (!canStartNewSession()) return;
    const notifOk = await requestNotificationPermission();
    // 시작 자체는 성공한 흐름이라 안내 토스트 — error()는 sticky라 성공 경로를 막는다
    if (!notifOk) toast.show('알림 권한이 없어 타이머 알림이 오지 않아요.');
    const exact = await checkExactAlarm();
    if (!exact) {
      const openSettings = await confirmDialog({
        title: '정확한 알람 권한',
        body: '허용하지 않으면 집중·휴식 전환 알림이 몇 분 늦을 수 있어요.\n설정의 "알람 및 리마인더"에서 허용할 수 있어요.',
        cancelLabel: '그냥 시작',
        confirmLabel: '설정 열기',
      });
      if (openSettings) {
        openAlarmSettings();
      } else {
        await doStart();
      }
      return;
    }
    await doStart();
  }, [confirmDialog, doStart, toast]);

  const onReset = useResetConfirm(toast);

  const applySettings = useCallback((s: PomodoroSettings) => {
    setSettings(s);
    saveSettings(s);
    if (!getSession()) void mirrorPomodoroIdle(s);
    settingsSheet.current?.dismiss();
  }, []);

  const pickTask = useCallback((t: PickedTask | null) => {
    setPicked(t);
    pickerSheet.current?.dismiss();
  }, []);

  const totalSec = session && derived ? phaseTotalSec(session.settings, derived) : settings.focusMin * 60;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="뽀모도로" icon={<PixelGlyph name="tomato" size={24} />} />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 32 }]}>
        {session && derived ? (
          <>
            <TimerRing remainingSec={derived.remainingSec} totalSec={totalSec} phase={derived.phase} long={derived.long} />
            {session.taskTitle && (
              <View style={styles.iconLine}>
                <PixelGlyph name="target" size={24} />
                <Text numberOfLines={1} style={[styles.taskLine, { color: colors.sub, fontFamily: fonts.body }]}>
                  {session.taskTitle}
                </Text>
              </View>
            )}
            <Text style={[styles.setLine, { color: colors.sub, fontFamily: fonts.chrome }]}>
              {session.settings.setsTarget === 0
                ? `완료한 세트 ${derived.completedFocusCount}`
                : `세트 ${Math.min(derived.completedFocusCount + (derived.phase === 'FOCUS' ? 1 : 0), Math.max(session.settings.setsTarget, 1))}/${session.settings.setsTarget || '∞'}`}
            </Text>

            {derived.phase === 'DONE' ? (
              <RetroCard appearance="refined" style={styles.doneCard}>
                <View style={styles.iconLine}>
                  <PixelGlyph name="party" size={24} />
                  <Text style={[styles.doneText, { color: colors.fg, fontFamily: fonts.display }]}>
                    모든 세트를 마쳤어요. 정산이 안 됐다면 네트워크 연결 후 다시 열어주세요.
                  </Text>
                </View>
                <RetroButton appearance="refined" label="타이머 정리" onPress={() => { void resetPomodoro(toast); }} />
              </RetroCard>
            ) : (
              <View style={styles.controls}>
                {session.pausedAt != null ? (
                  <RetroButton
                    appearance="refined"
                    variant="pomo"
                    label="재개"
                    icon={<PixelGlyph name="play" size={24} tone="mono" color={pomo.onFocus} />}
                    onPress={() => resumeSession()}
                    style={styles.controlBtn}
                  />
                ) : (
                  <RetroButton
                    appearance="refined"
                    label="일시정지"
                    variant="ghost"
                    icon={<PixelGlyph name="pause" size={24} tone="mono" color={colors.fg} />}
                    onPress={() => pauseSession()}
                    style={styles.controlBtn}
                  />
                )}
                <RetroButton appearance="refined" label="리셋" variant="danger" size="sm" onPress={onReset} />
              </View>
            )}
          </>
        ) : (
          <>
            <TimerRing remainingSec={settings.focusMin * 60} totalSec={settings.focusMin * 60} phase="FOCUS" />
            <Pressable
              onPress={() => pickerSheet.current?.present()}
              accessibilityRole="button"
              accessibilityLabel="집중할 태스크 고르기"
              style={({ pressed }) => [styles.taskPickBtn, { borderColor: pressed ? colors.fg : colors.line, backgroundColor: pressed ? colors.chip : colors.card }]}
            >
              <View style={styles.iconLine}>
                <PixelGlyph name="target" size={24} />
                <Text numberOfLines={1} style={[styles.taskPickText, { color: picked ? colors.fg : colors.sub, fontFamily: fonts.body }]}>
                  {picked ? picked.title : '집중할 태스크 고르기 (선택)'}
                </Text>
              </View>
            </Pressable>
            <Text style={[styles.summary, { color: colors.sub, fontFamily: fonts.chrome }]}>
              집중 {settings.focusMin}분 · 휴식 {settings.breakMin}분 · {settings.setsTarget === 0 ? '∞' : settings.setsTarget}세트
            </Text>
            <RetroButton appearance="refined" label="집중 시작" variant="pomo" onPress={onStart} busy={starting} style={styles.startBtn} />
            <RetroButton appearance="refined" label="타이머 설정" variant="ghost" size="sm" onPress={() => settingsSheet.current?.present()} />
          </>
        )}
      </ScrollView>

      <PomodoroSettingsSheet ref={settingsSheet} initial={settings} onApply={applySettings} />
      <TaskPickerSheet ref={pickerSheet} onPick={pickTask} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8 },
  back: { fontSize: 22 },
  title: { fontSize: 18, flex: 1, textAlign: 'center' },
  headerSpacer: { width: 22 },
  body: { padding: 24, gap: 16, alignItems: 'stretch' },
  iconLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  taskLine: { fontSize: 14, textAlign: 'center', flexShrink: 1 },
  setLine: { fontSize: 12, textAlign: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 8 },
  controlBtn: { minWidth: 160 },
  doneCard: { gap: 12, marginTop: 8 },
  doneText: { fontSize: 14, lineHeight: 22, flexShrink: 1 },
  taskPickBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48 },
  taskPickText: { fontSize: 14, flexShrink: 1 },
  summary: { fontSize: 12, textAlign: 'center' },
  startBtn: { marginTop: 4 },
});
