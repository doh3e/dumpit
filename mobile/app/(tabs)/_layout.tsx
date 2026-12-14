import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Tabs, router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/auth/AuthContext';
import { NoticePopup } from '../../src/components/notice/NoticePopup';
import { AddTaskSheet } from '../../src/components/task/AddTaskSheet';
import { CommandWindow, type CommandItem } from '../../src/components/shell/CommandWindow';
import { PomodoroStrip } from '../../src/components/shell/PomodoroStrip';
import { PixelTabBar } from '../../src/components/shell/PixelTabBar';
import { SHELL } from '../../src/layout/homeMetrics';
import { initPomodoro, reconcile } from '../../src/pomodoro/store';
import { usePomodoroStripVisible } from '../../src/pomodoro/useSessionClock';
import {
  beginFirstVisitTourCheck,
  HELP_SEEN_KEY,
  resolveFirstVisitTourCheck,
} from '../../src/tour/tourStore';

export default function TabsLayout() {
  const { me } = useAuth();
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);
  const addSheetRef = useRef<BottomSheetModal>(null);
  const fabRef = useRef<View>(null);
  const wasOpen = useRef(false);
  // 항목·탭·화면 이동으로 닫히면 이동한 화면·시트가 포커스를 가져가므로 ＋로 돌리지 않는다
  const leftByItem = useRef(false);
  const stripVisible = usePomodoroStripVisible();

  // 연타가 한 프레임에 몰려도 열림·닫힘이 번갈아 쌓이도록 이전 값으로 뒤집는다
  const toggleMenu = useCallback(() => setMenuOpen((open) => !open), []);
  // CommandWindow가 onClose를 BackHandler 구독 의존성으로 쓴다 — 렌더마다 새로 만들면 다시 구독한다
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  const leaveMenu = useCallback(() => {
    leftByItem.current = true;
    setMenuOpen(false);
  }, []);

  const menuItems = useMemo<CommandItem[]>(() => [
    {
      key: 'add', icon: 'edit', title: '태스크 추가', description: '할 일 하나 바로 적기',
      onPress: () => { leaveMenu(); addSheetRef.current?.present(); },
    },
    {
      key: 'brain-dump', icon: 'dump', title: '브레인덤프', description: '생각나는 대로 쏟아내고 AI가 정리',
      onPress: () => { leaveMenu(); router.push('/brain-dump' as Href); },
    },
    {
      key: 'pomodoro', icon: 'play', title: '뽀모도로', description: '25분 집중 타이머',
      onPress: () => { leaveMenu(); router.push('/pomodoro' as Href); },
    },
  ], [leaveMenu]);

  // 겹·뒤로·＋로 닫히면 TalkBack 포커스를 ＋로 돌린다. 다시 열리면 예약을 지워 첫 줄 포커스와 겹치지 않게 한다.
  useEffect(() => {
    if (menuOpen) {
      wasOpen.current = true;
      leftByItem.current = false;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    if (leftByItem.current) return;
    const timer = setTimeout(() => {
      if (fabRef.current) AccessibilityInfo.sendAccessibilityEvent(fabRef.current, 'focus');
    }, 50);
    return () => clearTimeout(timer);
  }, [menuOpen]);

  // 앱 시작 1회 — 저장된 뽀모도로 세션 복원 + 밀린 정산 (결과 표시는 홈의 보류 소비가 담당)
  useEffect(() => {
    initPomodoro();
  }, []);

  // 백그라운드 → 포그라운드 복귀는 내비게이션 focus가 아니라서 별도 정산 필요
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') reconcile();
    });
    return () => sub.remove();
  }, []);

  // 최초 실행 1회 홈 화면 둘러보기 트리거(tour_v1 · 기존 dumpit_help_seen 키 재사용).
  // 기존 /help 자동 이동을 대체하며, 완료·건너뛰기 시점에만 seen을 기록한다.
  useEffect(() => {
    if (!me) return;
    let alive = true;
    beginFirstVisitTourCheck();
    AsyncStorage.getItem(HELP_SEEN_KEY)
      .then((seen) => {
        if (!alive) return;
        resolveFirstVisitTourCheck(!seen);
      })
      .catch(() => {
        if (!alive) return;
        resolveFirstVisitTourCheck(false);
      });
    return () => {
      alive = false;
    };
  }, [me]);

  // 렌더 중 Redirect를 반환하면 replace가 맨 위 화면만 갈아끼워 이 레이아웃이 살아남고,
  // 다시 렌더 → 또 replace로 무한 루프가 된다. 실제 이동은 루트의 AuthRouteGate가 맡는다.
  if (!me) return null;

  return (
    <View style={{ flex: 1 }}>
      {/* accessibilityViewIsModal은 iOS 전용 — 안드로이드는 열린 동안 탭(탭바 포함)을 숨겨 창과 겹의 "닫기"만 읽게 한다 */}
      <View style={{ flex: 1 }} importantForAccessibility={menuOpen ? 'no-hide-descendants' : 'auto'}>
        <Tabs
          screenOptions={{
            headerShown: false,
            // 탭 씬은 내비게이션 기본 테마색으로 칠해진다 — 비워야 전역 배경(AppBackground)이 보인다.
            // Stack의 contentStyle과 짝이며, 한쪽만 빠지면 그 화면만 배경 스킨이 안 먹는다.
            sceneStyle: { backgroundColor: 'transparent' },
          }}
          // 겹은 탭바·줄을 덮지 않아 열린 채 탭·줄을 누를 수 있다 — 탭을 누르거나 이 탭 묶음이 가려지면(blur는 부모에서도 전해진다) 창을 닫는다
          screenListeners={{ tabPress: leaveMenu, blur: leaveMenu }}
          tabBar={(props) => (
            <View>
              <PomodoroStrip />
              <PixelTabBar {...props} fabOpen={menuOpen} onFabPress={toggleMenu} fabRef={fabRef} />
            </View>
          )}
        >
          <Tabs.Screen name="index" />
          <Tabs.Screen name="routine" />
          <Tabs.Screen name="ideas" />
          <Tabs.Screen name="my" />
        </Tabs>
      </View>
      {/* 늘 마운트해 둔다 — 닫힐 때 CommandWindow가 null을 돌려 뿌리 Animated.View만 빠져야 exiting(FadeOut)이 돈다 */}
      <CommandWindow
        open={menuOpen}
        onClose={closeMenu}
        items={menuItems}
        bottom={SHELL.tabBar + (stripVisible ? SHELL.strip : 0) + insets.bottom}
      />
      <AddTaskSheet ref={addSheetRef} />
      <NoticePopup />
    </View>
  );
}
