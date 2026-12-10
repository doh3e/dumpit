import { useEffect, useRef, useState } from 'react'
import Dialog from '../components/Dialog'
import DumpDone from '../components/dump/DumpDone'
import DumpInput, { DUMP_COST } from '../components/dump/DumpInput'
import DumpItemList from '../components/dump/DumpItemList'
import DumpMakeBar from '../components/dump/DumpMakeBar'
import DumpOriginal from '../components/dump/DumpOriginal'
import DumpProcess from '../components/dump/DumpProcess'
import useAiUsage from '../hooks/useAiUsage'
import { useAuth } from '../hooks/useAuth'
import useDumpFlow from '../hooks/useDumpFlow'
import { readDraft, writeDraft } from '../services/brainDumpDraft'
import { readPendingDump, textHash } from '../services/brainDumpPending'
import { PLANET_SPRITES, spriteFor } from '../shop/registry'
import { announce } from '../utils/announce'
import { doneMessage } from '../utils/dumpFlow'
import { counts, firstSource, rescueItem } from '../utils/dumpItems'

// v1 원문 초안 저장소 한도(brainDumpDraft MAX_RAW_TEXT_LENGTH). 넘는 글은 저장소가 거절한다.
const DRAFT_MAX_LENGTH = 3000

const PROCESS_PHASES = new Set(['classifying', 'extracting', 'error', 'refunded', 'expired'])
const RESULT_PHASES = new Set(['result', 'confirming'])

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

// 근거 강조색은 다크에서 카테고리 연한 색으로 바뀐다(설계 §6) — 테마를 바꾸면 바로 다시 칠한다.
function useDarkTheme() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setDark(root.dataset.theme === 'dark'))
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return dark
}

// 구제 항목은 그 문장 순서 자리에 넣는다. 앞선 항목 순서는 건드리지 않는다.
function insertBySource(items, item) {
  const at = items.findIndex((other) => firstSource(other) > firstSource(item))
  return at < 0 ? [...items, item] : [...items.slice(0, at), item, ...items.slice(at)]
}

/** 결과(시안 A3·A4): 왼쪽 원문 판, 오른쪽 항목 목록, 아래 만들기 줄. */
function DumpResult({ state, setItems, confirm }) {
  const dark = useDarkTheme()
  const [expandedKey, setExpandedKey] = useState(null)
  const [pointer, setPointer] = useState({ mouse: null, focus: null })
  const [focusKey, setFocusKey] = useState(null)
  const [seenError, setSeenError] = useState(state.error)
  const [dismissedError, setDismissedError] = useState(null)
  const { items, view } = state
  const tally = counts(items)
  const allSelected = items.length > 0 && items.every((item) => item.selected)
  const itemError = state.error?.kind === 'itemInvalid' && state.error !== dismissedError ? state.error : null
  const barError = state.error && state.error.kind !== 'itemInvalid' ? state.error.message : null
  const activeKey = pointer.mouse ?? pointer.focus ?? expandedKey

  // 확정이 항목 검증에서 막히면 그 항목을 펼쳐 칸 아래 문구를 보인다.
  if (state.error !== seenError) {
    setSeenError(state.error)
    if (state.error?.kind === 'itemInvalid' && state.error.itemKey) setExpandedKey(state.error.itemKey)
  }

  const handleHover = (key, via) => setPointer((current) => (current[via] === key ? current : { ...current, [via]: key }))

  const handleChange = (key, update) => {
    if (itemError?.itemKey === key) setDismissedError(itemError)
    setItems((current) => current.map((item) => (item.key === key ? update(item) : item)))
  }

  const handleRescue = (segment) => {
    const item = rescueItem(segment, view.text, state.nextClientKey)
    if (!item) return
    setItems((current) => insertBySource(current, item))
    setExpandedKey(item.key)
    setFocusKey(item.key)
  }

  const selectAll = (selected) => setItems((current) => current.map((item) => ({ ...item, selected })))

  return (
    <>
      <div className="dump-result">
        <div className="dump-res">
          <DumpOriginal
            text={view.text}
            segments={view.segments ?? []}
            items={items}
            activeKey={activeKey}
            dark={dark}
            onRescue={handleRescue}
          />
          <section className="dump-lcol">
            <div className="dump-lhead">
              <p className="dump-lbl font-galmuri font-bold">
                {`항목 ${items.length}개`}<span className="dump-lsub"> — 만들 것만 골라요</span>
              </p>
              <button type="button" onClick={() => selectAll(!allSelected)} className="dump-tbtn px-hit font-galmuri">
                {allSelected ? '전체 해제' : '전체 선택'}
              </button>
            </div>
            {state.truncated && <p className="dump-note is-warn dump-trunc">할 일이 많아 20개까지만 정리했어요</p>}
            <DumpItemList
              items={items}
              expandedKey={expandedKey}
              onExpand={setExpandedKey}
              onHover={handleHover}
              onChange={handleChange}
              error={itemError}
              focusKey={focusKey}
              onFocused={() => setFocusKey(null)}
              dark={dark}
              now={new Date()}
            />
          </section>
        </div>
      </div>
      <DumpMakeBar counts={tally} busy={state.phase === 'confirming'} error={barError} onMake={confirm} />
    </>
  )
}

