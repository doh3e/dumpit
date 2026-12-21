import { StyleSheet, Text, View } from 'react-native';
import { BAR, type FailedStage, type FlowPhase, type LogLine } from '../../brainDump/flow';
import type { FlowError } from '../../brainDump/useDumpFlow';
import type { SpriteEntry } from '../../shop/spriteRegistry';
import { AI_COSTS } from '../../tasks/constants';
import { useTheme } from '../../theme/useTheme';
import PixelButton from '../common/PixelButton';
import PixelFrame from '../common/PixelFrame';
import SegmentBar from '../common/SegmentBar';
import FloatingPlanet from './FloatingPlanet';

const CELL = 12;
const CELL_GAP = 2;

/**
 * 시안 dump_v1 B2·B6·B7(.phone .proc) 치수. 360×780 첫 화면 계산(테스트)과 스타일이 같은 값을 쓴다.
 * retryPull: 시안 .retry{margin-top:-36px}가 다시 시도를 로그 최소 높이 안으로 올리는 양
 */
export const PROCESS = {
  top: 24,
  gap: 16,
  labelLine: 22,
  cell: CELL,
  cellGap: CELL_GAP,
  barWidth: BAR.total * CELL + (BAR.total - 1) * CELL_GAP,
  logMinHeight: 120,
  retryPull: 36,
} as const;

const RUNNING = new Set<FlowPhase>(['classifying', 'extracting']);

// 환불·만료 화면은 라벨·로그 없이 이 한 줄을 쓴다(설계 §4.4, 시안 B7). 웹 DumpProcess.jsx와 같은 문구
export const STOPPED_MESSAGE = {
  refunded: '정리하지 못했어요. 점수는 돌려드렸어요.',
  expired: '정리할 수 있는 시간이 지났어요.',
} as const;
export const NO_USAGE_NOTICE = '사용 가능 횟수를 모두 사용했어요.';

export type RetryCopy = { label: string; note: string | null };

// 서버가 까닭을 답한 분류 실패만 그 문구를 옮긴다. 시간 초과·연결 끊김·환불 없는 분류 실패는 로그의 "멈췄어요" 한 줄로 둔다.
const SERVER_REASON_KINDS = new Set(['requestIdReused']);

/** 다시 시도 버튼과 안내(웹 DumpProcess.jsx retryCopy와 같다) */
export function retryCopy({ failedStage, error }: { failedStage: FailedStage | null; error: FlowError | null }): RetryCopy {
  if (failedStage === 'extract') {
    return {
      label: error?.attemptsLeft === 1 ? '다시 시도 (1번 남음)' : '다시 시도',
      note: '다시 시도해도 점수는 그대로예요.',
    };
  }
  let note: string | null = null;
  if (error?.refunded === true) note = '점수는 돌려드렸어요.';
  else if (error && SERVER_REASON_KINDS.has(error.kind)) note = error.message;
  return { label: '다시 시도', note };
}

/** 단계 라벨 낭독에 덧붙일 문장(useDumpFlow announceDetail). 이 블록이 라벨 아래 보이는 안내와 같은 글이다. */
export function spokenDetail(state: { phase: FlowPhase; failedStage: FailedStage | null; error: FlowError | null }): string | null {
  if (state.phase === 'refunded' || state.phase === 'expired') return STOPPED_MESSAGE[state.phase];
  return state.phase === 'error' ? retryCopy(state).note : null;
}

type Props = {
  phase: FlowPhase;
  filled: number;
  warn: [number, number] | null;
  lines: LogLine[];
  label: string;
  sprite: SpriteEntry;
  reduceMotion: boolean;
  /** error 단계에서만 넘긴다(retryCopy) */
  retry: RetryCopy | null;
  onRetry: () => void;
  onRestart: () => void;
  /** 환불·만료 화면 아래 "적은 글" — 덤프에 저장된 원문 */
  keptText?: string;
  canAfford?: boolean;
};

/**
 * 처리·오류·환불·만료 블록(시안 B2·B6·B7). 값은 useDumpFlow의 state에서 온다.
 * 낭독은 useDumpFlow가 라벨에 spokenDetail을 붙여 한 번에 한다. 이 블록에는 낭독 영역을 두지 않는다 —
 * 막 그려진 낭독 영역은 TalkBack이 읽지 않을 수 있고, 읽으면 같은 말을 두 번 한다.
 */
