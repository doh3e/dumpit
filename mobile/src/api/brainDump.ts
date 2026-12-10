import { api } from './client';
import { isAxiosError } from 'axios';
import { describeError } from './errors';
import type { DumpItem, DumpItemsResult, DumpResponse, DumpTaskItem, DumpView } from './types';

/** 확정 요청의 우선순위 필드명은 priorityScore (제안 응답의 aiPriorityScore에서 옮겨 담기) */
export type DumpConfirmTask = {
  title: string;
  description: string | null;
  priorityScore: number | null;
  category: string | null;
  deadline: string | null;
  estimatedMinutes: number | null;
};

/** AI 5점 */
export async function submitBrainDump(rawText: string): Promise<DumpResponse> {
  const res = await api.post('/brain-dump', { rawText });
  return res.data;
}

export async function confirmBrainDump(dumpId: string, tasks: DumpConfirmTask[]): Promise<DumpTaskItem[]> {
  const res = await api.post(`/brain-dump/${dumpId}/confirm`, { tasks });
  return res.data;
}

// 계획 2026-12-10 Task 1 실측 — frontend/src/services/brainDumpV2.js DUMP_TIMEOUTS와 같아야 한다.
// nginx 기본 60초는 extract(65초)보다 짧아 504가 먼저 올 수 있다 → classifyDumpError가 504를 timeout으로 묶는다.
export const DUMP_TIMEOUTS = { create: 35_000, extract: 65_000 };

export const EXTRACT_POLL = { intervalMs: 3000, maxPolls: 30 };

// 기본 15초를 요청마다 덮는다. 앱 클라이언트에는 인터셉터 토스트가 없어 화면 오류 안내가 유일한 알림이다.
const request = (timeout: number) => ({ timeout });

type CryptoLike = { getRandomValues?: (bytes: Uint8Array) => Uint8Array };

/** 비밀이 아닌 중복 막기 키라 UUID v4를 JS로 만든다(expo-crypto를 들이지 않는다). */
export function newRequestId(): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = (globalThis as { crypto?: CryptoLike }).crypto;
  if (typeof cryptoApi?.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function createDump(rawText: string, requestId: string): Promise<{ view: DumpView; reused: boolean }> {
  const res = await api.post('/brain-dump/v2', { rawText, requestId }, request(DUMP_TIMEOUTS.create));
  return { view: res.data, reused: res.status === 200 };
}

export async function extractDump(dumpId: string): Promise<DumpItemsResult> {
  const res = await api.post(`/brain-dump/${dumpId}/extract`, null, request(DUMP_TIMEOUTS.extract));
  const { items, truncated, stage } = res.data;
  return { items, truncated, stage };
}

// GET·확정도 35초다. 시간 초과 뒤 확정을 다시 보내면 409 DUMP_ALREADY_CONFIRMED가 와 완료 화면으로 가므로 안전하다.
export async function getDump(dumpId: string): Promise<DumpView> {
  const res = await api.get(`/brain-dump/${dumpId}`, request(DUMP_TIMEOUTS.create));
  return res.data;
}

export type DumpConfirmItem = {
  key: string;
  kind: string;
  task: unknown;
  idea: unknown;
};

export async function confirmDump(dumpId: string, items: DumpConfirmItem[]): Promise<{ tasks: unknown[]; ideas: unknown[] }> {
  const res = await api.post(`/brain-dump/${dumpId}/confirm-v2`, { items }, request(DUMP_TIMEOUTS.create));
  return { tasks: res.data.tasks, ideas: res.data.ideas };
}

export type WaitResult =
  | { items: DumpItem[] | undefined; truncated: boolean | undefined }
  | { alreadyConfirmed: true }
  | { failed: true; attemptsLeft: number; refunded: boolean }
  | { timedOut: true }
  | { aborted: true; refunded?: boolean };

type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

// 중단되면 타이머를 지우고 바로 끝난다 — 화면을 떠난 뒤 남는 타이머가 없게 한다.
function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish);
  });
}

