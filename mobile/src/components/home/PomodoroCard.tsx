import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { deriveState } from '../../pomodoro/engine';
import { getSession, subscribe } from '../../pomodoro/store';
import { useTheme } from '../../theme/useTheme';
import { PixelIcon } from '../common/PixelIcon';
import { RetroButton } from '../retro/RetroButton';
import { RetroCard } from '../retro/RetroCard';

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** 홈 뽀모도로 진입 카드 — 대기: 시작 버튼 / 실행 중: 남은 시간 미니 표시 (umbrella §3) */
export function PomodoroCard() {
  const { colors, fonts } = useTheme();
  // 렌더 중 Date.now() 직접 읽기는 React Compiler가 캐시해 시간이 멈춰 보인다 — now를 상태로 관리
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => subscribe(() => setNow(Date.now())), []);

  const session = getSession();
  const derived = session ? deriveState(session, now) : null;
  const running = !!session && session.pausedAt == null && derived?.phase !== 'DONE';

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const goTimer = () => router.push('/pomodoro' as Href);

  if (!session || !derived) {
    return (
      <RetroCard appearance="refined" style={styles.card}>
        <View style={styles.idleText}>
          <Text style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            <PixelIcon name="tomato" size={14} /> 뽀모도로
          </Text>
          <Text style={[styles.sub, { color: colors.sub, fontFamily: fonts.body }]}>몰입의 시간을 시작해봐요</Text>
        </View>
        <RetroButton appearance="refined" label="집중 시작하기" size="sm" style={styles.action} onPress={goTimer} />
      </RetroCard>
    );
  }

  // 실행 중 상태는 버튼 라벨로만 드러낸다 — 한 테마 한 색이라 focus 변형도 primary와 같은 색이다
  const paused = session.pausedAt != null;
  const buttonLabel =
    derived.phase === 'DONE' ? '완료 · 정리하기'
    : paused ? '⏸ 일시정지 · 확인하기'
    : derived.phase === 'FOCUS' ? '집중 중 · 확인하기'
    : derived.long ? '긴 휴식 중 · 확인하기' : '휴식 중 · 확인하기';
  const buttonIcon =
    derived.phase === 'DONE' ? 'party' as const
    : paused ? undefined
    : derived.phase === 'FOCUS' ? 'tomato' as const : 'coffee' as const;
  const statusLine =
    derived.phase === 'DONE'
      ? '모든 세트 완료!'
      : `${fmt(derived.remainingSec)} 남음${session.taskTitle ? ` · ${session.taskTitle}` : ''}`;

  return (
    <RetroCard appearance="refined" style={styles.card}>
      <Pressable
        onPress={goTimer}
        accessibilityRole="button"
        accessibilityLabel="뽀모도로 타이머 열기"
        style={({ pressed }) => [
          styles.openArea,
          { backgroundColor: pressed ? colors.chip : colors.card, opacity: 1 },
        ]}
      >
        <Text style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          <PixelIcon name="tomato" size={14} /> 뽀모도로
        </Text>
        <Text numberOfLines={2} style={[styles.sub, { color: paused ? colors.subOnChip : colors.fg, fontFamily: fonts.chrome }]}>
          {statusLine}
        </Text>
      </Pressable>
      <RetroButton
        appearance="refined"
        label={buttonLabel}
        icon={buttonIcon ? <PixelIcon name={buttonIcon} size={13} /> : undefined}
        size="sm"
        style={styles.action}
        variant={derived.phase === 'DONE' ? 'primary' : 'focus'}
        onPress={goTimer}
      />
    </RetroCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  idleText: { gap: 3 },
  openArea: { minHeight: 48, borderRadius: 8, justifyContent: 'center', gap: 3 },
  action: { alignSelf: 'flex-end' },
  title: { fontSize: 15 },
  sub: { fontSize: 12 },
});