export default function DumpProcess({
  phase, filled, warn, lines, label, sprite, reduceMotion, retry, onRetry, onRestart, keptText = '', canAfford = true,
}: Props) {
  const { colors, fonts } = useTheme();
  const running = RUNNING.has(phase);
  const planet = <FloatingPlanet state={running ? 'run' : 'rest'} sprite={sprite} reduceMotion={reduceMotion} />;
  const bar = (
    <View style={styles.barBox}>
      <SegmentBar filled={filled} warn={warn} label={label} cell={PROCESS.cell} gap={PROCESS.cellGap} blinkHead={running && !reduceMotion} />
    </View>
  );

  if (phase === 'refunded' || phase === 'expired') {
    return (
      <View>
        <View testID="dump-process" style={styles.block}>
          {planet}
          {bar}
          <Text style={[styles.stopped, { color: colors.fg, fontFamily: fonts.displayBold }]}>{STOPPED_MESSAGE[phase]}</Text>
          <PixelButton label={`처음부터 다시 (${AI_COSTS.BRAIN_DUMP}점)`} onPress={onRestart} disabled={!canAfford} block size="lg" />
          {!canAfford ? (
            <Text style={[styles.note, { color: colors.warnText, fontFamily: fonts.bodyBold }]}>{NO_USAGE_NOTICE}</Text>
          ) : null}
        </View>
        <Text style={[styles.keepLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>적은 글</Text>
        <PixelFrame color={colors.line} style={[styles.keep, { backgroundColor: colors.card }]}>
          <Text selectable style={[styles.keepText, { color: colors.fg, fontFamily: fonts.body }]}>{keptText}</Text>
        </PixelFrame>
      </View>
    );
  }

  const showRetry = phase === 'error' && retry != null;
  return (
    <View testID="dump-process" style={styles.block}>
      {planet}
      <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.displayBold }]}>{label}</Text>
      {bar}
      {/* 시안은 다시 시도를 -36 올려 로그 최소 높이와 겹친다. 글자를 키우면 끝 줄을 덮으므로 같은 자리를 최소 높이로 만든다 */}
      <View
        testID="dump-log"
        style={[styles.log, { minHeight: showRetry ? PROCESS.logMinHeight - PROCESS.retryPull : PROCESS.logMinHeight }]}
      >
        {lines.map((line, i) => {
          const tone = line.tone === 'err' ? colors.warnText : line.tone === 'run' ? colors.sub : colors.fg;
          return (
            <Text
              key={i}
              testID="dump-log-line"
              accessibilityLabel={line.text}
              style={[styles.logLine, { color: tone, fontFamily: fonts.chrome }]}
            >
              <Text style={{ color: line.tone === 'err' ? colors.warnText : colors.accentText }}>{'> '}</Text>
              {line.text}
            </Text>
          );
        })}
      </View>
      {showRetry ? (
        <View style={styles.retry}>
          <PixelButton label={retry.label} onPress={onRetry} block size="lg" />
          {retry.note ? (
            <Text style={[styles.note, { color: colors.sub, fontFamily: fonts.body }]}>{retry.note}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { alignItems: 'center', marginTop: PROCESS.top, gap: PROCESS.gap },
  label: { fontSize: 15, lineHeight: PROCESS.labelLine },
  barBox: { width: PROCESS.barWidth, maxWidth: '100%' },
  log: { width: PROCESS.barWidth, maxWidth: '100%', paddingTop: 4, gap: 4 },
  logLine: { fontSize: 13, lineHeight: 20.8 },
  retry: { alignSelf: 'stretch', alignItems: 'center', gap: 8 },
  note: { fontSize: 12.5, lineHeight: 19, textAlign: 'center' },
  stopped: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  keepLabel: { fontSize: 15, lineHeight: 22, marginTop: 24, marginBottom: 8 },
  keep: { margin: 2, paddingVertical: 8, paddingHorizontal: 16 },
  keepText: { fontSize: 14, lineHeight: 24.5 },
});
