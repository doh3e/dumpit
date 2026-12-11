import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { announce } from '../a11y/announce';
import {
  classifyDumpError,
  confirmDump,
  createDump,
  extractDump,
  getDump,
  newRequestId,
  waitForExtract,
  type ClassifiedDumpError,
  type WaitResult,
} from '../api/brainDump';
import type { DumpItem, DumpStage, DumpView } from '../api/types';
import { useReduceMotion } from '../hooks/useAccessibilityFlag';
import { invalidateAfterAi } from '../query/hooks';
import { keys } from '../query/keys';
import { clearDraft } from './draft';
import {
  BAR_TICK_MS,
  barFilled,
  barWarn,
  isExpired,
  logLines,
  processLabel,
  type FailedStage,
  type FlowPhase,
  type LogLine,
} from './flow';
import { clearPastDeadlines, counts, toClientItems, toConfirmItems, type ClientItem } from './items';
import { clearPendingDump, matchesPending, readPendingDump, textHash, writePendingDump } from './pending';
import {
  applyResultDraft,
  clearResultDraft,
  readResultDraft,
  updateResultDraft,
  type ResultDraft,
  type ResultDraftInput,
} from './resultDraft';

// 웹 frontend/src/hooks/useDumpFlow.js와 같은 흐름이다. 한쪽을 바꾸면 다른 쪽도 바꾼다. 다른 점은 저장소가
// 비동기라는 것뿐이다 — 두 번 누르기 막기는 첫 await 전에 단계를 바꿔서, 지운 초안 되살리지 않기는 한 차례 읽고
// 쓰기로 지킨다.

export type FlowError = ClassifiedDumpError;
export type FlowCore = {
  phase: FlowPhase;
  view: DumpView | null;
  items: ClientItem[];
  truncated: boolean;
  error: FlowError | null;
  failedStage: FailedStage | null;
  requestId: string | null;
  done: { tasks: number; ideas: number } | null;
  restoredCleared: number;
  /** 복원이 실패해 입력으로 돌아왔을 때의 안내 */
  restoreNotice: string | null;
  nextClientKey: number;
  elapsed: number;
};
export type FlowState = FlowCore & { filled: number; warn: [number, number] | null; log: LogLine[]; label: string };
export type DumpFlowOptions = {
  accountKey: string | null;
  now?: () => Date;
  /**
   * 단계 라벨 낭독에 덧붙일 한 문장(다시 시도 안내·환불·만료 문구). 라벨과 한 번에 알린다 —
   * 따로 알리면 TalkBack이 앞 낭독을 끊거나, 막 그려진 낭독 영역은 아예 읽지 않는다.
   */
  announceDetail?: (state: FlowCore) => string | null;
};
type ItemsUpdate = ClientItem[] | ((items: ClientItem[]) => ClientItem[]);
export type DumpFlow = {
  state: FlowState;
  start: (text: string) => Promise<void> | undefined;
  retry: () => Promise<void> | undefined;
  restartFresh: (text: string) => Promise<void> | undefined;
  setItems: (updater: ItemsUpdate) => void;
  confirm: () => Promise<void>;
  reset: () => void;
  clock: () => Date;
};

const IDLE: FlowCore = {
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
};

// 서버 오류 문구와 같다. GET·대기로 알게 된 실패에는 오류 응답이 없어 여기서 채운다.
const EXTRACT_FAILED_MESSAGE = '항목을 뽑다가 멈췄어요.';
const EXHAUSTED_MESSAGE = '정리하지 못했어요. 점수는 돌려드렸어요.';
const RESTORE_NOT_FOUND_MESSAGE = '정리 결과를 찾을 수 없어요. 새로 적어 주세요.';
const RESTORE_FAILED_MESSAGE = '정리 결과를 불러오지 못했어요. 잠시 후 다시 열어 주세요.';

const currentTime = () => new Date();

// "항목으로"가 c1을 다시 쓰면 앞서 구제한 항목의 편집을 덮는다. 저장된 값과 복원된 c 키 중 큰 쪽의 다음 번호다.
function nextClientKeyOf(items: ClientItem[], stored = 1): number {
  return items.reduce((next, { key }) => {
    const match = /^c(\d+)$/.exec(key);
    return match ? Math.max(next, Number(match[1]) + 1) : next;
  }, Math.max(1, stored));
}

