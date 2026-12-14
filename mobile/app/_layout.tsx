import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { useFonts } from 'expo-font';
import { router, Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SheetA11yProvider, SheetA11yScreenHost } from '../src/a11y/SheetA11yContext';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { ToastProvider } from '../src/components/retro/ToastProvider';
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
            {/* 시트 내용은 BottomSheetModalProvider 자리에 그려지므로 Toast·SheetA11y 안쪽이어야 시트 안에서 훅을 쓸 수 있다 */}
            <ToastProvider>
              <SheetA11yProvider>
                <BottomSheetModalProvider>
                  <ThemedStatusBar />
                  <AuthRouteGate />
                  <WidgetMirrorGate />
                  <SheetA11yScreenHost>
                    <AppBackground />
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        // 화면이 불투명하면 전역 배경 무늬가 가려진다
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                  </SheetA11yScreenHost>
                </BottomSheetModalProvider>
              </SheetA11yProvider>
            </ToastProvider>
          </AccountQueryProvider>
        </ThemeProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
