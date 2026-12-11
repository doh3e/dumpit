import { useEffect, useMemo, useRef, useState } from 'react'
import { dispatchAiUsed } from './useAiUsage'
import useReducedMotion from './useReducedMotion'
import { clearDraft } from '../services/brainDumpDraft'
import {
  clearPendingDump,
  matchesPending,
  readPendingDump,
  textHash,
  writePendingDump,
} from '../services/brainDumpPending'
import {
  applyResultDraft,
  clearResultDraft,
  readResultDraft,
  writeResultDraft,
} from '../services/brainDumpResultDraft'
import {
  classifyDumpError,
  confirmDump,
  createDump,
  extractDump,
  getDump,
  newRequestId,
  waitForExtract,
} from '../services/brainDumpV2'
import { announce } from '../utils/announce'
import { BAR_TICK_MS, barFilled, barWarn, isExpired, logLines, processLabel } from '../utils/dumpFlow'
import { clearPastDeadlines, counts, toClientItems, toConfirmItems } from '../utils/dumpItems'

// 앱 mobile/src/brainDump/useDumpFlow.ts와 같은 흐름이다. 한쪽을 바꾸면 다른 쪽도 바꾼다.

const IDLE = {
  phase: 'input',
  view: null,
  items: [],
  truncated: false,
  error: null,
  failedStage: null,
  requestId: null,
  done: null,
  restoredCleared: 0,
  restoreNotice: null,
  nextClientKey: 1,
  elapsed: 0,
}

// 서버 오류 문구와 같다. GET·대기로 알게 된 실패에는 오류 응답이 없어 여기서 채운다.
const EXTRACT_FAILED_MESSAGE = '항목을 뽑다가 멈췄어요.'
const EXHAUSTED_MESSAGE = '정리하지 못했어요. 점수는 돌려드렸어요.'
const RESTORE_NOT_FOUND_MESSAGE = '정리 결과를 찾을 수 없어요. 새로 적어 주세요.'
const RESTORE_FAILED_MESSAGE = '정리 결과를 불러오지 못했어요. 잠시 후 다시 열어 주세요.'

const currentTime = () => new Date()

function readStoredDraft(accountKey, nowMs) {
  return accountKey ? readResultDraft(accountKey, nowMs) : null
}

// "항목으로"가 c1을 다시 쓰면 앞서 구제한 항목의 편집을 덮는다. 저장된 값과 복원된 c 키 중 큰 쪽의 다음 번호다.
function nextClientKeyOf(items, stored = 1) {
  return items.reduce((next, { key }) => {
    const match = /^c(\d+)$/.exec(key)
    return match ? Math.max(next, Number(match[1]) + 1) : next
  }, Math.max(1, stored))
}

// 편집을 이만큼 모아 결과 임시 저장 v2에 쓴다(설계 §6).
export const DRAFT_WRITE_DELAY_MS = 400

// 서버 항목(i…)은 edits에, 구제한 항목(c…)은 added에 둔다 — applyResultDraft가 같은 나눔으로 되읽는다.
function draftOf({ view, items, nextClientKey }) {
  const serverKeys = new Set((view.items ?? []).map((item) => item.key))
  const edits = {}
  const added = []
  for (const item of items) {
    if (serverKeys.has(item.key)) edits[item.key] = item
    else added.push(item)
  }
  return { dumpId: view.dumpId, edits, added, nextClientKey }
}

// 환불은 화면을 떠났어도 이미 일어났다. 사용량 새로 읽기는 응답이 아직 쓸모 있는지 보기 전에 한다.
function noteRefund(refunded) {
  if (refunded === true) dispatchAiUsed()
}

/**
 * 상태 기계는 렌더와 떨어진 한 객체가 갖는다. 두 번 누르기 막기·늦은 응답 버리기가 렌더 시점의 값이 아니라
 * 지금 값을 봐야 하기 때문이다. 세대 번호가 바뀐 뒤 도착한 응답은 상태를 바꾸지 않는다.
 */