// 409 EXTRACT_IN_PROGRESS를 받은 뒤 서버가 끝내길 기다린다.
// signal은 GET에 넘기지 않는다 — 취소된 GET은 ERR_CANCELED라 classifyDumpError가 시간 초과로 읽는다.
export async function waitForExtract(
  dumpId: string,
  { sleep = defaultSleep, signal }: { sleep?: Sleep; signal?: AbortSignal } = {},
): Promise<WaitResult> {
  for (let i = 0; i < EXTRACT_POLL.maxPolls; i += 1) {
    if (signal?.aborted) return { aborted: true };
    await sleep(EXTRACT_POLL.intervalMs, signal);
    if (signal?.aborted) return { aborted: true };
    const view = await getDump(dumpId);
    // 화면을 떠났어도 이 GET이 본 환불은 사용량에 반영해야 한다.
    if (signal?.aborted) return { aborted: true, refunded: view.refunded === true };
    if (view.stage === 'EXTRACTED') return { items: view.items, truncated: view.truncated };
    if (view.stage === 'CONFIRMED') return { alreadyConfirmed: true };
    if (view.stage === 'EXTRACT_FAILED') {
      return { failed: true, attemptsLeft: 2 - view.extractAttempts, refunded: view.refunded === true };
    }
  }
  return { timedOut: true };
}

export type DumpErrorKind =
  | 'timeout' | 'network' | 'tooLong' | 'limit' | 'classifyFailed' | 'extractFailed' | 'inProgress'
  | 'exhausted' | 'expired' | 'alreadyConfirmed' | 'notReady' | 'itemInvalid' | 'notFound'
  | 'requestIdReused' | 'server';

const BY_CODE: Record<string, DumpErrorKind> = {
  DUMP_TOO_LONG: 'tooLong',
  AI_USAGE_LIMIT_EXCEEDED: 'limit',
  AI_CLASSIFY_FAILED: 'classifyFailed',
  AI_EXTRACT_FAILED: 'extractFailed',
  EXTRACT_IN_PROGRESS: 'inProgress',
  EXTRACT_EXHAUSTED: 'exhausted',
  DUMP_EXPIRED: 'expired',
  DUMP_ALREADY_CONFIRMED: 'alreadyConfirmed',
  DUMP_NOT_READY: 'notReady',
  DUMP_ITEM_INVALID: 'itemInvalid',
  REQUEST_ID_REUSED: 'requestIdReused',
};

type ErrorData = { code?: string; attemptsLeft?: number; refunded?: boolean; itemKey?: string; field?: string };

function errorData(error: unknown): ErrorData | undefined {
  return isAxiosError(error) ? (error.response?.data as ErrorData | undefined) : undefined;
}

function kindOf(error: unknown): DumpErrorKind {
  const res = isAxiosError(error) ? error.response : undefined;
  if (!res) {
    const code = (error as { code?: string } | null)?.code;
    return code === 'ECONNABORTED' || code === 'ERR_CANCELED' ? 'timeout' : 'network';
  }
  const byCode = BY_CODE[res.data?.code as string];
  if (byCode) return byCode;
  if (res.status === 504) return 'timeout';
  if (res.status === 429) return 'limit';
  // 남의 덤프(403)도 이 계정에는 없는 덤프다 — 복원은 둘 다 초안을 버린다.
  if (res.status === 404 || res.status === 403) return 'notFound';
  return 'server';
}

export type ClassifiedDumpError = {
  kind: DumpErrorKind;
  message: string;
  attemptsLeft?: number;
  refunded?: boolean;
  itemKey?: string;
  field?: string;
};

/** message는 브레인덤프 화면에 그대로 보이는 문구라 진단 태그([HTTP-502/…])를 붙이지 않는다 — 웹과 같은 글이다. */
export function classifyDumpError(error: unknown): ClassifiedDumpError {
  const data = errorData(error);
  const result: ClassifiedDumpError = { kind: kindOf(error), message: describeError(error).message };
  if (data?.attemptsLeft !== undefined) result.attemptsLeft = data.attemptsLeft;
  if (data?.refunded !== undefined) result.refunded = data.refunded;
  if (data?.itemKey !== undefined) result.itemKey = data.itemKey;
  if (data?.field !== undefined) result.field = data.field;
  return result;
}