// 편집을 이만큼 모아 결과 임시 저장 v2에 쓴다(설계 §6).
export const DRAFT_WRITE_DELAY_MS = 400;

// 서버 항목(i…)은 edits에, 구제한 항목(c…)은 added에 둔다 — applyResultDraft가 같은 나눔으로 되읽는다.
function draftOf(view: DumpView, items: ClientItem[], nextClientKey: number): ResultDraftInput {
  const serverKeys = new Set((view.items ?? []).map((item) => item.key));
  const edits: Record<string, ClientItem> = {};
  const added: ClientItem[] = [];
  for (const item of items) {
    if (serverKeys.has(item.key)) edits[item.key] = item;
    else added.push(item);
  }
  return { dumpId: view.dumpId, edits, added, nextClientKey };
}

/** 보내는 중 표식과 같은 글은 서버가 앞선 덤프를 차감 없이 돌려준다 — 점수가 모자라도 보내기를 막지 않는다. */
export async function isFreeResend(accountKey: string | null, text: string): Promise<boolean> {
  const trimmed = text.trim();
  if (!accountKey || trimmed === '') return false;
  return matchesPending(await readPendingDump(accountKey), trimmed);
}

// 확정이 만든 할 일·아이디어를 다음 화면이 다시 읽는다. 이미 확정한 정리(409)도 다른 요청이 만들었다.
function invalidateConfirmed(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: keys.planning });
  void queryClient.invalidateQueries({ queryKey: keys.ideas });
}

type EngineCallbacks = { now: () => Date; onAiUsed: () => void; onConfirmed: () => void };
type EngineDeps = EngineCallbacks & {
  initial: FlowCore;
  setCore: (core: FlowCore) => void;
  accountKey: string | null;
};
type Patch = Partial<FlowCore> | ((state: FlowCore) => Partial<FlowCore>);
type Extracted = { items?: DumpItem[]; truncated?: boolean; stage?: DumpStage };

/**
 * 상태 기계는 렌더와 떨어진 한 객체가 갖는다. 두 번 누르기 막기·늦은 응답 버리기가 렌더 시점의 값이 아니라
 * 지금 값을 봐야 하기 때문이다. 세대 번호가 바뀐 뒤 도착한 응답은 상태를 바꾸지 않는다.
 * 계정·시계·사용량 새로 읽기·확정 뒤 새로 읽기는 훅이 이펙트에서 setAccount·configure로 넘긴다.
 */