function createFlowEngine({ initial, setCore, accountRef, nowRef }) {
  let core = initial
  let generation = 0
  let controller = new AbortController()
  // 1단계가 성공하기 전까지 같은 글은 같은 requestId로 보낸다 — 시간 초과 뒤 다시 보내도 서버가 같은 덤프를 돌려준다.
  let pending = null
  // 서버는 덤프를 만든 때를 "지금"으로 보고 뽑는다. 복원해 이어 뽑는 덤프는 오래됐을 수 있어 지난 마감이 온다.
  let resumed = false
  let draftTimer = null

  const clock = () => nowRef.current()

  function commit(gen, patch) {
    if (gen !== generation) return
    core = { ...core, ...(typeof patch === 'function' ? patch(core) : patch) }
    setCore(core)
  }

  function cancelDraftWrite() {
    clearTimeout(draftTimer)
    draftTimer = null
  }

  // 결과 단계에서, 저장된 초안이 이 덤프의 것일 때만 덮어쓴다(비교 후 쓰기). 로그아웃·탈퇴·버리기·확정이
  // 지운 초안을 늦게 도는 쓰기가 되살리면 다음 로그인·방문에 지난 결과가 열린다.
  function writeDraftNow() {
    cancelDraftWrite()
    const accountKey = accountRef.current
    if (!accountKey || core.phase !== 'result' || !core.view) return
    const nowMs = clock().getTime()
    if (readResultDraft(accountKey, nowMs)?.dumpId !== core.view.dumpId) return
    writeResultDraft(accountKey, draftOf(core), nowMs)
  }

  function scheduleDraftWrite() {
    cancelDraftWrite()
    draftTimer = setTimeout(writeDraftNow, DRAFT_WRITE_DELAY_MS)
  }

  /** 모아 둔 편집이 있으면 지금 쓴다(화면을 떠나거나 페이지가 숨을 때). */
  function flushDraftWrite() {
    if (draftTimer !== null) writeDraftNow()
  }

  function begin() {
    generation += 1
    controller.abort()
    controller = new AbortController()
    cancelDraftWrite()
    return { gen: generation, signal: controller.signal }
  }

  const live = (gen, signal) => gen === generation && !signal.aborted

  function discardDraft(accountKey) {
    if (accountKey) clearResultDraft(accountKey)
  }

  // 메모리의 pending이 없으면(새로고침 뒤) 보내는 중 표식에서 같은 글의 id를 되찾는다.
  function requestIdFor(accountKey, text) {
    const marker = readPendingDump(accountKey, clock().getTime())
    return matchesPending(marker, text) ? marker.requestId : newRequestId()
  }

  // 같은 id를 다시 보낼 때는 처음 시각을 둔다 — 서버 중복 창은 처음 요청부터 센다.
  function markSending(accountKey, text, requestId) {
    const nowMs = clock().getTime()
    if (readPendingDump(accountKey, nowMs)?.requestId !== requestId) {
      writePendingDump(accountKey, { requestId, textHash: textHash(text) }, nowMs)
    }
  }

  /** @returns 이 덤프의 결과 초안이 저장소에 있는지(방금 썼거나 이미 있었다) */
  function keepStartedDraft(accountKey, dumpId) {
    const nowMs = clock().getTime()
    if (readResultDraft(accountKey, nowMs)?.dumpId === dumpId) return true
    return writeResultDraft(accountKey, { dumpId, edits: {}, added: [], nextClientKey: 1 }, nowMs) !== null
  }

  // 결과 초안이 남은 뒤에만 표식과 v1 원문 초안을 지운다. 초안을 못 썼는데 지우면 새로고침 뒤 이 덤프로 이어 갈
  // 길이 없고, 같은 글을 다시 보내면 새 id로 다시 차감된다 — 표식이 남아 있으면 같은 id로 이 덤프를 돌려받는다.
  function handOverToResultDraft(accountKey, dumpId) {
    if (!keepStartedDraft(accountKey, dumpId)) return
    clearPendingDump(accountKey)
    try {
      clearDraft(accountKey)
    } catch { /* 원문은 덤프에 저장됐다. 못 지운 v1 초안은 7일 뒤 정리된다. */ }
  }

  function finishExtract(gen, view, { items = [], truncated }) {
    const now = clock()
    const fresh = toClientItems(items, now)
    const cleaned = resumed ? clearPastDeadlines(fresh, now) : { items: fresh, cleared: 0 }
    commit(gen, {
      phase: 'result',
      view: { ...view, stage: 'EXTRACTED', items, truncated },
      items: cleaned.items,
      truncated: truncated === true,
      error: null,
      restoredCleared: cleaned.cleared,
    })
    keepClearedDeadlines(gen, cleaned.cleared)
  }

  // 확정한 덤프를 보낸 표식을 지운다. 결과 초안을 못 써 표식이 남았으면(handOverToResultDraft) 같은 글을 10분 안에
  // 다시 보낼 때 이미 확정한 덤프가 말없이 돌아온다. 그사이 새로 보낸 다른 요청의 표식은 지우지 않는다.
  function clearConfirmedMarker(accountKey, requestId) {
    if (!accountKey || !requestId) return
    if (readPendingDump(accountKey, clock().getTime())?.requestId === requestId) clearPendingDump(accountKey)
  }

  // 비운 지난 마감을 바로 남긴다. 남기지 않으면 편집 없이 다시 열 때마다 같은 알림이 뜬다.
  function keepClearedDeadlines(gen, cleared) {
    if (cleared > 0 && gen === generation) writeDraftNow()
  }

  function failExtract(gen, view, error) {
    if (error.kind === 'expired') commit(gen, { phase: 'expired', view, error })
    else if (error.refunded === true || error.kind === 'exhausted') commit(gen, { phase: 'refunded', view, error })
    else commit(gen, { phase: 'error', failedStage: 'extract', view, error })
  }

  async function waitForOther(gen, signal, accountKey, view) {
    let outcome
    try {
      outcome = await waitForExtract(view.dumpId, { signal })
    } catch (requestError) {
      const error = classifyDumpError(requestError)
      noteRefund(error.refunded)
      if (!live(gen, signal)) return
      failExtract(gen, view, error)
      return
    }
    noteRefund(outcome.refunded)
    if (outcome.aborted || !live(gen, signal)) return
    if (outcome.items) {
      finishExtract(gen, view, outcome)
    } else if (outcome.alreadyConfirmed) {
      discardDraft(accountKey)
      commit(gen, IDLE)
    } else if (outcome.failed) {
      failExtract(gen, view, outcome.refunded
        ? { kind: 'exhausted', message: EXHAUSTED_MESSAGE, refunded: true }
        : { kind: 'extractFailed', message: EXTRACT_FAILED_MESSAGE, attemptsLeft: outcome.attemptsLeft })
    } else {
      // 기다려도 끝나지 않았다. 다시 시도하면 서버가 멈춘 시도를 넘겨받거나 다시 409로 기다리게 한다.
      failExtract(gen, view, classifyDumpError({ code: 'ECONNABORTED' }))
    }
  }

  async function extract(gen, signal, accountKey, view) {
    commit(gen, { phase: 'extracting', view, elapsed: 0, error: null, failedStage: null })
    let result
    try {
      result = await extractDump(view.dumpId)
    } catch (requestError) {
      const error = classifyDumpError(requestError)
      noteRefund(error.refunded)
      if (!live(gen, signal)) return
      if (error.kind === 'inProgress') await waitForOther(gen, signal, accountKey, view)
      else failExtract(gen, view, error)
      return
    }
    if (!live(gen, signal)) return
    // 다른 탭·기기가 이미 확정한 덤프는 저장된 결과를 200으로 돌려준다. 다시 편집해 만들 수 없으니 기다리기의
    // 이미 확정 경로처럼 초안을 버리고 입력으로 간다.
    if (result.stage === 'CONFIRMED') {
      discardDraft(accountKey)
      commit(gen, IDLE)
      return
    }
    finishExtract(gen, view, result)
  }

  /** /v2·GET 뷰의 단계에서 이어 간다. draft는 복원할 때만 있다. */
  async function continueFrom(gen, signal, accountKey, view, draft) {
    const now = clock()
    if (view.stage === 'CONFIRMED') {
      discardDraft(accountKey)
      commit(gen, IDLE)
      return
    }
    if (view.refunded === true) {
      commit(gen, { phase: 'refunded', view })
      return
    }
    if (view.stage === 'EXTRACTED') {
      const serverItems = toClientItems(view.items ?? [], now)
      const restored = clearPastDeadlines(draft ? applyResultDraft(serverItems, draft) : serverItems, now)
      commit(gen, {
        phase: 'result',
        view,
        items: restored.items,
        truncated: view.truncated === true,
        restoredCleared: restored.cleared,
        nextClientKey: nextClientKeyOf(restored.items, draft?.nextClientKey),
      })
      keepClearedDeadlines(gen, restored.cleared)
      return
    }
    if (isExpired(view, now)) {
      commit(gen, { phase: 'expired', view })
      return
    }
    if (view.stage === 'EXTRACT_FAILED') {
      // 첫 실패를 복원하면 다시 시도 화면만 보인다. 스스로 다시 뽑지 않는다 — 마지막 시도는 사용자가 고른다.
      const attemptsLeft = Math.max(0, 2 - view.extractAttempts)
      commit(gen, {
        phase: 'error',
        failedStage: 'extract',
        view,
        error: { kind: 'extractFailed', message: EXTRACT_FAILED_MESSAGE, attemptsLeft },
      })
      return
    }
    await extract(gen, signal, accountKey, view)
  }

  async function classify(text, requestId) {
    const { gen, signal } = begin()
    resumed = false
    const accountKey = accountRef.current
    commit(gen, { ...IDLE, phase: 'classifying', requestId })
    markSending(accountKey, text, requestId)
    let created
    try {
      created = await createDump(text, requestId)
    } catch (requestError) {
      const error = classifyDumpError(requestError)
      // 1단계 실패 응답은 차감과 환불 결과를 함께 알린다. 화면을 떠났어도 사용량은 바뀌었다.
      // 한도 초과(429)는 이 화면이 본 사용량이 낡았다는 뜻이라 다시 읽는다.
      if (error.refunded !== undefined || error.kind === 'limit') dispatchAiUsed()
      if (!live(gen, signal)) return
      // 시간 초과·연결 끊김은 서버가 덤프를 만들었을 수 있어 표식을 남긴다. 서버가 답한 실패면 지운다.
      if (error.kind !== 'timeout' && error.kind !== 'network') clearPendingDump(accountKey)
      // 10분이 지난 id는 서버가 다시 받지 않는다(409 REQUEST_ID_REUSED). 다음 시도는 새 id로 보낸다.
      if (error.kind === 'requestIdReused') pending = { text, requestId: newRequestId() }
      // 한도·길이 초과는 같은 글로 다시 보내도 같은 답이다. 글을 고치거나 기다리도록 입력으로 돌린다.
      if (error.kind === 'limit' || error.kind === 'tooLong') commit(gen, { phase: 'input', error })
      else commit(gen, { phase: 'error', failedStage: 'classify', error })
      return
    }
    // 200 재사용도 앞서 시간 초과로 포기한 요청이 차감했을 수 있어 사용량을 다시 읽게 한다.
    dispatchAiUsed()
    // 화면을 떠난 뒤 온 성공은 버리되 표식은 남긴다 — 같은 글을 다시 보내면 이 덤프를 차감 없이 돌려받는다.
    if (!live(gen, signal)) return
    pending = null
    handOverToResultDraft(accountKey, created.view.dumpId)
    await continueFrom(gen, signal, accountKey, created.view, null)
  }

  async function restore() {
    const { gen, signal } = begin()
    pending = null
    resumed = true
    const accountKey = accountRef.current
    const draft = readStoredDraft(accountKey, clock().getTime())
    if (!draft) {
      commit(gen, IDLE)
      return
    }
    commit(gen, { ...IDLE, phase: 'restoring' })
    let view
    try {
      view = await getDump(draft.dumpId)
    } catch (requestError) {
      if (!live(gen, signal)) return
      // 없거나 남의 덤프면 초안을 버린다. 연결 오류 등은 초안을 남겨 다음에 다시 이어 본다.
      const notFound = classifyDumpError(requestError).kind === 'notFound'
      if (notFound) discardDraft(accountKey)
      commit(gen, { ...IDLE, restoreNotice: notFound ? RESTORE_NOT_FOUND_MESSAGE : RESTORE_FAILED_MESSAGE })
      return
    }
    // GET이 멈춘 두 번째 시도를 닫으며 환불했을 수 있다.
    noteRefund(view.refunded)
    if (!live(gen, signal)) return
    await continueFrom(gen, signal, accountKey, view, draft)
  }

  function start(text) {
    const trimmed = typeof text === 'string' ? text.trim() : ''
    const canStart = core.phase === 'input' || (core.phase === 'error' && core.failedStage === 'classify')
    if (!canStart || trimmed === '' || !accountRef.current) return undefined
    if (pending?.text !== trimmed) pending = { text: trimmed, requestId: requestIdFor(accountRef.current, trimmed) }
    return classify(trimmed, pending.requestId)
  }

  function retry() {
    if (core.phase !== 'error') return undefined
    if (core.failedStage === 'classify') return pending ? classify(pending.text, pending.requestId) : undefined
    const { gen, signal } = begin()
    return extract(gen, signal, accountRef.current, core.view)
  }

  /**
   * 환불·만료 뒤 [처음부터 다시 (5점)]. 죽은 덤프의 id를 쓰면 10분 중복 막기가 그 덤프를 돌려준다.
   * 그 id의 표식은 /v2 응답을 받을 때 지워졌으므로, 남은 표식은 이 글을 다시 보내고 응답을 못 받은 요청뿐이다 —
   * 그 id를 이어 써야 새로고침 뒤 다시 눌러도 두 번 차감되지 않는다.
   */
  function restartFresh(text) {
    const trimmed = typeof text === 'string' ? text.trim() : ''
    if ((core.phase !== 'refunded' && core.phase !== 'expired') || trimmed === '' || !accountRef.current) {
      return undefined
    }
    pending = { text: trimmed, requestId: requestIdFor(accountRef.current, trimmed) }
    return classify(trimmed, pending.requestId)
  }

  /** 구제 항목(c…)을 더하면 nextClientKey도 그 뒤로 넘긴다. */
  function setItems(updater) {
    if (core.phase !== 'result') return
    commit(generation, (state) => {
      const items = typeof updater === 'function' ? updater(state.items) : updater
      return { items, nextClientKey: nextClientKeyOf(items, state.nextClientKey) }
    })
    scheduleDraftWrite()
  }

  async function confirm() {
    if (core.phase !== 'result' || !core.view) return
    const body = toConfirmItems(core.items, clock())
    if (body.length === 0) return
    // 확정이 실패해 결과로 돌아온 뒤 새로고침해도 방금 편집이 남게 모아 둔 편집을 먼저 쓴다.
    flushDraftWrite()
    const gen = generation
    const { signal } = controller
    const accountKey = accountRef.current
    const { dumpId } = core.view
    const { requestId } = core
    const chosen = counts(core.items)
    commit(gen, { phase: 'confirming', error: null })

    const finish = (done) => {
      discardDraft(accountKey)
      commit(gen, { phase: 'done', done })
    }
    let created
    try {
      created = await confirmDump(dumpId, body)
    } catch (requestError) {
      const error = classifyDumpError(requestError)
      if (error.kind === 'alreadyConfirmed') clearConfirmedMarker(accountKey, requestId)
      if (!live(gen, signal)) return
      // 앞선 확정(시간 초과로 포기한 요청·다른 탭)이 이미 만들었다. 지금 고른 수로 완료를 보인다.
      if (error.kind === 'alreadyConfirmed') finish({ tasks: chosen.tasks, ideas: chosen.ideas })
      else commit(gen, { phase: 'result', error })
      return
    }
    clearConfirmedMarker(accountKey, requestId)
    if (!live(gen, signal)) return
    finish({ tasks: created.tasks?.length ?? 0, ideas: created.ideas?.length ?? 0 })
  }

  function reset() {
    // 1단계 요청이나 확정 중에 버리면 차감·생성된 결과를 놓친다.
    if (core.phase === 'classifying' || core.phase === 'confirming') return
    const { gen } = begin()
    pending = null
    discardDraft(accountRef.current)
    commit(gen, IDLE)
  }

  /** 막대 타이머 한 번. 칸이 바뀔 때만 다시 그린다. */
  function tick(ms) {
    const { phase, elapsed } = core
    if (phase !== 'classifying' && phase !== 'extracting') return
    if (barFilled(phase, elapsed + ms, false) === barFilled(phase, elapsed, false)) return
    commit(generation, { elapsed: elapsed + ms })
  }

  function dispose() {
    flushDraftWrite()
    generation += 1
    controller.abort()
  }

  return { start, retry, restartFresh, setItems, confirm, reset, restore, tick, dispose, flushDraftWrite, clock }
}

