import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  PENDING_PREFIX,
  PENDING_TTL_MS,
  clearPendingDump,
  pruneExpiredPendingDumps,
  readPendingDump,
  textHash,
  writePendingDump,
} from '../pending';

const NOW = 2_000_000_000_000;
const ACCOUNT = 'a@example.com';
const KEY = `${PENDING_PREFIX}${encodeURIComponent(ACCOUNT)}`;
const marker = { requestId: 'r1', textHash: textHash('할 일') };

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
});

describe('보내는 중 표식', () => {
  it('쓰고_읽기', async () => {
    expect(await writePendingDump(ACCOUNT, marker, NOW)).toEqual({ ...marker, startedAt: NOW });
    expect(await readPendingDump(ACCOUNT, NOW + 1000)).toEqual({ ...marker, startedAt: NOW });
    expect(JSON.parse((await AsyncStorage.getItem(KEY))!)).toEqual({ ...marker, startedAt: NOW });
  });

  it('10분이_지나면_null이고_지운다', async () => {
    await writePendingDump(ACCOUNT, marker, NOW);
    expect(await readPendingDump(ACCOUNT, NOW + PENDING_TTL_MS - 1)).not.toBeNull();
    expect(await readPendingDump(ACCOUNT, NOW + PENDING_TTL_MS)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('모양이_다르면_지운다', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...marker, startedAt: NOW, rawText: '원문' }));
    expect(await readPendingDump(ACCOUNT, NOW)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    await AsyncStorage.setItem(KEY, '{');
    expect(await readPendingDump(ACCOUNT, NOW)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('계정별_키', async () => {
    await writePendingDump(ACCOUNT, marker, NOW);
    await writePendingDump('b@example.com', { ...marker, requestId: 'r2' }, NOW);
    await clearPendingDump(ACCOUNT);
    expect(await readPendingDump(ACCOUNT, NOW)).toBeNull();
    expect((await readPendingDump('b@example.com', NOW))?.requestId).toBe('r2');
  });

  it('textHash는_같은_글이면_같고_다르면_다르다', () => {
    expect(textHash('내일 회의 준비')).toBe(textHash('내일 회의 준비'));
    expect(textHash('내일 회의 준비')).not.toBe(textHash('내일 회의 준비.'));
    expect(textHash('ab')).not.toBe(textHash('ba'));
    expect(textHash('')).toMatch(/^0:[0-9a-f]{8}$/);
  });

  it('pruneExpiredPendingDumps', async () => {
    await writePendingDump('old@example.com', marker, NOW);
    await writePendingDump('new@example.com', marker, NOW + PENDING_TTL_MS);
    await AsyncStorage.setItem('other', 'x');
    await pruneExpiredPendingDumps(NOW + PENDING_TTL_MS);
    expect(await AsyncStorage.getItem(`${PENDING_PREFIX}${encodeURIComponent('old@example.com')}`)).toBeNull();
    expect(await readPendingDump('new@example.com', NOW + PENDING_TTL_MS)).not.toBeNull();
    expect(await AsyncStorage.getItem('other')).toBe('x');
  });

  it('저장소_예외는_삼키고_null', async () => {
    const boom = () => Promise.reject(new Error('blocked'));
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(boom);
    expect(await readPendingDump(ACCOUNT, NOW)).toBeNull();
    expect(await writePendingDump(ACCOUNT, marker, NOW)).toBeNull();
    await expect(clearPendingDump(ACCOUNT)).resolves.toBeUndefined();
    await expect(pruneExpiredPendingDumps(NOW)).resolves.toBeUndefined();
  });
});
