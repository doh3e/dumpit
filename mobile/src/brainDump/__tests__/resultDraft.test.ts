import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ClientItem } from '../../api/types';
import {
  RESULT_DRAFT_PREFIX,
  RESULT_DRAFT_TTL_MS,
  applyResultDraft,
  clearResultDraft,
  pruneExpiredResultDrafts,
  readResultDraft,
  updateResultDraft,
  writeResultDraft,
} from '../resultDraft';

const NOW = 2_000_000_000_000;
const ACCOUNT = 'a@example.com';
const KEY = `${RESULT_DRAFT_PREFIX}${encodeURIComponent(ACCOUNT)}`;
const item = (key: string, seg: number, title = key): ClientItem => ({
  key,
  kind: 'TASK',
  sourceSegments: [seg],
  selected: true,
  task: {
    title, description: null, deadline: null, deadlineMode: 'NONE', estimatedMinutes: null, priorityScore: null, category: 'OTHER',
  },
  idea: null,
});
const baseDraft = () => ({ dumpId: 'd1', edits: { i1: item('i1', 1, '고침') }, added: [item('c1', 0)], nextClientKey: 2 });

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
});

describe('resultDraft 저장소', () => {
  it('쓰고_읽기', async () => {
    const written = await writeResultDraft(ACCOUNT, baseDraft(), NOW);
    expect(written).toEqual({ version: 2, updatedAt: NOW, ...baseDraft() });
    expect(await readResultDraft(ACCOUNT, NOW + 1000)).toEqual(written);
  });

  it('7일_지나면_null이고_지운다', async () => {
    await writeResultDraft(ACCOUNT, baseDraft(), NOW);
    expect(await readResultDraft(ACCOUNT, NOW + RESULT_DRAFT_TTL_MS - 1)).not.toBeNull();
    expect(await readResultDraft(ACCOUNT, NOW + RESULT_DRAFT_TTL_MS)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('모르는_칸이_있으면_지운다', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ version: 2, updatedAt: NOW, ...baseDraft(), rawText: '원문' }));
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('칸이_모자라거나_모양이_다르면_지운다', async () => {
    const stored = { version: 2, updatedAt: NOW, ...baseDraft() };
    const broken = [
      { ...stored, version: 1 },
      { ...stored, dumpId: '' },
      { ...stored, updatedAt: NOW + 1 },
      { ...stored, edits: [] },
      { ...stored, added: [{ title: '키 없음' }] },
      { ...stored, nextClientKey: -1 },
    ];
    for (const value of broken) {
      await AsyncStorage.setItem(KEY, JSON.stringify(value));
      expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
      expect(await AsyncStorage.getItem(KEY)).toBeNull();
    }
    await AsyncStorage.setItem(KEY, '{');
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('계정별_키', async () => {
    await writeResultDraft(ACCOUNT, baseDraft(), NOW);
    await writeResultDraft('b@example.com', { ...baseDraft(), dumpId: 'd2' }, NOW);
    expect((await readResultDraft(ACCOUNT, NOW))?.dumpId).toBe('d1');
    expect((await readResultDraft('b@example.com', NOW))?.dumpId).toBe('d2');
    await clearResultDraft(ACCOUNT);
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
    expect(await readResultDraft('b@example.com', NOW)).not.toBeNull();
  });

  it('updateResultDraft는_저장된_초안을_보고_쓰거나_건너뛴다', async () => {
    const seen: unknown[] = [];
    expect(await updateResultDraft(ACCOUNT, (stored) => { seen.push(stored); return null; }, NOW)).toBeNull();
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();

    await writeResultDraft(ACCOUNT, baseDraft(), NOW);
    const next = { ...baseDraft(), nextClientKey: 5 };
    const written = await updateResultDraft(ACCOUNT, (stored) => { seen.push(stored?.dumpId); return next; }, NOW + 1);
    expect(written).toEqual({ version: 2, updatedAt: NOW + 1, ...next });
    expect(await readResultDraft(ACCOUNT, NOW + 1)).toEqual(written);
    expect(seen).toEqual([null, 'd1']);
  });

  it('updateResultDraft_뒤에_줄선_지우기가_마지막이다', async () => {
    await writeResultDraft(ACCOUNT, baseDraft(), NOW);
    const updating = updateResultDraft(ACCOUNT, (stored) => (stored ? { ...baseDraft(), nextClientKey: 9 } : null), NOW);
    const clearing = clearResultDraft(ACCOUNT);
    await Promise.all([updating, clearing]);
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
  });

  it('applyResultDraft는_편집을_덮고_구제_항목을_붙인다', () => {
    const result = applyResultDraft([item('i1', 1), item('i2', 3)], baseDraft());
    expect(result.map((x) => x.key)).toEqual(['c1', 'i1', 'i2']);
    expect(result[1].task?.title).toBe('고침');
  });

  it('없는_키의_편집은_버린다', () => {
    const result = applyResultDraft([item('i2', 3)], { ...baseDraft(), added: [] });
    expect(result.map((x) => x.key)).toEqual(['i2']);
  });

  it('서버 키와 겹치는 추가 항목은 버린다', () => {
    const result = applyResultDraft([item('i1', 1)], { edits: {}, added: [item('i1', 0, '겹침')] });
    expect(result).toHaveLength(1);
    expect(result[0].task?.title).toBe('i1');
  });

  it('항목_모양이_깨진_편집과_추가는_버린다', () => {
    const server = [item('i1', 1), item('i2', 3), item('i3', 5)];
    const draft = {
      edits: {
        i1: { ...item('i1', 1, '고침'), task: { title: '고침' } },
        i2: { ...item('i2', 3, '고침'), kind: 'IDEA' },
        i3: item('i9', 5, '다른 키'),
      } as unknown as Record<string, ClientItem>,
      added: [
        { ...item('c1', 2), selected: 'yes' },
        { ...item('c2', 4), task: null, kind: 'IDEA', idea: { title: '구제', content: '', category: 'OTHER', parentKey: null } },
      ] as unknown as ClientItem[],
    };
    const result = applyResultDraft(server, draft);
    expect(result.map((x) => x.key)).toEqual(['i1', 'i2', 'c2', 'i3']);
    expect(result.slice(0, 2).map((x) => x.task?.title)).toEqual(['i1', 'i2']);
    expect(result[3].task?.title).toBe('i3');
  });

  it('pruneExpiredResultDrafts', async () => {
    await writeResultDraft('old@example.com', baseDraft(), NOW);
    await writeResultDraft('new@example.com', baseDraft(), NOW + RESULT_DRAFT_TTL_MS);
    await AsyncStorage.setItem('other', 'x');
    await pruneExpiredResultDrafts(NOW + RESULT_DRAFT_TTL_MS);
    expect(await readResultDraft('old@example.com', NOW + RESULT_DRAFT_TTL_MS)).toBeNull();
    expect(await readResultDraft('new@example.com', NOW + RESULT_DRAFT_TTL_MS)).not.toBeNull();
    expect(await AsyncStorage.getItem('other')).toBe('x');
  });

  it('저장소_예외는_삼키고_null', async () => {
    const boom = () => Promise.reject(new Error('blocked'));
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(boom);
    jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(boom);
    expect(await readResultDraft(ACCOUNT, NOW)).toBeNull();
    expect(await writeResultDraft(ACCOUNT, baseDraft(), NOW)).toBeNull();
    await expect(clearResultDraft(ACCOUNT)).resolves.toBeUndefined();
    await expect(pruneExpiredResultDrafts(NOW)).resolves.toBeUndefined();
  });
});
