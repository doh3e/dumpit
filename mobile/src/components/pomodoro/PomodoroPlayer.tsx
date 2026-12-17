import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { NO_TASK_LABEL, PICK_LABEL, spokenModeLabel } from '../../pomodoro/labels';
import { mixHex } from '../../theme/mix';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';
import PixelGlyph from '../common/PixelGlyph';
import PixelMark from '../common/PixelMark';
import { MIN_TOUCH } from '../common/hit';

export type PomodoroPrimary = 'start' | 'pause' | 'resume';

type Props = {
  modeLabel: string;
  breakBand: boolean;
  taskTitle: string | null;
  onPickTask?: () => void;
  remainingSec: number;
  elapsedSec: number;
  totalSec: number;
  primary: PomodoroPrimary;
  onPrimary: () => void;
  stopEnabled: boolean;
  onStop: () => void;
  settingsEnabled: boolean;
  onSettings: () => void;
  summary: string;
  busy?: boolean;
  /** 모든 세트를 마친 세션에만 준다 — 버튼 줄 자리에 완료 한 줄과 '타이머 정리'가 온다 */
  onClearDone?: () => void;
};

const ICON = 24;
const PLAY = 72;
// 띠는 화면 좌우 여백까지 칸 밖으로 넓힌다 — app/pomodoro.tsx의 useContentFrame(16)과 같이 바꾼다
const SIDE = 16;
// 웹 사이드바·위젯의 흐린 버튼과 같은 값
const DISABLED_OPACITY = 0.4;

const PRIMARY_LABEL: Record<PomodoroPrimary, string> = { start: '시작', pause: '일시정지', resume: '다시 시작' };

function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function IconButton({ icon, label, enabled, onPress }: {
  icon: 'stop' | 'setting';
  label: string;
  enabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && enabled ? { backgroundColor: colors.chip } : null,
        enabled ? null : styles.dim,
      ]}
    >
      <PixelGlyph name={icon} size={ICON} tone="mono" color={colors.fg} />
    </Pressable>
  );
}

