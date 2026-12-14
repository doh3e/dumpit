import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { useSaveSettings, useUserSettings } from '../../query/routineHooks';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import { PixelCheckbox } from '../common/PixelCheckbox';
import PixelDots from '../common/PixelDots';
import { PixelSwitch } from '../common/PixelSwitch';
import { useToast } from '../common/ToastProvider';
import { NOTIFICATION_THRESHOLDS, toggleThreshold } from './notificationOptions';

/** 알림 설정 묶음(settings_v2) — 점선 행, 도트 스위치(fg 채움), 3×2 도트 체크박스, 로딩/실패/꺼짐 상태 */
export function NotificationSettingsCard() {
  const { colors, fonts } = useTheme();
  const query = useUserSettings();
  const settings = query.data;
  const save = useSaveSettings();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const patch = (p: Parameters<typeof save.mutate>[0]) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setFeedback(null);
    save.mutate(p, {
      onSuccess: () => setFeedback({ kind: 'success', message: '계정에 저장했어요.' }),
      onError: (e) => {
        const message = getApiErrorMessage(e, '저장하지 못했어요.');
        setFeedback({ kind: 'error', message });
        toast.error(message);
      },
      onSettled: () => {
        pendingRef.current = false;
        setPending(false);
      },
    });
  };

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
        알림
      </Text>
      <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
        바꾸면 바로 계정에 저장돼요.
      </Text>

      <PixelDots />

      {query.isLoading && !settings ? (
        <View style={styles.skeletonWrap} accessibilityLabel="알림 설정을 불러오는 중">
          {[0, 1].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <View style={styles.skeletonCol}>
                <View style={[styles.skeletonTitle, { backgroundColor: colors.chip }]} />
                <View style={[styles.skeletonSub, { backgroundColor: colors.chip }]} />
              </View>
              <View style={[styles.skeletonSwitch, { backgroundColor: colors.chip }]} />
            </View>
          ))}
        </View>
      ) : !settings ? (
        <View style={styles.errorRow} accessibilityRole="alert">
          <Text style={[styles.errorMsg, { color: colors.fg, fontFamily: fonts.body }]}>
            알림 설정을 불러오지 못했어요.
          </Text>
          <PixelButton
            label="다시 시도"
            secondary
            onPress={() => { void query.refetch(); }}
          />
        </View>
      ) : (
        <View style={styles.rows}>
          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>알림 받기</Text>
            <PixelSwitch
              value={settings.notificationsEnabled}
              disabled={pending}
              onValueChange={(v) => patch({ notificationsEnabled: v })}
              accessibilityLabel="알림 받기 스위치"
            />
          </View>

          {settings.notificationsEnabled ? (
            <>
              <PixelDots />
              <View style={styles.thresholdBlock}>
                <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>알림 시점</Text>
                <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
                  처음 감지 시는 항상 알려드려요. 추가로 받을 시점을 선택하세요.
                </Text>
                <View style={styles.thresholdGrid} accessibilityLabel="알림 시점">
                  {NOTIFICATION_THRESHOLDS.map((t) => {
                    const checked = settings.notificationThresholds.includes(t.min);
                    return (
                      <View key={t.min} style={styles.thresholdCell}>
                        <PixelCheckbox
                          tone="fg"
                          checked={checked}
                          disabled={pending}
                          onChange={() => patch({ notificationThresholds: toggleThreshold(settings.notificationThresholds, t.min) })}
                          label={t.label}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.thresholdLabel,
                            { color: pending ? colors.sub : colors.fg, fontFamily: fonts.body },
                          ]}
                        >
                          {t.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              <PixelDots />
              <View style={styles.rowBlock}>
                <View style={styles.row}>
                  <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>아침 브리핑</Text>
                  <PixelSwitch
                    value={settings.briefingEnabled}
                    disabled={pending}
                    onValueChange={(v) => patch({ briefingEnabled: v })}
                    accessibilityLabel="아침 브리핑 스위치"
                  />
                </View>
                <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
                  활동 시작 시각에 오늘 할 일 요약을 받아요. 밤사이 억제된 알림도 여기에 합산돼요.
                </Text>
              </View>
            </>
          ) : (
            <>
              <PixelDots />
              <Text style={[styles.offNote, { color: colors.sub, fontFamily: fonts.body }]}>
                알림이 꺼져 있어요. 켜면 마감 알림과 아침 브리핑을 받을 수 있어요.
              </Text>
            </>
          )}
        </View>
      )}

      {feedback && (
        <Text
          accessibilityLiveRegion={feedback.kind === 'error' ? 'assertive' : 'polite'}
          style={[
            styles.feedback,
            { color: feedback.kind === 'error' ? colors.dangerText : colors.sub, fontFamily: fonts.body },
          ]}
        >
          {feedback.message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, lineHeight: 24 },
  rows: { gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  rowBlock: { paddingVertical: 6, gap: 4 },
  label: { fontSize: 14, lineHeight: 20 },
  hint: { fontSize: 12, lineHeight: 18 },
  offNote: { fontSize: 13, lineHeight: 19, paddingVertical: 10 },
  thresholdBlock: { paddingVertical: 10, gap: 6 },
  thresholdGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 2,
  },
  thresholdCell: {
    width: '33.333%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 4,
  },
  thresholdLabel: { fontSize: 12, lineHeight: 16, flexShrink: 1 },
  feedback: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    flexWrap: 'wrap',
  },
  errorMsg: { fontSize: 13, lineHeight: 19, flexShrink: 1 },
  skeletonWrap: { gap: 12, paddingVertical: 8 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  skeletonCol: { flex: 1, gap: 6 },
  skeletonTitle: { height: 16, width: '40%' },
  skeletonSub: { height: 12, width: '70%' },
  skeletonSwitch: { width: 40, height: 20 },
});
