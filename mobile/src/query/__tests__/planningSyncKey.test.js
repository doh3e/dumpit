const { afterEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');

const mockCreateTask = jest.fn();

jest.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ refresh: jest.fn() }) }));
jest.mock('../../api/tasks', () => ({ createTask: (...args) => mockCreateTask(...args) }));
jest.mock('../../components/common/ToastProvider', () => ({ useToast: () => ({ show: jest.fn(), error: jest.fn() }) }));
jest.mock('../../a11y/announce', () => ({ announce: jest.fn() }));

const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const { buildToggleHandlers, usePlanningSyncKey } = require('../hooks');
const { keys } = require('../keys');
const { useCalendarImport } = require('../../hooks/useCalendarImport');

global.IS_REACT_ACT_ENVIRONMENT = true;

const EVENT = { id: 'ev-1', summary: '팀 회의', start: '2026-12-10T10:00:00', end: '2026-12-10T11:00:00', memo: null };
const planning = (status = 'TODO') => ({
  tasks: [{ taskId: 'a', status, completedAt: null }],
  sections: { overdue: [], today: [{ taskId: 'a', status, completedAt: null }], tomorrow: [], next7Days: [], later: [], someday: [], recentDone: [] },
});

const clients = [];
let trees = [];
afterEach(() => {
  trees.forEach((tree) => act(() => tree.unmount()));
  trees = [];
  clients.splice(0).forEach((qc) => qc.clear());
  mockCreateTask.mockReset();
});

// 쿼리 캐시 알림은 notifyManager가 다음 틱에 모아 보낸다
async function flush() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
}

async function mount(Probe) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(qc);
  let tree;
  await act(async () => {
    tree = create(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>);
  });
  trees.push(tree);
  return qc;
}

describe('usePlanningSyncKey', () => {
  it('서버에서 목록을 받아 왔을 때만 오른다 — 낙관 갱신·실패·다른 쿼리는 그대로', async () => {
    let syncKey = null;
    function Probe() {
      syncKey = usePlanningSyncKey();
      return null;
    }
    const qc = await mount(Probe);
    expect(syncKey).toBe(0);

    await act(async () => { await qc.fetchQuery({ queryKey: keys.planning, queryFn: async () => planning() }); });
    await flush();
    expect(syncKey).toBe(1);

    qc.setQueryData(keys.planning, planning('DONE'));
    await act(async () => { await buildToggleHandlers(qc).onMutate({ taskId: 'a', status: 'TODO' }); });
    await flush();
    expect(syncKey).toBe(1);

    await act(async () => {
      await qc.fetchQuery({ queryKey: keys.planning, queryFn: async () => { throw new Error('offline'); }, staleTime: 0 })
        .catch(() => {});
    });
    await act(async () => { await qc.fetchQuery({ queryKey: keys.aiUsage, queryFn: async () => ({ remaining: 3 }) }); });
    await flush();
    expect(syncKey).toBe(1);

    await act(async () => { await qc.fetchQuery({ queryKey: keys.planning, queryFn: async () => planning(), staleTime: 0 }); });
    await flush();
    expect(syncKey).toBe(2);
  });

  it('낙관 토글은 재확인 중인 일정의 잠금을 풀지 않는다 — 서버 다시 불러오기 성공이 푼다', async () => {
    let api = null;
    function Probe() {
      const syncKey = usePlanningSyncKey();
      api = useCalendarImport({ tasks: [], onTaskAdded: async () => false, syncKey });
      return null;
    }
    const qc = await mount(Probe);
    await act(async () => { await qc.fetchQuery({ queryKey: keys.planning, queryFn: async () => planning() }); });
    await flush();

    mockCreateTask.mockRejectedValue(new Error('Network Error'));
    await act(async () => { await api.onImport(EVENT); });
    await flush();
    expect(api.importStateOf(EVENT)).toBe('busy');

    await act(async () => { await buildToggleHandlers(qc).onMutate({ taskId: 'a', status: 'DONE' }); });
    await flush();
    expect(api.importStateOf(EVENT)).toBe('busy');

    await act(async () => { await qc.fetchQuery({ queryKey: keys.planning, queryFn: async () => planning('DONE'), staleTime: 0 }); });
    await flush();
    expect(api.importStateOf(EVENT)).toBe('idle');
  });
});
