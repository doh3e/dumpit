import { DUMP_COST, NO_USAGE_NOTICE } from './DumpInput'
import DumpKeptText from './DumpKeptText'
import FloatingPlanet from './FloatingPlanet'
import ProcessLog from '../common/ProcessLog'
import SegmentBar from '../common/SegmentBar'

const RUNNING = new Set(['classifying', 'extracting'])

// 환불·만료 화면은 라벨·로그 없이 이 한 줄을 쓴다(설계 §4.4, 시안 A7).
const STOPPED_MESSAGE = {
  refunded: '정리하지 못했어요. 점수는 돌려드렸어요.',
  expired: '정리할 수 있는 시간이 지났어요.',
}

// v2 요청은 인터셉터 토스트를 끄므로 이 안내가 유일한 알림이다. 서버가 까닭을 답한 분류 실패만 그 문구를 옮기고,
// 시간 초과·연결 끊김·환불 없는 분류 실패는 로그의 "멈췄어요" 한 줄로 둔다. 한도·길이 초과는 입력 화면이 알린다.
const SERVER_REASON_KINDS = new Set(['requestIdReused'])

function retryCopy({ failedStage, error }) {
  if (failedStage === 'extract') {
    return {
      label: error?.attemptsLeft === 1 ? '다시 시도 (1번 남음)' : '다시 시도',
      note: '다시 시도해도 점수는 그대로예요.',
    }
  }
  let note = null
  if (error?.refunded === true) note = '점수는 돌려드렸어요.'
  else if (SERVER_REASON_KINDS.has(error?.kind)) note = error.message
  return { label: '다시 시도', note }
}

/**
 * 처리·오류·환불·만료 화면(시안 A2·A6·A7). state는 useDumpFlow의 state다.
 * 단계 낭독은 useDumpFlow의 announce가 하므로 로그 목록에는 aria-live를 달지 않는다.
 * announce는 라벨("정리하다 멈췄어요")만 알리므로 환불·만료 문구와 다시 시도 안내는 alert로 따로 알린다.
 */
export default function DumpProcess({ state, sprite, canAfford, onRetry, onRestart }) {
  const { phase } = state
  const planet = <FloatingPlanet state={RUNNING.has(phase) ? 'run' : 'rest'} sprite={sprite} />

  if (phase === 'refunded' || phase === 'expired') {
    const text = state.view?.text ?? ''
    return (
      <div className="dump-proc">
        <div className="dump-refund">
          {planet}
          <SegmentBar filled={0} warn={state.warn} label={state.label} />
          <p role="alert" className="dump-rmsg font-galmuri font-bold">{STOPPED_MESSAGE[phase]}</p>
          <button type="button" onClick={() => onRestart(text)} disabled={!canAfford} className="px-btn px-btn-lg">
            처음부터 다시 ({DUMP_COST}점)
          </button>
          {!canAfford && <p className="dump-note is-warn">{NO_USAGE_NOTICE}</p>}
        </div>
        <DumpKeptText text={text} />
      </div>
    )
  }

  const retry = phase === 'error' ? retryCopy(state) : null
  return (
    <div className="dump-proc">
      <ProcessLog
        steps={state.log}
        filled={state.filled}
        label={state.label}
        live={false}
        top={planet}
        warn={state.warn}
        blinkHead={RUNNING.has(phase)}
      >
        {retry && (
          <div className="dump-retry">
            <button type="button" onClick={onRetry} className="px-btn px-btn-lg">{retry.label}</button>
            {retry.note && <p role="alert" className="dump-note">{retry.note}</p>}
          </div>
        )}
      </ProcessLog>
    </div>
  )
}