function AccountBrainDumpPage({ accountKey, sprite }) {
  const aiUsage = useAiUsage()
  const { state, start, retry, restartFresh, setItems, confirm, reset } = useDumpFlow({ accountKey })
  const [text, setText] = useState(() => readSavedText(accountKey))
  const [quietError, setQuietError] = useState(null)
  const [askReset, setAskReset] = useState(false)
  const headingRef = useRef(null)
  const closeRef = useRef(null)
  const lastPhaseRef = useRef(state.phase)
  const { phase } = state
  const sendText = phase === 'refunded' || phase === 'expired' ? state.view?.text ?? '' : text
  const canAfford = aiUsage.hasEnough(DUMP_COST) || isFreeResend(accountKey, sendText)
  // 서버가 거절한 까닭은 글을 고치기 전까지 보인다.
  const serverNotice = phase === 'input' && state.error && state.error !== quietError ? state.error.message : null

  // 누른 단추(정리하기·다시 시도·처음부터 다시·만들기)는 다음 화면에서 사라져 포커스가 body로 빠진다. 제목으로 받아 둔다.
  useEffect(() => {
    if (lastPhaseRef.current === phase) return
    lastPhaseRef.current = phase
    if (phase === 'done' && state.done) announce(doneMessage(state.done))
    const active = document.activeElement
    if (!active || active === document.body) headingRef.current?.focus()
  }, [phase, state.done])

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

  const startOver = () => {
    setAskReset(false)
    setText('')
    saveText(accountKey, '')
    reset()
  }

  return (
    <div>
      <div className="dump-head">
        <h1 ref={headingRef} tabIndex={-1} className="font-galmuri text-2xl font-bold">브레인덤프</h1>
        {RESULT_PHASES.has(phase) && (
          <button
            type="button"
            onClick={() => setAskReset(true)}
            disabled={phase === 'confirming'}
            className="dump-tbtn px-hit font-galmuri"
          >
            새로 쏟아내기
          </button>
        )}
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
      {PROCESS_PHASES.has(phase) && (
        <DumpProcess state={state} sprite={sprite} canAfford={canAfford} onRetry={retry} onRestart={handleRestart} />
      )}
      {phase === 'result' && state.restoredCleared > 0 && (
        <p role="status" className="dump-note dump-restored">지난 마감 {state.restoredCleared}개를 비웠어요.</p>
      )}
      {RESULT_PHASES.has(phase) && <DumpResult state={state} setItems={setItems} confirm={confirm} />}
      {phase === 'done' && state.done && <DumpDone done={state.done} onReset={startOver} />}
      {askReset && (
        <Dialog
          onClose={() => setAskReset(false)}
          title="새로 쏟아내기"
          variant="refined"
          className="w-full max-w-sm p-5"
          initialFocusRef={closeRef}
        >
          <h2 className="dump-dlg-title font-galmuri font-bold">새로 쏟아내기</h2>
          <p className="dump-note">정리한 항목은 저장되지 않아요.</p>
          <div className="dump-dlg-acts">
            <button type="button" onClick={startOver} className="dump-btn px-btn">새로 쏟아내기</button>
            <button ref={closeRef} type="button" onClick={() => setAskReset(false)} className="dump-btn dump-act-sec px-btn">
              닫기
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
