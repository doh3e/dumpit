import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const HELP_SEEN_KEY = 'dumpit_help_seen';

export type TourStepKey = 'hero' | 'orbit' | 'tasks' | 'fab' | 'tabs';

export type TourStep = {
  key: TourStepKey;
  title: string;
  body: string;
};

export const APP_TOUR_STEPS: readonly TourStep[] = [
  {
    key: 'hero',
    title: '지금 할 일',
    body: '먼저 할 일 하나가 여기 와요. 큰 체크를 누르면 끝나고 코인이 쌓여요.',
  },
  {
    key: 'orbit',
    title: '오늘의 궤도',
    body: '행성은 지금 시각, 점은 오늘 할 일의 마감 시각이에요.',
  },
  {
    key: 'tasks',
    title: '해야 할 일',
    body: '오늘·내일·일주일·언젠가 탭으로 나뉘어요. 달력은 오른쪽 아이콘으로 열어요.',
  },
  {
    key: 'fab',
    title: '＋ 버튼',
    body: '태스크 추가·브레인덤프·뽀모도로를 여기서 열어요.',
  },
  {
    key: 'tabs',
    title: '아래 탭',
    body: '루틴·아이디어·MY는 아래 탭으로 옮겨 가요.',
  },
];

export type TourState = {
  /** 화면 둘러보기 오버레이 활성 여부 */
  active: boolean;
  /** 현재 단계 인덱스 (0..4) */
  step: number;
  /** 최초 실행 체크에서 아직 미시청으로 판정돼 홈 로드 완료를 기다리는 중 */
  firstVisitPending: boolean;
  /** 최초 실행 AsyncStorage 조회가 진행 중(업데이트 공지 팝업 선노출 방지) */
  checkingFirstVisit: boolean;
};

type Listener = () => void;

let state: TourState = {
  active: false,
  step: 0,
  firstVisitPending: false,
  checkingFirstVisit: false,
};

const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) fn();
}

function setState(patch: Partial<TourState>): void {
  state = { ...state, ...patch };
  emit();
}

export function getTourState(): TourState {
  return state;
}

export function subscribeTour(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTourState(): TourState {
  return useSyncExternalStore(subscribeTour, getTourState, getTourState);
}

/** 둘러보기 체크 중이거나 실행 대기/진행 중이면 업데이트 공지 팝업을 보류한다 */
export function isNoticePopupSuppressed(s: TourState = state): boolean {
  return s.active || s.firstVisitPending || s.checkingFirstVisit;
}

export function beginFirstVisitTourCheck(): void {
  setState({ checkingFirstVisit: true });
}

export function resolveFirstVisitTourCheck(shouldShow: boolean): void {
  setState({
    checkingFirstVisit: false,
    firstVisitPending: shouldShow,
  });
}

export function startHomeTour(): void {
  setState({
    active: true,
    step: 0,
    firstVisitPending: false,
    checkingFirstVisit: false,
  });
}

export function advanceHomeTour(): void {
  if (!state.active) return;
  if (state.step + 1 >= APP_TOUR_STEPS.length) {
    finishHomeTour();
    return;
  }
  setState({ step: state.step + 1 });
}

export function finishHomeTour(): void {
  setState({
    active: false,
    step: 0,
    firstVisitPending: false,
    checkingFirstVisit: false,
  });
  AsyncStorage.setItem(HELP_SEEN_KEY, '1').catch(() => {});
}

/** 홈이 에러 상태여서 둘러보기를 띄울 수 없을 때 대기 플래그만 내리고 다음 방문으로 미룬다 */
export function deferFirstVisitTour(): void {
  if (!state.firstVisitPending) return;
  setState({ firstVisitPending: false, checkingFirstVisit: false });
}

export function resetTourStoreForTest(): void {
  state = {
    active: false,
    step: 0,
    firstVisitPending: false,
    checkingFirstVisit: false,
  };
  emit();
}
