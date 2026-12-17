import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { announce } from '../../a11y/announce';
import { SHELL } from '../../layout/homeMetrics';
import { useContentFrame } from '../../layout/useContentFrame';
import { deriveState, phaseTotalSec } from '../../pomodoro/engine';
import { pauseSession, resumeSession } from '../../pomodoro/store';
import { useResetConfirm } from '../../pomodoro/useResetConfirm';
import { usePomodoroClock } from '../../pomodoro/useSessionClock';
import { useTheme } from '../../theme/useTheme';
import PixelGlyph from '../common/PixelGlyph';
import { useToast } from '../common/ToastProvider';

const BAR = 3;
const ICON = 24;
// 44 가로는 시안 간격이 두 버튼을 나란히 강제해 허용된 예외(판정 3)
const BUTTON_W = 44;
// 머리줄 규칙: 첫 아이콘·마지막 아이콘의 보이는 가장자리가 본문 16 선에 온다
const EDGE = 16;
const ROW = SHELL.strip - BAR;
const TITLE_LINE = 19;
const STATUS_LINE = 17;
// 줄 높이가 SHELL.strip으로 고정이라 두 줄이 글자를 키워도 48 안에 들어야 한다: (19 + 17) × 1.3 = 46.8
const MAX_FONT_SCALE = 1.3;

const pad2 = (n: number) => String(n).padStart(2, '0');

// 읽기 이름이 매초 바뀌면 TalkBack이 포커스된 본문을 계속 다시 읽는다 — 분 단위(올림)로 두어 1분에 한 번만 바뀌게 한다
const minutesLeft = (sec: number) => (sec < 60 ? '1분 미만' : `${Math.ceil(sec / 60)}분`);

/** 집중·일시정지·휴식 중에만 탭바 위에 붙는 줄. 보이는 글자에 "뽀모도로"를 쓰지 않는다(설계 §4.3) */
export function PomodoroStrip() {
  const { colors, pomo, fonts } = useTheme();
  const frame = useContentFrame(0);
  const toast = useToast();
  const confirmReset = useResetConfirm(toast);
  const { session, now } = usePomodoroClock();

  if (!session) return null;
  const state = deriveState(session, now);
  if (state.phase === 'DONE') return null;

  const paused = session.pausedAt != null;
  const rest = state.phase === 'BREAK';
  const label = paused ? '일시정지' : rest ? '휴식' : '집중';
  const min = Math.floor(state.remainingSec / 60);
  const sec = state.remainingSec % 60;
  const total = phaseTotalSec(session.settings, state);
  const elapsedPct = (Math.max(0, total - state.remainingSec) * 100) / total;
  const title = session.taskTitle;

  const ink = rest ? pomo.restText : colors.fg;
  const statusInk = rest ? pomo.restText : paused ? colors.sub : colors.accentText;
  // chip 위에서는 accentText·sub·pomo 색이 4.5:1을 못 지키는 테마가 있어 누르는 동안 글자·아이콘을 fg로 바꾼다
  const pressedSurface = (pressed: boolean) => (pressed ? { backgroundColor: colors.chip } : null);
  // 단계 전환은 화면·알림이 알린다 — 줄은 누른 조작의 결과만 알린다. 실패는 오류 토스트가 읽으므로 따로 알리지 않는다
  const togglePause = async () => {
    try {
      if (paused) await resumeSession();
      else await pauseSession();
    } catch {
      toast.error('타이머를 바꾸지 못했어요');
      return;
    }
    announce(paused ? '다시 시작했어요' : '일시정지했어요');
  };

  return (
    <View testID="pomodoro-strip" style={[styles.strip, { backgroundColor: rest ? pomo.rest : colors.card }]}>
      <View testID="pomodoro-strip-bar" style={[styles.bar, { backgroundColor: colors.line }]}>
        <View
          testID="pomodoro-strip-fill"
          style={[styles.bar, { width: `${elapsedPct}%`, backgroundColor: rest ? pomo.restLine : pomo.focus }]}
        />
      </View>
      <View
        testID="pomodoro-strip-row"
        style={[styles.row, { paddingLeft: frame.paddingLeft + EDGE, paddingRight: frame.paddingRight + EDGE - (BUTTON_W - ICON) / 2 }]}
      >
        <Pressable
          onPress={() => router.push('/pomodoro' as Href)}
          accessibilityRole="button"
          accessibilityLabel={`${title ? `${title}, ` : ''}${label}, ${minutesLeft(state.remainingSec)} 남음`}
          accessibilityHint="뽀모도로 화면 열기"
          style={({ pressed }) => [styles.body, pressedSurface(pressed)]}
        >
          {({ pressed }) => (
            <>
              <PixelGlyph name="clock" size={ICON} color={pressed ? colors.fg : rest ? pomo.restText : colors.sub} />
              <View style={styles.text}>
                {title ? (
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    style={[styles.title, { fontFamily: fonts.displayBold, color: pressed ? colors.fg : ink }]}
                  >
                    {title}
                  </Text>
                ) : null}
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  style={[styles.status, { fontFamily: fonts.chrome, color: pressed ? colors.fg : statusInk }]}
                >
                  {`${label} · ${pad2(min)}:${pad2(sec)} 남음`}
                </Text>
              </View>
            </>
          )}
        </Pressable>
        <Pressable
          onPress={() => { void togglePause(); }}
          accessibilityRole="button"
          accessibilityLabel={paused ? '다시 시작' : '일시정지'}
          style={({ pressed }) => [styles.button, pressedSurface(pressed)]}
        >
          {({ pressed }) => (
            <PixelGlyph
              name={paused ? 'play' : 'pause'}
              size={ICON}
              color={pressed ? colors.fg : rest ? pomo.restText : pomo.focus}
            />
          )}
        </Pressable>
        <Pressable
          onPress={confirmReset}
          accessibilityRole="button"
          accessibilityLabel="그만하기"
          style={({ pressed }) => [styles.button, pressedSurface(pressed)]}
        >
          {({ pressed }) => <PixelGlyph name="stop" size={ICON} color={pressed ? colors.fg : ink} />}
        </Pressable>
      </View>
      {/* 시안 box-shadow 0 -2px — 상자 밖 위에 그려 줄 높이(SHELL.strip)에 넣지 않는다 */}
      <View testID="pomodoro-strip-line" pointerEvents="none" style={[styles.line, { backgroundColor: colors.pxLine }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { height: SHELL.strip },
  line: { position: 'absolute', top: -2, left: 0, right: 0, height: 2 },
  bar: { height: BAR },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 6 },
  body: { flex: 1, height: ROW, flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flex: 1 },
  title: { fontSize: 12.5, lineHeight: TITLE_LINE },
  status: { fontSize: 12, lineHeight: STATUS_LINE },
  // 높이는 줄 전체 48
  button: { width: BUTTON_W, height: ROW, alignItems: 'center', justifyContent: 'center' },
});