function createFlowEngine({ initial, setCore, accountKey: firstAccount, ...firstCallbacks }: EngineDeps) {
  let account = firstAccount;
  let callbacks: EngineCallbacks = firstCallbacks;
  let core = initial;
  let generation = 0;
  let controller = new AbortController();
  // 1단계가 성공하기 전까지 같은 글은 같은 requestId로 보낸다 — 시간 초과 뒤 다시 보내도 서버가 같은 덤프를 돌려준다.
  let pending: { text: string; requestId: string } | null = null;
  // 서버는 덤프를 만든 때를 "지금"으로 보고 뽑는다. 복원해 이어 뽑는 덤프는 오래됐을 수 있어 지난 마감이 온다.
  let resumed = false;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;

  const clock = () => callbacks.now();

  function setAccount(next: string | null) {
    account = next;
  }

  function configure(next: EngineCallbacks) {
    callbacks = next;
  }

  // 차감·환불·확정은 화면을 떠났어도 이미 일어났다. 새로 읽기는 응답이 아직 쓸모 있는지 보기 전에 한다.
  const aiUsed = () => callbacks.onAiUsed();
  const confirmed = () => callbacks.onConfirmed();
  const noteRefund = (refunded: boolean | undefined) => {
    if (refunded === true) aiUsed();
  };

  function commit(gen: number, patch: Patch) {
    if (gen !== generation) return;
    core = { ...core, ...(typeof patch === 'function' ? patch(core) : patch) };
    setCore(core);
  }

  function cancelDraftWrite() {
    if (draftTimer !== null) clearTimeout(draftTimer);
    draftTimer = null;
  }

  // 결과 단계에서, 저장된 초안이 이 덤프의 것일 때만 덮어쓴다(비교 후 쓰기). 로그아웃·탈퇴·버리기·확정이
  // 지운 초안을 늦게 도는 쓰기가 되살리면 다음 로그인·방문에 지난 결과가 열린다. 쓸 값은 부른 때의 것이다.
  function writeDraftNow(): Promise<unknown> | undefined {
    cancelDraftWrite();
    const accountKey = account;
    if (!accountKey || core.phase !== 'result' || !core.view) return undefined;
    const draft = draftOf(core.view, core.items, core.nextClientKey);
    return updateResultDraft(accountKey, (stored) => (stored?.dumpId === draft.dumpId ? draft : null), clock().getTime());
  }

  function scheduleDraftWrite() {
    cancelDraftWrite();
    draftTimer = setTimeout(() => {
      void writeDraftNow();
    }, DRAFT_WRITE_DELAY_MS);
  }

  /** 모아 둔 편집이 있으면 지금 쓴다(화면을 떠나거나 앱이 뒤로 갈 때). */
  function flushDraftWrite() {
    if (draftTimer !== null) void writeDraftNow();
  }

  function begin() {
    generation += 1;
    controller.abort();
    controller = new AbortController();
    cancelDraftWrite();
    return { gen: generation, signal: controller.signal };
  }

  const live = (gen: number, signal: AbortSignal) => gen === generation && !signal.aborted;

  // 지우기는 계정 키별로 줄을 서므로 기다리지 않아도 뒤에 오는 읽기·쓰기보다 먼저 끝난다.
  function discardDraft(accountKey: string | null) {
    if (accountKey) void clearResultDraft(accountKey);
  }

  // 메모리의 pending이 없으면(앱을 다시 연 뒤) 보내는 중 표식에서 같은 글의 id를 되찾는다.
  async function requestIdFor(accountKey: string, text: string): Promise<string> {
    const marker = await readPendingDump(accountKey, clock().getTime());
    return matchesPending(marker, text) ? marker.requestId : newRequestId();
  }

  // 같은 id를 다시 보낼 때는 처음 시각을 둔다 — 서버 중복 창은 처음 요청부터 센다.
  async function markSending(accountKey: string, text: string, requestId: string) {
    const nowMs = clock().getTime();
    if ((await readPendingDump(accountKey, nowMs))?.requestId !== requestId) {
      await writePendingDump(accountKey, { requestId, textHash: textHash(text) }, nowMs);
    }
  }

  /** @returns 이 덤프의 결과 초안이 저장소에 있는지(방금 썼거나 이미 있었다) */
  async function keepStartedDraft(accountKey: string, dumpId: string): Promise<boolean> {
    let held = false;
    const written = await updateResultDraft(
      accountKey,
      (stored) => {
        held = stored?.dumpId === dumpId;
        return held ? null : { dumpId, edits: {}, added: [], nextClientKey: 1 };
      },
      clock().getTime(),
    );
    return held || written !== null;
  }

  // 결과 초안이 남은 뒤에만 표식과 v1 원문 초안을 지운다. 초안을 못 썼는데 지우면 다시 열어도 이 덤프로 이어 갈
  // 길이 없고, 같은 글을 다시 보내면 새 id로 다시 차감된다 — 표식이 남아 있으면 같은 id로 이 덤프를 돌려받는다.
  async function handOverToResultDraft(accountKey: string, dumpId: string) {
    if (!(await keepStartedDraft(accountKey, dumpId))) return;
    await clearPendingDump(accountKey);
    try {
      await clearDraft(accountKey);
    } catch { /* 원문은 덤프에 저장됐다. 못 지운 v1 초안은 7일 뒤 정리된다. */ }
  }

  // 확정한 덤프를 보낸 표식을 지운다. 결과 초안을 못 써 표식이 남았으면(handOverToResultDraft) 같은 글을 10분 안에
  // 다시 보낼 때 이미 확정한 덤프가 말없이 돌아온다. 그사이 새로 보낸 다른 요청의 표식은 지우지 않는다.
  async function clearConfirmedMarker(accountKey: string | null, requestId: string | null) {
    if (!accountKey || !requestId) return;
    if ((await readPendingDump(accountKey, clock().getTime()))?.requestId === requestId) {
      await clearPendingDump(accountKey);
    }
  }

  // 비운 지난 마감을 바로 남긴다. 남기지 않으면 편집 없이 다시 열 때마다 같은 알림이 뜬다.
  function keepClearedDeadlines(gen: number, cleared: number) {
    if (cleared > 0 && gen === generation) void writeDraftNow();
  }

  function finishExtract(gen: number, view: DumpView, { items = [], truncated }: Extracted) {
    const now = clock();
    const fresh = toClientItems(items, now);
    const cleaned = resumed ? clearPastDeadlines(fresh, now) : { items: fresh, cleared: 0 };
    commit(gen, {
      phase: 'result',
      view: { ...view, stage: 'EXTRACTED', items, truncated },
      items: cleaned.items,
      truncated: truncated === true,
      error: null,
      restoredCleared: cleaned.cleared,
    });
    keepClearedDeadlines(gen, cleaned.cleared);
  }

  function failExtract(gen: number, view: DumpView, error: FlowError) {
    if (error.kind === 'expired') commit(gen, { phase: 'expired', view, error });
    else if (error.refunded === true || error.kind === 'exhausted') commit(gen, { phase: 'refunded', view, error });
    else commit(gen, { phase: 'error', failedStage: 'extract', view, error });
  }

  async function waitForOther(gen: number, signal: AbortSignal, accountKey: string | null, view: DumpView) {
    let outcome: WaitResult;
    try {
      outcome = await waitForExtract(view.dumpId, { signal });
    } catch (requestError) {
      const error = classifyDumpError(requestError);
      noteRefund(error.refunded);
      if (!live(gen, signal)) return;
      failExtract(gen, view, error);
      return;
    }
    noteRefund('refunded' in outcome ? outcome.refunded : undefined);
    if ('alreadyConfirmed' in outcome) confirmed();
    if ('aborted' in outcome || !live(gen, signal)) return;
    if ('items' in outcome && outcome.items) {
      finishExtract(gen, view, outcome);
    } else if ('alreadyConfirmed' in outcome) {
      discardDraft(accountKey);
      commit(gen, IDLE);
    } else if ('failed' in outcome) {
      failExtract(gen, view, outcome.refunded
        ? { kind: 'exhausted', message: EXHAUSTED_MESSAGE, refunded: true }
        : { kind: 'extractFailed', message: EXTRACT_FAILED_MESSAGE, attemptsLeft: outcome.attemptsLeft });
    } else {
      // 기다려도 끝나지 않았다. 다시 시도하면 서버가 멈춘 시도를 넘겨받거나 다시 409로 기다리게 한다.
      failExtract(gen, view, classifyDumpError({ code: 'ECONNABORTED' }));
    }
  }

  async function extract(gen: number, signal: AbortSignal, accountKey: string | null, view: DumpView) {
    commit(gen, { phase: 'extracting', view, elapsed: 0, error: null, failedStage: null });
    let result: Extracted;
    try {
      result = await extractDump(view.dumpId);
    } catch (requestError) {
      const error = classifyDumpError(requestError);
      noteRefund(error.refunded);
      if (!live(gen, signal)) return;
      if (error.kind === 'inProgress') await waitForOther(gen, signal, accountKey, view);
      else failExtract(gen, view, error);
      return;
    }
    if (result.stage === 'CONFIRMED') confirmed();
    if (!live(gen, signal)) return;
    // 다른 기기·요청이 이미 확정한 덤프는 저장된 결과를 200으로 돌려준다. 다시 편집해 만들 수 없으니 기다리기의
    // 이미 확정 경로처럼 초안을 버리고 입력으로 간다.
    if (result.stage === 'CONFIRMED') {
      discardDraft(accountKey);
      commit(gen, IDLE);
      return;
    }
    finishExtract(gen, view, result);
  }

  /** /v2·GET 뷰의 단계에서 이어 간다. draft는 복원할 때만 있다. */
  async function continueFrom(
    gen: number,
    signal: AbortSignal,
    accountKey: string | null,
    view: DumpView,
    draft: ResultDraft | null,
  ) {
    const now = clock();
    if (view.stage === 'CONFIRMED') {
      confirmed();
      discardDraft(accountKey);
      commit(gen, IDLE);
      return;
    }
    if (view.refunded === true) {
      commit(gen, { phase: 'refunded', view });
      return;
    }
    if (view.stage === 'EXTRACTED') {
      const serverItems = toClientItems(view.items ?? [], now);
      const restored = clearPastDeadlines(draft ? applyResultDraft(serverItems, draft) : serverItems, now);
      commit(gen, {
        phase: 'result',
        view,
        items: restored.items,
        truncated: view.truncated === true,
        restoredCleared: restored.cleared,
        nextClientKey: nextClientKeyOf(restored.items, draft?.nextClientKey),
      });
      keepClearedDeadlines(gen, restored.cleared);
      return;
    }
    if (isExpired(view, now)) {
      commit(gen, { phase: 'expired', view });
      return;
    }
    if (view.stage === 'EXTRACT_FAILED') {
      // 첫 실패를 복원하면 다시 시도 화면만 보인다. 스스로 다시 뽑지 않는다 — 마지막 시도는 사용자가 고른다.
      const attemptsLeft = Math.max(0, 2 - view.extractAttempts);
      commit(gen, {
        phase: 'error',
        failedStage: 'extract',
        view,
        error: { kind: 'extractFailed', message: EXTRACT_FAILED_MESSAGE, attemptsLeft },
      });
      return;
    }
    await extract(gen, signal, accountKey, view);
  }

  /** requestIdSource가 함수면 표식을 읽어 id를 정한다. 단계는 그 전에 바꿔 두 번 누르기를 막는다. */
  async function classify(text: string, requestIdSource: string | (() => Promise<string>)) {
    const { gen, signal } = begin();
    resumed = false;
    const accountKey = account!;
    commit(gen, { ...IDLE, phase: 'classifying' });
    const requestId = typeof requestIdSource === 'string' ? requestIdSource : await requestIdSource();
    if (!live(gen, signal)) return;
    pending = { text, requestId };
    commit(gen, { requestId });
    // 앱이 응답 전에 죽어도 다시 열어 같은 id로 보내려면 표식이 요청보다 먼저 남아 있어야 한다.
    await markSending(accountKey, text, requestId);
    if (!live(gen, signal)) return;
    let created: Awaited<ReturnType<typeof createDump>>;
    try {
      created = await createDump(text, requestId);
    } catch (requestError) {
      const error = classifyDumpError(requestError);
      // 1단계 실패 응답은 차감과 환불 결과를 함께 알린다. 화면을 떠났어도 사용량은 바뀌었다.
      // 한도 초과(429)는 이 화면이 본 사용량이 낡았다는 뜻이라 다시 읽는다.
      if (error.refunded !== undefined || error.kind === 'limit') aiUsed();
      if (!live(gen, signal)) return;
      // 시간 초과·연결 끊김은 서버가 덤프를 만들었을 수 있어 표식을 남긴다. 서버가 답한 실패면 지운다.
      if (error.kind !== 'timeout' && error.kind !== 'network') void clearPendingDump(accountKey);
      // 10분이 지난 id는 서버가 다시 받지 않는다(409 REQUEST_ID_REUSED). 다음 시도는 새 id로 보낸다.
      if (error.kind === 'requestIdReused') pending = { text, requestId: newRequestId() };
      // 한도·길이 초과는 같은 글로 다시 보내도 같은 답이다. 글을 고치거나 기다리도록 입력으로 돌린다.
      if (error.kind === 'limit' || error.kind === 'tooLong') commit(gen, { phase: 'input', error });
      else commit(gen, { phase: 'error', failedStage: 'classify', error });
      return;
    }
    // 200 재사용도 앞서 시간 초과로 포기한 요청이 차감했을 수 있어 사용량을 다시 읽게 한다.
    aiUsed();
    // 화면을 떠난 뒤 온 성공은 버리되 표식은 남긴다 — 같은 글을 다시 보내면 이 덤프를 차감 없이 돌려받는다.
    if (!live(gen, signal)) return;
    pending = null;
    // 결과 초안 쓰기를 살아 있는 지금 줄 세운다. 그 뒤 로그아웃이 지우는 초안은 이 쓰기 뒤에 서서 되살아나지 않고,
    // 화면만 떠났으면 초안이 남아 다시 열 때 이 덤프로 이어 간다.
    // 표식은 쓰기가 끝난 뒤에 지운다 — 사이에 앱이 죽으면 표식도 초안도 없어 같은 글이 새 id로 다시 차감된다.
    await handOverToResultDraft(accountKey, created.view.dumpId);
    if (!live(gen, signal)) return;
    await continueFrom(gen, signal, accountKey, created.view, null);
  }

  async function restore() {
    const { gen, signal } = begin();
    pending = null;
    resumed = true;
    const accountKey = account;
    if (!accountKey) {
      commit(gen, IDLE);
      return;
    }
    commit(gen, { ...IDLE, phase: 'restoring' });
    const draft = await readResultDraft(accountKey, clock().getTime());
    if (!live(gen, signal)) return;
    if (!draft) {
      commit(gen, IDLE);
      return;
    }
    let view: DumpView;
    try {
      view = await getDump(draft.dumpId);
    } catch (requestError) {
      if (!live(gen, signal)) return;
      // 없거나 남의 덤프면 초안을 버린다. 연결 오류 등은 초안을 남겨 다음에 다시 이어 본다.
      const notFound = classifyDumpError(requestError).kind === 'notFound';
      if (notFound) discardDraft(accountKey);
      commit(gen, { ...IDLE, restoreNotice: notFound ? RESTORE_NOT_FOUND_MESSAGE : RESTORE_FAILED_MESSAGE });
      return;
    }
    // GET이 멈춘 두 번째 시도를 닫으며 환불했을 수 있다.
    noteRefund(view.refunded);
    if (!live(gen, signal)) return;
    await continueFrom(gen, signal, accountKey, view, draft);
  }

  function start(text: string) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    const canStart = core.phase === 'input' || (core.phase === 'error' && core.failedStage === 'classify');
    const accountKey = account;
    if (!canStart || trimmed === '' || !accountKey) return undefined;
    if (pending?.text === trimmed) return classify(trimmed, pending.requestId);
    return classify(trimmed, () => requestIdFor(accountKey, trimmed));
  }

  function retry() {
    if (core.phase !== 'error') return undefined;
    if (core.failedStage === 'classify') return pending ? classify(pending.text, pending.requestId) : undefined;
    const { view } = core;
    if (!view) return undefined;
    const { gen, signal } = begin();
    return extract(gen, signal, account, view);
  }

  /**
   * 환불·만료 뒤 [처음부터 다시 (5점)]. 죽은 덤프의 id를 쓰면 10분 중복 막기가 그 덤프를 돌려준다.
   * 그 id의 표식은 /v2 응답을 받을 때 지워졌으므로, 남은 표식은 이 글을 다시 보내고 응답을 못 받은 요청뿐이다 —
   * 그 id를 이어 써야 앱을 다시 연 뒤 다시 눌러도 두 번 차감되지 않는다.
   */
  function restartFresh(text: string) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    const accountKey = account;
    if ((core.phase !== 'refunded' && core.phase !== 'expired') || trimmed === '' || !accountKey) {
      return undefined;
    }
    return classify(trimmed, () => requestIdFor(accountKey, trimmed));
  }

  /** 구제 항목(c…)을 더하면 nextClientKey도 그 뒤로 넘긴다. */
  function setItems(updater: ItemsUpdate) {
    if (core.phase !== 'result') return;
    commit(generation, (state) => {
      const items = typeof updater === 'function' ? updater(state.items) : updater;
      return { items, nextClientKey: nextClientKeyOf(items, state.nextClientKey) };
    });
    scheduleDraftWrite();
  }

  async function confirm() {
    if (core.phase !== 'result' || !core.view) return;
    const body = toConfirmItems(core.items, clock());
    if (body.length === 0) return;
    // 확정이 실패해 결과로 돌아온 뒤 앱을 다시 열어도 방금 편집이 남게 모아 둔 편집을 먼저 쓴다.
    flushDraftWrite();
    const gen = generation;
    const { signal } = controller;
    const accountKey = account;
    const { dumpId } = core.view;
    const { requestId } = core;
    const chosen = counts(core.items);
    commit(gen, { phase: 'confirming', error: null });

    const finish = (done: { tasks: number; ideas: number }) => {
      discardDraft(accountKey);
      commit(gen, { phase: 'done', done });
    };
    const settled = () => {
      confirmed();
      void clearConfirmedMarker(accountKey, requestId);
    };
    let created: { tasks: unknown[]; ideas: unknown[] };
    try {
      created = await confirmDump(dumpId, body);
    } catch (requestError) {
      const error = classifyDumpError(requestError);
      if (error.kind === 'alreadyConfirmed') settled();
      if (!live(gen, signal)) return;
      // 앞선 확정(시간 초과로 포기한 요청·다른 기기)이 이미 만들었다. 지금 고른 수로 완료를 보인다.
      if (error.kind === 'alreadyConfirmed') finish({ tasks: chosen.tasks, ideas: chosen.ideas });
      else commit(gen, { phase: 'result', error });
      return;
    }
    settled();
    if (!live(gen, signal)) return;
    finish({ tasks: created.tasks?.length ?? 0, ideas: created.ideas?.length ?? 0 });
  }

  function reset() {
    // 1단계 요청이나 확정 중에 버리면 차감·생성된 결과를 놓친다.
    if (core.phase === 'classifying' || core.phase === 'confirming') return;
    const { gen } = begin();
    pending = null;
    discardDraft(account);
    commit(gen, IDLE);
  }

  /** 막대 타이머 한 번. 칸이 바뀔 때만 다시 그린다. */
  function tick(ms: number) {
    const { phase, elapsed } = core;
    if (phase !== 'classifying' && phase !== 'extracting') return;
    if (barFilled(phase, elapsed + ms, false) === barFilled(phase, elapsed, false)) return;
    commit(generation, { elapsed: elapsed + ms });
  }

  function dispose() {
    flushDraftWrite();
    generation += 1;
    controller.abort();
  }

  return {
    start, retry, restartFresh, setItems, confirm, reset, restore, tick, dispose, flushDraftWrite, clock,
    setAccount, configure,
  };
}