// 순서·버튼 이름은 위젯 PomodoroContent·웹 사이드바 PomodoroTimer와 같이 둔다
// (맨 윗줄 → 고르는 칸 → 남은 시간 → 재생바 → [■][▶/❚❚][⚙])
export function PomodoroPlayer({
  modeLabel, breakBand, taskTitle, onPickTask, remainingSec, elapsedSec, totalSec,
  primary, onPrimary, stopEnabled, onStop, settingsEnabled, onSettings, summary, busy, onClearDone,
}: Props) {
  const { colors, fonts, pomo } = useTheme();
  const pickEnabled = onPickTask != null;
  const pickValue = taskTitle ?? NO_TASK_LABEL;
  const lineColor = breakBand ? pomo.restLine : pomo.focus;
  const pct = totalSec > 0 ? Math.min(100, Math.max(0, (elapsedSec / totalSec) * 100)) : 0;
  // compose.ts accentDrop과 같은 식 — 스킨이 없으면 accentDrop과 같은 색이 된다
  const drop = mixHex(pomo.focus, colors.edge, 0.62);

  return (
    <View>
      <Text
        testID="pomodoro-mode"
        accessibilityLabel={spokenModeLabel(modeLabel)}
        style={[
          styles.mode,
          { fontFamily: fonts.chrome, color: breakBand ? pomo.restText : colors.accentText },
          breakBand ? { backgroundColor: pomo.rest } : null,
        ]}
      >
        {modeLabel}
      </Text>

      <PixelFrame color={colors.line} style={styles.pickFrame}>
        <Pressable
          onPress={onPickTask}
          disabled={!pickEnabled}
          accessibilityRole="button"
          accessibilityLabel={`${PICK_LABEL} ${pickValue}`}
          accessibilityHint={pickEnabled ? '할 일 고르기' : undefined}
          accessibilityState={{ disabled: !pickEnabled }}
          style={({ pressed }) => [styles.pick, { backgroundColor: pressed && pickEnabled ? colors.chip : colors.card }]}
        >
          {({ pressed }) => {
            // chip 위에서는 sub가 4.5:1을 못 지키는 테마가 있다
            const sub = pressed && pickEnabled ? colors.subOnChip : colors.sub;
            return (
              <>
                <View style={styles.pickText}>
                  <Text style={[styles.pickLabel, { fontFamily: fonts.body, color: sub }]}>{PICK_LABEL}</Text>
                  <Text
                    numberOfLines={2}
                    style={[styles.pickValue, { fontFamily: fonts.bodyBold, color: taskTitle ? colors.fg : sub }]}
                  >
                    {pickValue}
                  </Text>
                </View>
                <View style={[styles.chevron, pickEnabled ? null : styles.dim]}>
                  <PixelMark name="chevron" size={24} color={sub} />
                </View>
              </>
            );
          }}
        </Pressable>
      </PixelFrame>

      <View accessible accessibilityRole="timer" accessibilityLabel={`남은 시간 ${mmss(remainingSec)}`} style={styles.timeBox}>
        {/* 이미 72라 글자 배율을 곱하지 않는다 — 곱하면 좁은 폭에서 'mmm:ss'가 한 줄을 넘는다 */}
        <Text
          maxFontSizeMultiplier={1}
          style={[styles.time, { fontFamily: fonts.chrome, color: primary === 'resume' ? colors.sub : colors.fg }]}
        >
          {mmss(remainingSec)}
        </Text>
      </View>

      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`지난 시간 ${mmss(elapsedSec)}, 전체 ${mmss(totalSec)}`}
        accessibilityValue={{ min: 0, max: Math.max(0, totalSec), now: Math.max(0, Math.min(elapsedSec, totalSec)) }}
      >
        <View style={[styles.track, { backgroundColor: colors.line }]}>
          <View style={[styles.fill, { width: `${pct}%`, backgroundColor: lineColor }]} />
          <View style={[styles.knob, { left: `${pct}%`, backgroundColor: lineColor }]} />
        </View>
        <View style={styles.times}>
          <Text style={[styles.barTime, { fontFamily: fonts.chrome, color: colors.sub }]}>{mmss(elapsedSec)}</Text>
          <Text style={[styles.barTime, { fontFamily: fonts.chrome, color: colors.sub }]}>{mmss(totalSec)}</Text>
        </View>
      </View>

      {onClearDone ? (
        <View style={styles.done}>
          <Text style={[styles.doneText, { fontFamily: fonts.display, color: colors.fg }]}>모든 세트를 마쳤어요</Text>
          <PixelButton block size="lg" label="타이머 정리" onPress={onClearDone} />
        </View>
      ) : (
        <View style={styles.controls}>
          <IconButton icon="stop" label="그만하기" enabled={stopEnabled} onPress={onStop} />
          <Pressable
            onPress={onPrimary}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={PRIMARY_LABEL[primary]}
            accessibilityState={{ disabled: !!busy, busy: !!busy }}
            style={styles.primaryTarget}
          >
            {({ pressed }) => (
              <PixelFrame color={pressed && !busy ? colors.fg : pomo.focus} drop={{ color: drop, height: 6 }}>
                <View style={[styles.primary, { backgroundColor: pomo.focus }]}>
                  {busy ? (
                    <ActivityIndicator color={pomo.onFocus} />
                  ) : (
                    <PixelGlyph name={primary === 'pause' ? 'pause' : 'play'} size={ICON} tone="mono" color={pomo.onFocus} />
                  )}
                </View>
              </PixelFrame>
            )}
          </Pressable>
          <IconButton icon="setting" label="뽀모도로 설정" enabled={settingsEnabled} onPress={onSettings} />
        </View>
      )}

      <Text style={[styles.summary, { fontFamily: fonts.body, color: colors.sub }]}>{summary}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mode: { fontSize: 14, lineHeight: 20, textAlign: 'center', paddingVertical: 8, marginHorizontal: -SIDE, marginBottom: 16 },
  pickFrame: { margin: 2 },
  pick: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 16, paddingRight: 8 },
  pickText: { flex: 1, minWidth: 0, gap: 4 },
  pickLabel: { fontSize: 12, lineHeight: 16 },
  pickValue: { fontSize: 16, lineHeight: 24 },
  chevron: { width: ICON, alignItems: 'center' },
  dim: { opacity: DISABLED_OPACITY },
  timeBox: { marginTop: 32, marginBottom: 24 },
  time: { fontSize: 72, lineHeight: 72, textAlign: 'center', fontVariant: ['tabular-nums'] },
  track: { height: 4, marginHorizontal: 4 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  knob: { position: 'absolute', top: -4, width: 8, height: 12, marginLeft: -4 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, marginHorizontal: 4 },
  barTime: { fontSize: 13, lineHeight: 20 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 32, marginTop: 32 },
  iconButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  primaryTarget: { margin: 2, minWidth: PLAY, minHeight: PLAY },
  primary: { width: PLAY, height: PLAY, alignItems: 'center', justifyContent: 'center' },
  done: { marginTop: 32, gap: 16 },
  doneText: { fontSize: 15, lineHeight: 24, textAlign: 'center' },
  summary: { fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 32 },
});
