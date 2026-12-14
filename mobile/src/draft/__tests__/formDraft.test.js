const { beforeEach, describe, expect, it } = require('@jest/globals');
const {
  clearAllFormDrafts,
  clearFormDraft,
  readFormDraft,
  resetAllFormDraftsForTest,
  writeFormDraft,
} = require('../formDraft');

describe('formDraft 세션 임시저장소', () => {
  beforeEach(() => {
    resetAllFormDraftsForTest();
  });

  it('계정별로 임시저장을 격리한다', () => {
    writeFormDraft('alice@example.com', 'task:new', { title: '앨리스 할 일' });
    writeFormDraft('bob@example.com', 'task:new', { title: '밥 할 일' });

    expect(readFormDraft('alice@example.com', 'task:new')).toEqual({ title: '앨리스 할 일' });
    expect(readFormDraft('bob@example.com', 'task:new')).toEqual({ title: '밥 할 일' });
    expect(readFormDraft('charlie@example.com', 'task:new')).toBeNull();
  });

  it('clearFormDraft는 해당 계정의 단일 폼만 삭제한다', () => {
    writeFormDraft('alice@example.com', 'task:new', { title: '새 할 일' });
    writeFormDraft('alice@example.com', 'task:edit:t1', { title: '기존 할 일' });
    writeFormDraft('bob@example.com', 'task:new', { title: '다른 계정 할 일' });

    clearFormDraft('alice@example.com', 'task:new');

    expect(readFormDraft('alice@example.com', 'task:new')).toBeNull();
    expect(readFormDraft('alice@example.com', 'task:edit:t1')).toEqual({ title: '기존 할 일' });
    expect(readFormDraft('bob@example.com', 'task:new')).toEqual({ title: '다른 계정 할 일' });
  });

  it('clearAllFormDrafts는 로그아웃한 계정의 모든 폼을 비우고 다른 계정은 보존한다', () => {
    writeFormDraft('alice@example.com', 'task:new', { title: '새 할 일' });
    writeFormDraft('alice@example.com', 'task:edit:t1', { title: '수정 할 일' });
    writeFormDraft('alice@example.com', 'idea:new', { title: '아이디어' });
    writeFormDraft('bob@example.com', 'task:new', { title: '밥 할 일' });

    clearAllFormDrafts('alice@example.com');

    expect(readFormDraft('alice@example.com', 'task:new')).toBeNull();
    expect(readFormDraft('alice@example.com', 'task:edit:t1')).toBeNull();
    expect(readFormDraft('alice@example.com', 'idea:new')).toBeNull();
    expect(readFormDraft('bob@example.com', 'task:new')).toEqual({ title: '밥 할 일' });
  });

  it('계정 키나 폼 키가 비어 있으면 안전하게 무시한다', () => {
    writeFormDraft(null, 'task:new', { title: 'x' });
    writeFormDraft(undefined, 'task:new', { title: 'x' });
    writeFormDraft('', 'task:new', { title: 'x' });
    writeFormDraft('alice@example.com', '', { title: 'x' });

    expect(readFormDraft(null, 'task:new')).toBeNull();
    expect(readFormDraft(undefined, 'task:new')).toBeNull();
    expect(readFormDraft('', 'task:new')).toBeNull();
    expect(readFormDraft('alice@example.com', '')).toBeNull();

    expect(() => clearFormDraft(null, 'task:new')).not.toThrow();
    expect(() => clearAllFormDrafts(null)).not.toThrow();
  });
});
