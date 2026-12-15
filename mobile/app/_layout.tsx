import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { useFonts } from 'expo-font';
import { router, Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SheetA11yProvider, SheetA11yScreenHost } from '../src/a11y/SheetA11yContext';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { ConfirmDialogProvider, useConfirm } from '../src/components/common/ConfirmDialogProvider';
import { ToastProvider } from '../src/components/common/ToastProvider';
import { AppBackground } from '../src/components/shell/AppBackground';
import { initPushHandlers } from '../src/push/fcm';
import { AccountQueryProvider } from '../src/query/AccountQueryProvider';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { useTheme } from '../src/theme/useTheme';
import { WidgetConfigGate, WidgetMirrorGate } from '../src/widget/WidgetMirrorGate';

/** 수동 다크 모드에서도 상태바 아이콘이 배경과 맞게 — Provider 안쪽에서 scheme 구독 */
function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

/**
 * AuthContext는 ThemeProvider 바깥이라 직접 도트 확인창을 열 수 없다.
 * ThemeProvider + ConfirmDialogProvider 안에서 인증 알림·복구 확인 상태를 구독해 도트 창으로 띄운다.
 */
function RestoredAccountDialog() {
  const {
    pendingRestoreConfirm,
    resolveRestoreConfirm,
    restoredNotice,
    dismissRestoredNotice,
    draftClearFailedNotice,
    dismissDraftClearFailedNotice,
  } = useAuth();
  const confirm = useConfirm();
  const showingRestorePromptRef = useRef(false);
  const showingRestoredRef = useRef(false);
  const showingDraftFailedRef = useRef(false);

  useEffect(() => {
    if (!pendingRestoreConfirm || showingRestorePromptRef.current) return;
    showingRestorePromptRef.current = true;
    void confirm({
      title: '탈퇴 처리가 진행 중인 계정이에요.',
      body: '계정을 복구할까요?\n복구하면 탈퇴 신청이 취소되고 예전 기록이 그대로 돌아와요.',
      cancelLabel: '아니요',
      confirmLabel: '복구하기',
    }).then((ok) => {
      showingRestorePromptRef.current = false;
      resolveRestoreConfirm(ok);
    });
  }, [pendingRestoreConfirm, confirm, resolveRestoreConfirm]);

  useEffect(() => {
    if (!restoredNotice || showingRestoredRef.current) return;
    showingRestoredRef.current = true;
    void confirm({
      title: '계정을 복구했어요',
      body: '탈퇴 신청을 취소했어요.\n할 일과 아이디어, 루틴까지 예전 기록을 그대로 돌려놓았어요.',
      confirmLabel: '확인',
      singleButton: true,
    }).then(() => {
      showingRestoredRef.current = false;
      dismissRestoredNotice();
    });
  }, [restoredNotice, confirm, dismissRestoredNotice]);

  useEffect(() => {
    if (!draftClearFailedNotice || showingDraftFailedRef.current) return;
    showingDraftFailedRef.current = true;
    void confirm({
      title: '초안 삭제 실패',
      body: '로그아웃했지만 이 기기의 원문 초안을 지우지 못했어요.',
      confirmLabel: '확인',
      singleButton: true,
    }).then(() => {
      showingDraftFailedRef.current = false;
      dismissDraftClearFailedNotice();
    });
  }, [draftClearFailedNotice, confirm, dismissDraftClearFailedNotice]);

  return null;
}

/**
 * 세션이 끊기면 쌓여 있던 화면을 걷어내고 인증 게이트로 한 번만 보낸다.
 * 각 화면이 렌더 중에 Redirect를 반환하면 서로 튕기며 무한 루프가 되므로 이동은 여기서만 한다.
 */
function AuthRouteGate() {
  const { me, loading } = useAuth();
  useEffect(() => {
    if (loading || me) return;
    try {
      if (router.canDismiss()) router.dismissAll();
    } catch {
      // 스택이 이미 루트면 무시
    }
    router.replace('/');
  }, [me, loading]);
  return null;
}

/** 포그라운드 표시·알림 탭 딥링크 핸들러를 앱 전체에서 1회 설치 */
function PushHandlerGate() {
  const pushRouter = useRouter();
  useEffect(() => initPushHandlers(pushRouter), [pushRouter]);
  return null;
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({
    'Galmuri11': require('../assets/fonts/Galmuri11.ttf'),
    'Galmuri11-Bold': require('../assets/fonts/Galmuri11-Bold.ttf'),
    'Pretendard-Regular': require('../assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Bold': require('../assets/fonts/Pretendard-Bold.otf'),
    'DungGeunMo': require('../assets/fonts/DungGeunMo.ttf'),
    'DOSIyagiBoldface': require('../assets/fonts/DOSIyagiBoldface.subset.ttf'),
  });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        {/* ThemeProvider는 me.equipments를 읽되 계정 query cache 수명과는 독립적이다 */}
        <ThemeProvider>
          <WidgetConfigGate />
          <PushHandlerGate />
          <AccountQueryProvider>
            {/* 시트 내용은 BottomSheetModalProvider 자리에 그려지므로 Toast·ConfirmDialog·SheetA11y 안쪽이어야 시트 안에서 훅을 쓸 수 있다 */}
            <ToastProvider>
              <ConfirmDialogProvider>
                <RestoredAccountDialog />
                <SheetA11yProvider>
                  <BottomSheetModalProvider>
                    <ThemedStatusBar />
                    <AuthRouteGate />
                    <WidgetMirrorGate />
                    <SheetA11yScreenHost>
                      <AppBackground />
                      <Stack
                        screenOptions={({ route }) => ({
                          headerShown: false,
                          // 투명한 스택에서 아이디어 본문 두 개가 겹쳐 보이는 교차 페이드를 막는다.
                          animation: route.name === 'idea-view' || route.name === 'idea-edit' ? 'none' : 'default',
                          // 화면이 불투명하면 전역 배경 무늬가 가려진다
                          contentStyle: { backgroundColor: 'transparent' },
                        })}
                      />
                    </SheetA11yScreenHost>
                  </BottomSheetModalProvider>
                </SheetA11yProvider>
              </ConfirmDialogProvider>
            </ToastProvider>
          </AccountQueryProvider>
        </ThemeProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