/**
 * 브레인덤프 v2 진행 흐름(설계 §4·§5): /v2 → extract → 결과 → confirm-v2, 실패·환불·만료·복원.
 * @param {{ accountKey: string|null, now?: () => Date }} options now는 항목 모델·만료 판정·임시 저장이 함께 쓰는 시계다.
 */
export default function useDumpFlow({ accountKey, now = currentTime } = {}) {
  const reduced = useReducedMotion()
  const accountRef = useRef(accountKey)
  const nowRef = useRef(now)
  const [core, setCore] = useState(() => ({
    ...IDLE,
    phase: readStoredDraft(accountKey, now().getTime()) ? 'restoring' : 'input',
  }))
  const [engine] = useState(() => createFlowEngine({ initial: core, setCore, accountRef, nowRef }))

  useEffect(() => {
    nowRef.current = now
  }, [now])

  // 계정이 바뀌면 진행 중인 요청을 버리고 그 계정의 초안으로 다시 시작한다.
  useEffect(() => {
    accountRef.current = accountKey
    engine.restore()
    return () => engine.dispose()
  }, [engine, accountKey])

  // 탭을 닫거나 숨기면 400ms를 기다리지 않고 모아 둔 편집을 쓴다(언마운트 없이 페이지가 사라질 수 있다).
  useEffect(() => {
    const flush = () => engine.flushDraftWrite()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flushWhenHidden)
    }
  }, [engine])

  const running = core.phase === 'classifying' || core.phase === 'extracting'
  const tickMs = core.phase === 'classifying' ? BAR_TICK_MS.classify : BAR_TICK_MS.extract
  useEffect(() => {
    if (!running || reduced) return undefined
    const timer = setInterval(() => engine.tick(tickMs), tickMs)
    return () => clearInterval(timer)
  }, [engine, running, reduced, tickMs])

  const label = processLabel(core.phase)
  const announcedRef = useRef('')
  useEffect(() => {
    if (label !== '' && label !== announcedRef.current) announce(label)
    announcedRef.current = label
  }, [label])

  const state = useMemo(() => ({
    ...core,
    filled: barFilled(core.phase, core.elapsed, reduced, core.failedStage),
    warn: barWarn(core.phase, core.failedStage),
    log: logLines(core),
    label,
  }), [core, reduced, label])

  return useMemo(() => ({
    state,
    start: engine.start,
    retry: engine.retry,
    restartFresh: engine.restartFresh,
    setItems: engine.setItems,
    confirm: engine.confirm,
    reset: engine.reset,
    clock: engine.clock,
  }), [state, engine])
}
