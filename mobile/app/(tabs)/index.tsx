import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { getApiErrorMessage } from '../../src/api/client';
import type { TaskResponse, TaskStatus } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { HomeAppBar } from '../../src/components/home/HomeAppBar';
import { MiniCalendar } from '../../src/components/home/MiniCalendar';
import { NowHeroCard } from '../../src/components/home/NowHeroCard';
import { PomodoroCard } from '../../src/components/home/PomodoroCard';
import type { PressOrigin } from '../../src/components/common/hit';
import { TaskListCard } from '../../src/components/home/TaskListCard';
import { TaskDetailSheet, type TaskDetailSheetHandle } from '../../src/components/task/TaskDetailSheet';
import { PixelBurst } from '../../src/components/fx/PixelBurst';
import { CelebrationOverlay } from '../../src/components/fx/CelebrationOverlay';
import { useCalendarImport } from '../../src/hooks/useCalendarImport';
import { useMinuteClock } from '../../src/hooks/useMinuteClock';
import { useContentFrame } from '../../src/layout/useContentFrame';
import { RetroButton } from '../../src/components/retro/RetroButton';
import { RetroCard } from '../../src/components/retro/RetroCard';
import { useToast } from '../../src/components/retro/ToastProvider';
import { deriveState } from '../../src/pomodoro/engine';
import { getSession, reconcile, subscribe, takePendingSettleResult } from '../../src/pomodoro/store';
import { useAiUsage, usePlanning, useToggleTask } from '../../src/query/hooks';
import { isToday } from '../../src/tasks/dates';
import { heroModel } from '../../src/tasks/heroModel';
import { useTheme } from '../../src/theme/useTheme';

