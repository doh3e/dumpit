const { afterEach, beforeEach, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { useQueryClient } = require('@tanstack/react-query');

const mockMirrorConfig = jest.fn();
const mockMirrorToday = jest.fn();
const mockAuthContext = React.createContext(null);
const mockStoreListeners = new Set();
let mockSession = null;

jest.mock('../mirror', () => ({
  mirrorConfig: (...args) => mockMirrorConfig(...args),
  mirrorToday: (...args) => mockMirrorToday(...args),
}));
jest.mock('../../pomodoro/store', () => ({
  getSession: () => mockSession,
  subscribe: (fn) => {
    mockStoreListeners.add(fn);
    return () => mockStoreListeners.delete(fn);
  },
}));
jest.mock('../../auth/AuthContext', () => ({
  useAuth: () => require('react').useContext(mockAuthContext),
}));

const { AccountQueryProvider } = require('../../query/AccountQueryProvider');
const { keys } = require('../../query/keys');

const { WidgetConfigGate, WidgetMirrorGate } = require('../WidgetMirrorGate');

global.IS_REACT_ACT_ENVIRONMENT = true;

let tree;
let harnessRef;
let queryRef;

const QueryProbe = React.forwardRef(function QueryProbe(_props, ref) {
  const client = useQueryClient();
  React.useImperativeHandle(ref, () => client, [client]);
  return null;
});

const Harness = React.forwardRef(function Harness(_props, ref) {
  const [me, setMe] = React.useState({ email: 'a@example.com' });
  React.useImperativeHandle(ref, () => ({ setMe }), []);
  return (
    <mockAuthContext.Provider value={{ me }}>
      <WidgetConfigGate />
      <AccountQueryProvider>
        <QueryProbe ref={queryRef} />
        {WidgetMirrorGate && <WidgetMirrorGate />}
      </AccountQueryProvider>
    </mockAuthContext.Provider>
  );
});

function setSession(next) {
  mockSession = next;
  mockStoreListeners.forEach((fn) => fn());
}

const focusIds = () => mockMirrorToday.mock.calls.map((call) => call[2]);

beforeEach(() => {
  tree = null;
  harnessRef = React.createRef();
  queryRef = React.createRef();
  mockSession = null;
  mockStoreListeners.clear();
  mockMirrorConfig.mockReset().mockResolvedValue(undefined);
  mockMirrorToday.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  const client = queryRef.current;
  if (tree) await act(async () => tree.unmount());
  client?.clear();
});

it('계정 client 교체 시 이전 planning 구독을 끊고 새 client만 구독한다', async () => {
  await act(async () => { tree = create(<Harness ref={harnessRef} />); });
  const accountAClient = queryRef.current;

  accountAClient.setQueryData(keys.planning, { tasks: [{ taskId: 'a' }] });
  expect(mockMirrorToday).toHaveBeenCalledTimes(1);

  await act(async () => harnessRef.current.setMe({ email: 'a@example.com', coins: 10 }));
  expect(queryRef.current).toBe(accountAClient);

  await act(async () => harnessRef.current.setMe({ email: 'b@example.com' }));
  const accountBClient = queryRef.current;
  expect(mockStoreListeners.size).toBe(1);
  accountAClient.setQueryData(keys.planning, { tasks: [{ taskId: 'late-a' }] });
  accountBClient.setQueryData(keys.planning, { tasks: [{ taskId: 'b' }] });

  expect(mockMirrorConfig).toHaveBeenCalledTimes(1);
  expect(mockMirrorToday).toHaveBeenCalledTimes(2);
  expect(mockMirrorToday.mock.calls[1][0].tasks[0].taskId).toBe('b');

  await act(async () => tree.unmount());
  tree = null;
  accountBClient.setQueryData(keys.planning, { tasks: [{ taskId: 'after-unmount' }] });
  accountBClient.setQueryData(keys.settings, { routineStartHour: 8, routineEndHour: 20 });
  setSession({ taskId: 'after-unmount' });
  expect(mockStoreListeners.size).toBe(0);
  expect(mockMirrorToday).toHaveBeenCalledTimes(2);
  accountAClient.clear();
  accountBClient.clear();
});

it('settings 갱신은 캐시 planning으로 다시 보낸다', async () => {
  await act(async () => { tree = create(<Harness ref={harnessRef} />); });
  const client = queryRef.current;

  const early = { routineStartHour: 7, routineEndHour: 23 };
  client.setQueryData(keys.settings, early);
  expect(mockMirrorToday).not.toHaveBeenCalled();

  const planning = { tasks: [{ taskId: 'a' }] };
  client.setQueryData(keys.planning, planning);
  expect(mockMirrorToday).toHaveBeenLastCalledWith(planning, early, null);

  const later = { routineStartHour: 8, routineEndHour: 20 };
  client.setQueryData(keys.settings, later);
  expect(mockMirrorToday).toHaveBeenCalledTimes(2);
  expect(mockMirrorToday).toHaveBeenLastCalledWith(planning, later, null);
});

it('세션 taskId가 바뀌면 다시 보내고, 같으면 보내지 않는다', async () => {
  await act(async () => { tree = create(<Harness ref={harnessRef} />); });
  const client = queryRef.current;

  setSession({ taskId: 't1', pausedAt: null });
  expect(mockMirrorToday).not.toHaveBeenCalled();

  const planning = { tasks: [{ taskId: 't1' }] };
  const settings = { routineStartHour: 8, routineEndHour: 20 };
  client.setQueryData(keys.settings, settings);
  client.setQueryData(keys.planning, planning);
  expect(focusIds()).toEqual(['t1']);

  setSession({ taskId: 't1', pausedAt: 1 });
  expect(focusIds()).toEqual(['t1']);

  setSession({ taskId: 't2', pausedAt: null });
  expect(focusIds()).toEqual(['t1', 't2']);
  expect(mockMirrorToday).toHaveBeenLastCalledWith(planning, settings, 't2');

  setSession(null);
  setSession(null);
  expect(focusIds()).toEqual(['t1', 't2', null]);
});
