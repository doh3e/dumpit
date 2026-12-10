import AsyncStorage from '@react-native-async-storage/async-storage';
import { runSerialized } from './draft';

// /v2를 보내는 중이라는 표식. 응답 전에 앱이 죽어도 같은 글은 같은 requestId로 다시 보내
// 서버가 앞서 만든 덤프를 200으로 돌려주게 한다(두 번 차감 막기).
// 웹 frontend/src/services/brainDumpPending.js와 같은 규칙·키·모양이다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
export const PENDING_PREFIX = 'dumpit:brain-dump-pending:v1:';
// 서버 requestId 중복 창(UnifiedDumpServiceImpl.REQUEST_DEDUP_WINDOW)과 같다. 지나면 같은 id는 409라 쓸 수 없다.
export const PENDING_TTL_MS = 10 * 60 * 1000;

const FIELDS = ['requestId', 'textHash', 'startedAt'];

export type PendingDump = { requestId: string; textHash: string; startedAt: number };

function keyOf(accountKey: string): string {
  if (typeof accountKey !== 'string' || accountKey.trim().length === 0) {
    throw new TypeError('유효한 계정 키가 필요합니다.');
  }
  return `${PENDING_PREFIX}${encodeURIComponent(accountKey)}`;
}

async function removeQuietly(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch { /* 저장소를 못 쓰는 환경에서는 지우기도 건너뛴다. */ }
}

function parse(raw: string, now: number): PendingDump | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== FIELDS.length || !FIELDS.every((field) => Object.hasOwn(record, field))) {
    return null;
  }
  if (typeof record.requestId !== 'string' || record.requestId.length === 0) return null;
  if (typeof record.textHash !== 'string') return null;
  const startedAt = record.startedAt;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  if (startedAt > now || now - startedAt >= PENDING_TTL_MS) return null;
  return record as PendingDump;
}

async function readKey(key: string, now: number): Promise<PendingDump | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const marker = parse(raw, now);
  if (marker === null) await removeQuietly(key);
  return marker;
}

/** @returns 10분이 지났거나 깨졌으면 지우고 null */
export async function readPendingDump(accountKey: string, now: number = Date.now()): Promise<PendingDump | null> {
  const key = keyOf(accountKey);
  return runSerialized(key, () => readKey(key, now));
}

/** @returns 저장한 표식. 저장소 예외면 null. */
export async function writePendingDump(
  accountKey: string,
  { requestId, textHash }: { requestId: string; textHash: string },
  now: number = Date.now(),
): Promise<PendingDump | null> {
  const key = keyOf(accountKey);
  const marker: PendingDump = { requestId, textHash, startedAt: now };
  return runSerialized(key, async () => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(marker));
    } catch {
      return null;
    }
    return marker;
  });
}

export async function clearPendingDump(accountKey: string): Promise<void> {
  const key = keyOf(accountKey);
  await runSerialized(key, () => removeQuietly(key));
}

export async function pruneExpiredPendingDumps(now?: number): Promise<void> {
  let keys: string[];
  try {
    keys = [...new Set(await AsyncStorage.getAllKeys())].filter((key) => key.startsWith(PENDING_PREFIX));
  } catch {
    return;
  }
  await Promise.all(keys.map((key) => runSerialized(key, async () => {
    await readKey(key, now ?? Date.now());
  })));
}

/** 같은 글인지 가리는 키(FNV-1a 32비트 + 길이). 비밀이 아니고 원문을 저장하지 않으려는 것이다. */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** 표식이 이 글(앞뒤 공백을 정리한 보낼 글)을 보낸 것인지. 같으면 그 requestId로 다시 보내 차감 없이 돌려받는다. */
export function matchesPending(marker: PendingDump | null, text: string): marker is PendingDump {
  return marker != null && marker.textHash === textHash(text);
}
