import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { announce } from '../../src/a11y/announce';
import { getApiErrorMessage } from '../../src/api/client';
import type { TaskResponse, TaskStatus } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { CalendarSheet } from '../../src/components/calendar/CalendarSheet';
import Highlighter from '../../src/components/common/Highlighter';
import PixelButton from '../../src/components/common/PixelButton';
import type { PressOrigin } from '../../src/components/common/hit';
import { CelebrationOverlay } from '../../src/components/fx/CelebrationOverlay';
import { CoinPop } from '../../src/components/fx/CoinPop';
import { PixelBurst } from '../../src/components/fx/PixelBurst';
import { HomeAppBar } from '../../src/components/home/HomeAppBar';
import { NowHeroCard } from '../../src/components/home/NowHeroCard';
import { OrbitLine } from '../../src/components/home/OrbitLine';
import { TaskListCard } from '../../src/components/home/TaskListCard';
import { UndoToast } from '../../src/components/home/UndoToast';
import { useToast } from '../../src/components/common/ToastProvider';
import { TaskDetailSheet, type TaskDetailSheetHandle } from '../../src/components/task/TaskDetailSheet';
import { HomeTourOverlay } from '../../src/components/tour/HomeTourOverlay';
import { useReduceMotion } from '../../src/hooks/useAccessibilityFlag';
import { useMinuteClock } from '../../src/hooks/useMinuteClock';
import { HOME } from '../../src/layout/homeMetrics';
import { useContentFrame } from '../../src/layout/useContentFrame';
import { deriveState } from '../../src/pomodoro/engine';
import { getSession, reconcile, subscribe, takePendingSettleResult } from '../../src/pomodoro/store';
import { useAiUsage, usePlanning, usePlanningSyncKey, useToggleTask } from '../../src/query/hooks';
import { useUserSettings } from '../../src/query/routineHooks';
import { PLANET_SPRITES, spriteFor } from '../../src/shop/spriteRegistry';
import { dayTitle } from '../../src/tasks/dayTitle';
import { completesToday, heroModel, todayGroup } from '../../src/tasks/heroModel';
import { toOrbitItem } from '../../src/tasks/orbit';
import { calcCompletionCoins } from '../../src/tasks/rewards';
import { useTheme } from '../../src/theme/useTheme';
import { buildTourDemoPlanning } from '../../src/tour/demoPlanning';
import {
  advanceHomeTour,
  deferFirstVisitTour,
  finishHomeTour,
  startHomeTour,
  useTourState,
} from '../../src/tour/tourStore';

const MAX_EFFECTS = 3;
const FINISHED_DAY = '오늘 할 일을 다 끝냈어요';
const TOGGLE_FAILED = '상태 변경에 실패했어요.';

type Burst = { id: number; x: number; y: number };
type Pop = Burst & { amount: number };
type Undo = { key: number; message: string; task: TaskResponse };