/**
 * 브레인덤프 v2 진행 흐름(설계 §4·§5): /v2 → extract → 결과 → confirm-v2, 실패·환불·만료·복원.
 * 결과 임시 저장은 비동기로 읽으므로 계정이 있으면 restoring으로 시작해 초안이 없을 때 input이 된다.
 * @param now 항목 모델·만료 판정·임시 저장이 함께 쓰는 시계다.
 */
export function useDumpFlow({ accountKey, now = currentTime, announceDetail }: DumpFlowOptions): DumpFlow {
  const reduced = useReduceMotion();
  const queryClient = useQueryClient();
  const [core, setCore] = useState<FlowCore>(() => ({ ...IDLE, phase: accountKey ? 'restoring' : 'input' }));
  const [engine] = useState(() => createFlowEngine({
    initial: core,
    setCore,
    accountKey,
    now,
    onAiUsed: () => invalidateAfterAi(queryClient),
    onConfirmed: () => invalidateConfirmed(queryClient),
  }));

  // 아래 계정 이펙트보다 먼저 돌아 복원이 지금 시계를 쓴다.
  useEffect(() => {
    engine.configure({
      now,
      onAiUsed: () => invalidateAfterAi(queryClient),
      onConfirmed: () => invalidateConfirmed(queryClient),
    });
  }, [engine, now, queryClient]);

  // 계정이 바뀌면 진행 중인 요청을 버리고 그 계정의 초안으로 다시 시작한다. 정리(dispose)는 앞 계정으로 쓴다.
  useEffect(() => {
    engine.setAccount(accountKey);
    void engine.restore();
    return () => engine.dispose();
  }, [engine, accountKey]);

  // 앱이 뒤로 가면 400ms를 기다리지 않고 모아 둔 편집을 쓴다(언마운트 없이 프로세스가 끝날 수 있다).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') engine.flushDraftWrite();
    });
    return () => subscription.remove();
  }, [engine]);

  const running = core.phase === 'classifying' || core.phase === 'extracting';
  const tickMs = core.phase === 'classifying' ? BAR_TICK_MS.classify : BAR_TICK_MS.extract;
  useEffect(() => {
    if (!running || reduced) return undefined;
    const timer = setInterval(() => engine.tick(tickMs), tickMs);
    return () => clearInterval(timer);
  }, [engine, running, reduced, tickMs]);

  const label = processLabel(core.phase);
  const detail = label === '' ? null : announceDetail?.(core) ?? null;
  const spoken = detail ? `${label}. ${detail}` : label;
  const announcedRef = useRef('');
  useEffect(() => {
    if (spoken !== '' && spoken !== announcedRef.current) announce(spoken);
    announcedRef.current = spoken;
  }, [spoken]);

  const state = useMemo<FlowState>(() => ({
    ...core,
    filled: barFilled(core.phase, core.elapsed, reduced, core.failedStage),
    warn: barWarn(core.phase, core.failedStage),
    log: logLines(core),
    label,
  }), [core, reduced, label]);

  return useMemo(() => ({
    state,
    start: engine.start,
    retry: engine.retry,
    restartFresh: engine.restartFresh,
    setItems: engine.setItems,
    confirm: engine.confirm,
    reset: engine.reset,
    clock: engine.clock,
  }), [state, engine]);
}