export default function HomeScreen() {
  const { colors, fonts } = useTheme();
  const frame = useContentFrame();
  const { me, refresh } = useAuth();
  const toast = useToast();
  const planning = usePlanning();
  const aiUsage = useAiUsage();
  const toggle = useToggleTask();

  const now = useMinuteClock();
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number }[]>([]);
  const [showRocket, setShowRocket] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  // 오늘 진행률 (웹 DashboardPage 파생 로직 이식)
  const { allDone } = useMemo(() => {
    const todayTasks = (planning.data?.tasks ?? []).filter(
      (t) => isToday(t.deadline) && t.status !== 'CANCELLED',
    );
    const done = todayTasks.filter((t) => t.status === 'DONE').length;
    return { todayDone: done, todayTotal: todayTasks.length, allDone: todayTasks.length > 0 && done === todayTasks.length };
  }, [planning.data]);

  const toggleTask = useCallback(
    (task: TaskResponse, next: TaskStatus, pos?: PressOrigin) => {
      if (next === 'DONE' && pos && !reduceMotion) {
        setBursts((prev) =>
          prev.length >= 3 ? prev : [...prev, { id: Date.now() + Math.random(), x: pos.x, y: pos.y }],
        );
      }
      toggle.mutate(
        { taskId: task.taskId, status: next },
        {
          onError: (e) => toast.error(getApiErrorMessage(e, '상태 변경에 실패했어요.')),
        },
      );
    },
    [toggle, toast, reduceMotion],
  );

  // 오늘 전부 완료 → 로켓 (false→true 전환에만, 초기 로드는 기록만)
  const prevAllDone = useRef<boolean | null>(null);
  useEffect(() => {
    if (planning.isLoading || !planning.data) return;
    if (prevAllDone.current !== null && !prevAllDone.current && allDone && !reduceMotion) {
      setShowRocket(true);
    }
    prevAllDone.current = allDone;
  }, [allDone, planning.isLoading, planning.data, reduceMotion]);

  // TODO(Task 14): 완료 연출(되돌리기·코인 튀김)과 실제 완료 Promise를 여기에 잇는다.
  const completeTask = useCallback(
    async (task: TaskResponse) => toggleTask(task, 'DONE'),
    [toggleTask],
  );

  const detailRef = useRef<TaskDetailSheetHandle>(null);
  const editTask = useCallback((task: TaskResponse) => {
    detailRef.current?.present(task);
  }, []);

  // 뽀모도로 집중 중이면 히어로가 그 태스크를 표시 (웹 pomodoroFocus 패리티).
  // 콜드스타트·백그라운드 복귀 정산 결과도 여기서 소비 — 홈은 탭 셸 아래 상시 마운트라 놓치지 않는다.
  // Date.now()는 렌더에서 직접 읽지 않는다 (React Compiler 캐시로 시간이 멈춰 보임) — 상태로 관리
  const [pomoNow, setPomoNow] = useState(() => Date.now());
  useEffect(
    () =>
      subscribe(() => {
        setPomoNow(Date.now());
        const settled = takePendingSettleResult();
        if (settled) {
          toast.show(`밀린 ${settled.settledSessions}세트 정산 · +${settled.coins} 코인`);
          refresh();
        }
      }),
    [toast, refresh],
  );
  const pomoSession = getSession();
  const heroFocusId =
    pomoSession && pomoSession.pausedAt == null && pomoSession.taskId
    && deriveState(pomoSession, pomoNow).phase === 'FOCUS'
      ? pomoSession.taskId
      : null;
  // 페이즈 전환은 store 이벤트가 없으므로(시간 경과) 집중 표시 중에만 가볍게 재파생
  useEffect(() => {
    if (!heroFocusId) return;
    const t = setInterval(() => setPomoNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [heroFocusId != null]); // eslint-disable-line react-hooks/exhaustive-deps

  // 탭 재진입 시 리페치 + 백그라운드 경과 세트 정산 — 정산 결과 표시는 위 구독(보류 소비)이 담당
  const { refetch: refetchPlanning } = planning;
  useFocusEffect(
    useCallback(() => {
      refetchPlanning();
      reconcile();
    }, [refetchPlanning]),
  );

  // 풀투리프레시 스피너는 수동 제스처 전용 — invalidate로 도는 백그라운드 리페치에 반응하지 않게
  const [pulling, setPulling] = useState(false);
  const { refetch: refetchAiUsage } = aiUsage;
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([refetchPlanning(), refetchAiUsage()]).finally(() => setPulling(false));
  }, [refetchPlanning, refetchAiUsage]);

  // TODO(Task 14): 본문 달력을 CalendarSheet로 옮기면 이 훅 호출도 지운다(시트가 안에서 부른다).
  const calendarImport = useCalendarImport({
    tasks: planning.data?.tasks ?? [],
    onTaskAdded: async () => (await refetchPlanning()).isSuccess,
    syncKey: planning.dataUpdatedAt,
  });

  return (
    <View style={{ flex: 1 }}>
      <HomeAppBar me={me} aiUsage={aiUsage.data} />
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={onRefresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
        contentContainerStyle={[{ padding: 16, paddingTop: 16, gap: 16, paddingBottom: 24 }, frame]}
      >
        {planning.isLoading && (
          <View style={{ paddingVertical: 48 }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
        {planning.isError && (
          <RetroCard appearance="refined" style={{ alignItems: 'center', gap: 10 }}>
            <Text style={{ color: colors.fg, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' }}>
              {getApiErrorMessage(planning.error, '할 일을 불러오지 못했어요.')}
            </Text>
            <RetroButton appearance="refined" label="다시 시도" size="sm" onPress={() => planning.refetch()} />
          </RetroCard>
        )}
        {planning.data && (
          <>
            <NowHeroCard {...heroModel(planning.data, heroFocusId, now)} onComplete={completeTask} />
            <PomodoroCard />
            <TaskListCard
              sections={planning.data.sections}
              onToggle={toggleTask}
              onPressTask={editTask}
              // TODO(Task 14): 달력 시트(calendarRef.current?.present())를 연다.
              onOpenCalendar={() => {}}
              now={now}
            />
            <MiniCalendar
              tasks={planning.data.tasks}
              importStateOf={calendarImport.importStateOf}
              onImport={calendarImport.onImport}
            />
          </>
        )}
      </ScrollView>

      {bursts.map((b) => (
        <PixelBurst
          key={b.id}
          x={b.x}
          y={b.y}
          onDone={() => setBursts((prev) => prev.filter((p) => p.id !== b.id))}
        />
      ))}
      {showRocket && <CelebrationOverlay onDone={() => setShowRocket(false)} />}

      <TaskDetailSheet ref={detailRef} />
    </View>
  );
}
