const { expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');

const mockSeen = { toast: null, confirm: null, sheetA11y: null };

// 실제 gorhom은 시트 내용을 이 공급자 자리(자식들 뒤)에 그린다. 그 자리가 보는 컨텍스트를 기록한다.
jest.mock('@gorhom/bottom-sheet', () => {
  const R = require('react');
  const PortalProbe = () => {
    const { ToastCtx, ConfirmCtx, SheetCtx } = require('../__tests__/rootProviderOrder.contexts');
    mockSeen.toast = R.useContext(ToastCtx);
    mockSeen.confirm = R.useContext(ConfirmCtx);
    mockSeen.sheetA11y = R.useContext(SheetCtx);
    return null;
  };
  return {
    BottomSheetModalProvider: ({ children }) => R.createElement(R.Fragment, null, children, R.createElement(PortalProbe)),
  };
});
jest.mock('../__tests__/rootProviderOrder.contexts', () => {
  const R = require('react');
  return {
    ToastCtx: R.createContext(null),
    ConfirmCtx: R.createContext(null),
    SheetCtx: R.createContext(null),
  };
}, { virtual: true });
jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('expo-router', () => ({
  router: { canDismiss: () => false, dismissAll: jest.fn(), replace: jest.fn() },
  Stack: () => null,
  useRouter: () => ({}),
}));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }) => children }));
jest.mock('../a11y/SheetA11yContext', () => {
  const R = require('react');
  const { SheetCtx } = require('../__tests__/rootProviderOrder.contexts');
  return {
    SheetA11yProvider: ({ children }) => R.createElement(SheetCtx.Provider, { value: 'sheet-a11y' }, children),
    SheetA11yScreenHost: ({ children }) => children,
  };
});
jest.mock('../auth/AuthContext', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({
    me: { email: 'a@example.com' },
    loading: false,
    pendingRestoreConfirm: false,
    resolveRestoreConfirm: jest.fn(),
    restoredNotice: false,
    dismissRestoredNotice: jest.fn(),
    draftClearFailedNotice: false,
    dismissDraftClearFailedNotice: jest.fn(),
  }),
}));
jest.mock('../components/common/ConfirmDialogProvider', () => {
  const R = require('react');
  const { ConfirmCtx } = require('../__tests__/rootProviderOrder.contexts');
  return {
    ConfirmDialogProvider: ({ children }) => R.createElement(ConfirmCtx.Provider, { value: 'confirm' }, children),
    useConfirm: () => jest.fn().mockResolvedValue(true),
  };
});
jest.mock('../components/common/ToastProvider', () => {
  const R = require('react');
  const { ToastCtx } = require('../__tests__/rootProviderOrder.contexts');
  return { ToastProvider: ({ children }) => R.createElement(ToastCtx.Provider, { value: 'toast' }, children) };
});
jest.mock('../components/shell/AppBackground', () => ({ AppBackground: () => null }));
jest.mock('../push/fcm', () => ({ initPushHandlers: () => jest.fn() }));
jest.mock('../theme/ThemeProvider', () => ({ ThemeProvider: ({ children }) => children }));
jest.mock('../theme/useTheme', () => ({ useTheme: () => ({ scheme: 'light' }) }));
jest.mock('../widget/mirror', () => ({ mirrorConfig: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../widget/todayMirror', () => ({ installTodayMirror: () => jest.fn() }));

const RootLayout = require('../../app/_layout').default;

global.IS_REACT_ACT_ENVIRONMENT = true;

it('시트 포털 자리는 알림·확인창·시트 접근성 공급자 안쪽에 있다', async () => {
  let tree;
  await act(async () => { tree = create(<RootLayout />); });
  expect(mockSeen.toast).toBe('toast');
  expect(mockSeen.confirm).toBe('confirm');
  expect(mockSeen.sheetA11y).toBe('sheet-a11y');
  await act(async () => tree.unmount());
});
