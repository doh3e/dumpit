import { useEffect, useRef, useState } from 'react'
import DumpInput, { DUMP_COST } from '../components/dump/DumpInput'
import DumpProcess from '../components/dump/DumpProcess'
import useAiUsage from '../hooks/useAiUsage'
import { useAuth } from '../hooks/useAuth'
import useDumpFlow from '../hooks/useDumpFlow'
import { readDraft, writeDraft } from '../services/brainDumpDraft'
import { readPendingDump, textHash } from '../services/brainDumpPending'
import { PLANET_SPRITES, spriteFor } from '../shop/registry'

// v1 원문 초안 저장소 한도(brainDumpDraft MAX_RAW_TEXT_LENGTH). 넘는 글은 저장소가 거절한다.
const DRAFT_MAX_LENGTH = 3000

const PROCESS_PHASES = new Set(['classifying', 'extracting', 'error', 'refunded', 'expired'])
// TODO(Task 22): 결과·완료 화면으로 바꾼다. 그때까지는 다 찬 처리 블록(시안 D1 "끝남")을 둔다.
const RESULT_PHASES = new Set(['result', 'confirming', 'done'])

export default function BrainDumpPage() {
  const { user } = useAuth()
  const accountKey = user?.email ?? null
  return (
    <AccountBrainDumpPage
      key={accountKey ?? 'anonymous'}
      accountKey={accountKey}
      sprite={spriteFor(PLANET_SPRITES, user?.equipments?.PLANET)}
    />
  )
}

function readSavedText(accountKey) {
  if (!accountKey) return ''
  try {
    return readDraft(accountKey)?.rawText ?? ''
  } catch {
    return ''
  }
}

function saveText(accountKey, text) {
  if (!accountKey || text.length > DRAFT_MAX_LENGTH) return
  try {
    writeDraft(accountKey, text)
  } catch { /* 이 기기에 못 남겨도 쓰기는 이어진다 */ }
}

// 보내는 중 표식과 같은 글은 서버가 앞선 덤프를 차감 없이 돌려준다(U35) — 점수가 모자라도 막지 않는다.
function isFreeResend(accountKey, text) {
  const trimmed = text.trim()
  if (!accountKey || trimmed === '') return false
  return readPendingDump(accountKey)?.textHash === textHash(trimmed)
}

function AccountBrainDumpPage({ accountKey, sprite }) {
  const aiUsage = useAiUsage()
  const { state, start, retry, restartFresh } = useDumpFlow({ accountKey })
  const [text, setText] = useState(() => readSavedText(accountKey))
  const [quietError, setQuietError] = useState(null)
  const headingRef = useRef(null)
  const lastPhaseRef = useRef(state.phase)
  const { phase } = state
  const sendText = phase === 'refunded' || phase === 'expired' ? state.view?.text ?? '' : text
  const canAfford = aiUsage.hasEnough(DUMP_COST) || isFreeResend(accountKey, sendText)
  // 서버가 거절한 까닭은 글을 고치기 전까지 보인다.
  const serverNotice = phase === 'input' && state.error && state.error !== quietError ? state.error.message : null

  // 누른 단추(정리하기·다시 시도·처음부터 다시)는 다음 화면에서 사라져 포커스가 body로 빠진다. 제목으로 받아 둔다.
  useEffect(() => {
    if (lastPhaseRef.current === phase) return
    lastPhaseRef.current = phase
    const active = document.activeElement
    if (!active || active === document.body) headingRef.current?.focus()
  }, [phase])

  const handleTextChange = (next) => {
    setText(next)
    setQuietError(state.error)
    saveText(accountKey, next)
  }

  // 처음부터 다시가 한도에 막혀 입력으로 돌아와도 그 글이 입력 칸에 있게 한다.
  const handleRestart = (restartText) => {
    setText(restartText)
    restartFresh(restartText)
  }

  const handleSubmit = () => {
    // 새로고침 뒤 같은 글이면 보내는 중 표식의 requestId를 다시 쓴다(글 해시로 찾는다).
    // 원문 초안이 보낸 글과 다르면 새 id로 다시 차감되므로, 보내기 직전에 보낼 글을 남긴다.
    saveText(accountKey, text.length > DRAFT_MAX_LENGTH ? text.trim() : text)
    start(text)
  }

  return (
    <div>
      <div className="dump-head">
        <h1 ref={headingRef} tabIndex={-1} className="font-galmuri text-2xl font-bold">브레인덤프</h1>
      </div>
      {phase === 'restoring' && <p role="status" className="dump-loading font-dungeon">불러오는 중이에요.</p>}
      {phase === 'input' && (
        <DumpInput
          text={text}
          onTextChange={handleTextChange}
          onSubmit={handleSubmit}
          canAfford={canAfford}
          serverNotice={serverNotice}
        />
      )}
      {phase === 'result' && state.restoredCleared > 0 && (
        <p role="status" className="dump-note">지난 마감 {state.restoredCleared}개를 비웠어요.</p>
      )}
      {(PROCESS_PHASES.has(phase) || RESULT_PHASES.has(phase)) && (
        <DumpProcess state={state} sprite={sprite} canAfford={canAfford} onRetry={retry} onRestart={handleRestart} />
      )}
    </div>
  )
}