/** 홈 — 설계 §4.1 고정 순서: 앱바 → 하루 제목 → 히어로 → 궤도선 → 해야 할 일(달력) → 탭 → 목록 → 오늘 끝낸 일 */
export default function HomeScreen() {
  const { colors, fonts } = useTheme();
  const { tab, at, tour } = useLocalSearchParams<{ tab?: string; at?: string; tour?: string }>();
  const frame = useContentFrame();
  const { me, refresh } = useAuth();
  const toast = useToast();
  const planning = usePlanning();
  const aiUsage = useAiUsage();
  const settings = useUserSettings();
  const { mutateAsync: toggleAsync } = useToggleTask();
  const syncKey = usePlanningSyncKey();
  const reduceMotion = useReduceMotion();
  const now = useMinuteClock();
  const tourState = useTourState();
  const scrollRef = useRef<ScrollView>(null);
  const tourParamHandled = useRef<string | null>(null);

  const [bursts, setBursts] = useState<Burst[]>([]);
  const [coinPops, setCoinPops] = useState<Pop[]>([]);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [heroFocus, setHeroFocus] = useState(0);
  const [orbitKey, setOrbitKey] = useState(0);
  const [showRocket, setShowRocket] = useState(false);
  const effectSeq = useRef(0);
  const pendingAnnounce = useRef<string | null>(null);
  const calendarRef = useRef<BottomSheetModal>(null);
  const detailRef = useRef<TaskDetailSheetHandle>(null);

  const { refetch: refetchPlanning } = planning;
  const homeReady = Boolean(planning.data) && !planning.isLoading && !planning.isError;

  // 화면 둘러보기(tour_v1): 홈 로드 완료 후에만 자동/다시 보기 실행. 로딩·오류 중에는 열지 않는다.
  useEffect(() => {
    if (planning.isError) {
      deferFirstVisitTour();
      return;
    }
    if (!homeReady) return;
    const replayKey = tour === '1' ? `tour:${at ?? ''}` : null;
    if (replayKey && tourParamHandled.current !== replayKey) {
      tourParamHandled.current = replayKey;
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
      startHomeTour();
      if (typeof router.setParams === 'function') {
        router.setParams({ tour: undefined });
      }
      return;
    }
    if (tourState.firstVisitPending && !tourState.active) {
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
      startHomeTour();
    }
  }, [homeReady, planning.isError, tour, at, tourState.firstVisitPending, tourState.active]);

  // 결정 16: 첫 로그인 빈 화면에서는 둘러보기 동안만 메모리 예시 할 일 3개를 표시(서버 저장 없음)
  const displayPlanning = useMemo(() => {
    if (!planning.data) return undefined;
    if (tourState.active && planning.data.tasks.length === 0) {
      return buildTourDemoPlanning(planning.data, now);
    }
    return planning.data;
  }, [planning.data, tourState.active, now]);

  const tasks = displayPlanning?.tasks;
  const today = useMemo(() => todayGroup(tasks, now), [tasks, now]);
  const orbitItems = useMemo(() => today.map(toOrbitItem), [today]);
  const allDone = today.length > 0 && today.every((t) => t.status === 'DONE');

  const showEffects = useCallback((origin: PressOrigin | null | undefined, amount: number, burst: boolean) => {
    if (!origin) return;
    if (burst && !reduceMotion) {
      const id = ++effectSeq.current;
      setBursts((prev) => (prev.length >= MAX_EFFECTS ? prev : [...prev, { id, ...origin }]));
    }
    if (amount) {
      const id = ++effectSeq.current;
      setCoinPops((prev) => (prev.length >= MAX_EFFECTS ? prev : [...prev, { id, ...origin, amount }]));
    }
  }, [reduceMotion]);

  // 목록 체크 — 낙관 갱신은 useToggleTask가 한다. 코인은 서버가 확정한 지급액(일일 점감 반영)으로 띄운다.
  // mutate의 호출별 콜백은 마지막 호출에만 불리므로 연달아 체크한 행마다 코인을 띄우려면 Promise를 쓴다.
  const toggleTask = useCallback((task: TaskResponse, next: TaskStatus, pos?: PressOrigin) => {
    const finishes = next === 'DONE' && completesToday(tasks, task.taskId, now);
    if (next === 'DONE') showEffects(pos, 0, true);
    toggleAsync({ taskId: task.taskId, status: next }).then(
      (res) => {
        showEffects(pos, next === 'DONE' ? (res?.coinsGranted ?? calcCompletionCoins(task)) : -task.coinsGranted, false);
        if (finishes) announce(FINISHED_DAY);
      },
      (e) => toast.error(getApiErrorMessage(e, TOGGLE_FAILED)),
    );
  }, [tasks, now, showEffects, toggleAsync, toast]);

  // 히어로 완료 — 다시 불러오기가 끝난 뒤 풀어야 히어로의 550ms 체크 연출 동안 끝낸 일이 미완료로 되돌아 보이지 않는다(웹 toggleStatus).
  // 실패는 알리고 다시 던진다(히어로가 바로 놓는다).
  const completeFromHero = useCallback(async (task: TaskResponse, origin: PressOrigin | null) => {
    const finishes = completesToday(tasks, task.taskId, now);
    let res: TaskResponse;
    try {
      res = await toggleAsync({ taskId: task.taskId, status: 'DONE' });
    } catch (e) {
      toast.error(getApiErrorMessage(e, TOGGLE_FAILED));
      throw e;
    }
    const coins = res?.coinsGranted ?? calcCompletionCoins(task);
    showEffects(origin, coins, true);
    // 토글 onSettled의 무효화가 이미 불러오는 중이면 새로 요청하지 않고 그 요청을 기다린다
    await refetchPlanning({ cancelRefetch: false });
    const message = `"${task.title}" 완료`;
    // 완주 문구를 따로 알리면 히어로의 초점 이동 발화와 겹친다 — 한 번에 알린다(onHeroReleased)
    pendingAnnounce.current = finishes ? `${message}. ${FINISHED_DAY}` : message;
    effectSeq.current += 1;
    setUndo({ key: effectSeq.current, message, task: { ...task, ...res, status: 'DONE', coinsGranted: coins } });
  }, [tasks, now, toggleAsync, toast, showEffects, refetchPlanning]);

  // 히어로가 체크를 놓고(완주면 초점을 글자로 옮긴 뒤) 부른다 — 초점 이동 발화가 알림을 끊지 않게 그 뒤에 알린다
  const onHeroReleased = useCallback(() => {
    const text = pendingAnnounce.current;
    pendingAnnounce.current = null;
    if (text) announce(text);
  }, []);

  const undoComplete = useCallback((snapshot: TaskResponse, origin: PressOrigin | null) => {
    // 그사이 목록에서 이미 체크를 풀었으면 되돌릴 것이 없다 — PATCH·음수 코인 없이 알림만 닫는다(웹 handleUndo)
    const current = tasks?.find((t) => t.taskId === snapshot.taskId);
    if (current && current.status !== 'DONE') {
      setHeroFocus((n) => n + 1);
      return;
    }
    toggleAsync({ taskId: snapshot.taskId, status: 'TODO' })
      .then(() => {
        if (snapshot.coinsGranted > 0) showEffects(origin, -snapshot.coinsGranted, false);
        return refetchPlanning({ cancelRefetch: false });
      })
      .catch((e) => toast.error(getApiErrorMessage(e, TOGGLE_FAILED)))
      .finally(() => setHeroFocus((n) => n + 1));
  }, [tasks, toggleAsync, showEffects, refetchPlanning, toast]);

  const editTask = useCallback((task: TaskResponse) => {
    detailRef.current?.present(task);
  }, []);
  const openCalendar = useCallback(() => {
    calendarRef.current?.present();
  }, []);

  // 오늘 전부 완료 → 로켓 (false→true 전환에만, 초기 로드는 기록만)
  const prevAllDone = useRef<boolean | null>(null);
  useEffect(() => {
    if (planning.isLoading || !planning.data || tourState.active) return;
    if (prevAllDone.current !== null && !prevAllDone.current && allDone && !reduceMotion) {
      setShowRocket(true);
    }
    prevAllDone.current = allDone;
  }, [allDone, planning.isLoading, planning.data, reduceMotion, tourState.active]);

  // 뽀모도로 집중 중이면 히어로가 그 태스크를 표시 (웹 pomodoroFocus 패리티).
  // 콜드스타트·백그라운드 복귀 정산 결과도 여기서 소비 — 홈은 탭 셸 아래 상시 마운트라 놓치지 않는다.
  // 세션·시각은 렌더에서 직접 읽지 않는다(React Compiler 캐시로 멈춰 보인다) — 상태로 둔다.
  const [pomo, setPomo] = useState(() => ({ session: getSession(), at: Date.now() }));
  useEffect(
    () =>
      subscribe(() => {
        setPomo({ session: getSession(), at: Date.now() });
        const settled = takePendingSettleResult();
        if (settled) {
          toast.show(`밀린 ${settled.settledSessions}세트 정산 · +${settled.coins} 코인`);
          refresh();
        }
      }),
    [toast, refresh],
  );
  const { session } = pomo;
  const focusTaskId =
    session && session.pausedAt == null && session.taskId && deriveState(session, pomo.at).phase === 'FOCUS'
      ? session.taskId
      : null;
  // 페이즈 전환은 store 이벤트가 없으므로(시간 경과) 집중 표시 중에만 가볍게 재파생
  const focusing = focusTaskId != null;
  useEffect(() => {
    if (!focusing) return;
    const t = setInterval(() => setPomo({ session: getSession(), at: Date.now() }), 15_000);
    return () => clearInterval(t);
  }, [focusing]);

  // 탭 재진입 시 리페치 + 백그라운드 경과 세트 정산 — 정산 결과 표시는 위 구독(보류 소비)이 담당
  useFocusEffect(
    useCallback(() => {
      refetchPlanning();
      reconcile();
      // 말풍선의 바깥 누름 층은 앱바·탭바를 덮지 않는다 — 탭을 옮기거나 화면을 떠나면 궤도선을 새로 그려 말풍선을 닫는다
      return () => setOrbitKey((k) => k + 1);
    }, [refetchPlanning]),
  );

  // 풀투리프레시 스피너는 수동 제스처 전용 — invalidate로 도는 백그라운드 리페치에 반응하지 않게
  const [pulling, setPulling] = useState(false);
  const { refetch: refetchAiUsage } = aiUsage;
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([refetchPlanning(), refetchAiUsage()])
      .then(([result]) => {
        // 실패해도 있던 목록은 그대로 보이므로 따로 알린다(웹 fetchTasks). 처음 실패는 본문 문구가 알린다.
        // 모바일 API 계층·쿼리 캐시는 토스트를 띄우지 않으므로 여기 한 번만이다.
        if (result.isError && result.data !== undefined) toast.error('목록을 새로 불러오지 못했어요');
      })
      .finally(() => setPulling(false));
  }, [refetchPlanning, refetchAiUsage, toast]);

  const hero = displayPlanning ? heroModel(displayPlanning, focusTaskId, now) : null;
  const undoFromHero = undo
    ? () => {
      undoComplete(undo.task, null);
      setUndo(null);
    }
    : undefined;

  return (
    <View style={styles.root}>
      <HomeAppBar me={me} aiUsage={aiUsage.data} />
      <ScrollView
        ref={scrollRef}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={onRefresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
        contentContainerStyle={[styles.content, frame]}
      >
        {displayPlanning && hero ? (
          <>
            <View style={styles.dayTitle}>
              <Highlighter
                testID="home-day-title"
                text={dayTitle(displayPlanning.tasks, now)}
                fontFamily={fonts.dayTitle}
                fontSize={16}
                lineHeight={HOME.dayTitleLine}
                color={colors.fg}
              />
            </View>
            <NowHeroCard
              {...hero}
              onComplete={completeFromHero}
              onReleased={onHeroReleased}
              focusRequest={heroFocus}
              onUndo={undoFromHero}
            />
            {/* 콘텐츠의 직접 자식이어야 한다 — 말풍선이 열리면 zIndex로 뒤 형제(목록)를 덮는데 zIndex는 형제 사이에서만 먹는다 */}
            <OrbitLine
              key={orbitKey}
              startHour={settings.data?.routineStartHour}
              endHour={settings.data?.routineEndHour}
              now={now}
              items={orbitItems}
              planet={spriteFor(PLANET_SPRITES, me?.equipments?.PLANET)}
              hotId={hero.state === 'task' && hero.task ? hero.task.taskId : null}
            />
            <TaskListCard
              sections={displayPlanning.sections}
              onToggle={toggleTask}
              onPressTask={editTask}
              onOpenCalendar={openCalendar}
              now={now}
              initialTab={tab}
              initialTabKey={at}
            />
          </>
        ) : planning.isError ? (
          <View style={styles.failed}>
            <Text style={[styles.failedText, { fontFamily: fonts.body, color: colors.sub }]}>
              {getApiErrorMessage(planning.error, '할 일을 불러오지 못했어요.')}
            </Text>
            <PixelButton label="다시 시도" onPress={() => refetchPlanning()} />
          </View>
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accentFill} />
          </View>
        )}
      </ScrollView>

      {undo ? (
        <UndoToast
          key={undo.key}
          live={false}
          message={undo.message}
          onUndo={(origin) => undoComplete(undo.task, origin)}
          onClose={() => setUndo(null)}
        />
      ) : null}
      {coinPops.map((pop) => (
        <CoinPop
          key={pop.id}
          x={pop.x}
          y={pop.y}
          amount={pop.amount}
          onDone={() => setCoinPops((prev) => prev.filter((p) => p.id !== pop.id))}
        />
      ))}
      {bursts.map((b) => (
        <PixelBurst
          key={b.id}
          x={b.x}
          y={b.y}
          onDone={() => setBursts((prev) => prev.filter((p) => p.id !== b.id))}
        />
      ))}
      {showRocket && <CelebrationOverlay onDone={() => setShowRocket(false)} />}

      {/* 가져오기 잠금이 시트 본문에 산다 — 불러오기 상태와 무관하게 늘 붙여 둔다(언마운트되면 중복 방지가 풀린다) */}
      <CalendarSheet
        ref={calendarRef}
        tasks={planning.data?.tasks ?? NO_TASKS}
        onTaskAdded={async () => (await refetchPlanning()).isSuccess}
        syncKey={syncKey}
      />
      <TaskDetailSheet ref={detailRef} />
      <HomeTourOverlay
        visible={tourState.active}
        step={tourState.step}
        onNext={advanceHomeTour}
        onSkip={finishHomeTour}
      />
    </View>
  );
}

const NO_TASKS: TaskResponse[] = [];

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingTop: HOME.contentPadTop, paddingBottom: 24 },
  dayTitle: { marginBottom: HOME.dayTitleGap },
  loading: { paddingVertical: 48 },
  failed: { paddingVertical: 24, rowGap: 12 },
  failedText: { fontSize: 13, lineHeight: 19 },
});
