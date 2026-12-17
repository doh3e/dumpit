import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type GestureResponderEvent,
} from 'react-native';
import type { TaskResponse } from '../../api/types';
import { useReduceMotion } from '../../hooks/useAccessibilityFlag';
import { HOME } from '../../layout/homeMetrics';
import type { HeroModel } from '../../tasks/heroModel';
import { useTheme } from '../../theme/useTheme';
import { pressOrigin, type PressOrigin } from '../common/hit';
import PixelArt from '../common/PixelArt';
import { BigCheckButton } from '../common/PixelCheckbox';
import PixelFrame from '../common/PixelFrame';

const CHECK_HOLD_MS = 550;
const UNDO_ACTIONS: AccessibilityActionInfo[] = [{ name: 'undo', label: '되돌리기' }];

type Props = HeroModel & {
  onComplete: (task: TaskResponse, origin: PressOrigin | null) => Promise<unknown>;
  /** 완료를 누른 뒤 체크를 놓을 때(초점을 옮겼다면 그 뒤) 한 번 부른다. 완료 알림은 여기서 해야 초점 이동 발화에 끊기지 않는다 */
  onReleased?: () => void;
  /** 값이 바뀔 때마다 체크 버튼(없거나 비활성이면 글자 묶음)으로 TalkBack 초점을 옮긴다 — 되돌리기 뒤 */
  focusRequest?: number;
  /**
   * 되돌리기 알림이 떠 있는 동안만 준다. 글자 묶음의 접근성 동작 "되돌리기"가 부른다 —
   * TalkBack으로는 알림까지 가려면 목록 행을 모두 지나야 한다.
   */
  onUndo?: () => void;
};
type Held = { task: TaskResponse; dueText: string | null; overdue: boolean; description: string | null };

/** "지금 할 일" 히어로 — 홈에서 테두리를 두른 유일한 상자. 웹 NowHeroCard.jsx와 같은 흐름이다. */
export function NowHeroCard({
  state, task, dueText, overdue, description, nextText, onComplete, onReleased, focusRequest, onUndo,
}: Props) {
  const { colors, fonts } = useTheme();
  const reduceMotion = useReduceMotion();
  const textRef = useRef<View>(null);
  const checkRef = useRef<View>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReleasedRef = useRef(onReleased);
  const handledReleaseRef = useRef(0);
  const handledFocusRef = useRef(focusRequest);
  // 끝내는 동안은 누른 순간의 할 일을 붙잡는다 — 낙관 갱신이 먼저 다음 일로 바꿔도 체크 연출이 끝날 때까지 넘기지 않는다(웹 F25).
  const [held, setHeld] = useState<Held | null>(null);
  // 놓을 때마다 오른다. 바로 거부되면 붙잡기·놓기가 한 번에 그려져 held가 바뀌지 않으므로 놓음은 따로 센다.
  const [released, setReleased] = useState(0);

  useEffect(() => {
    onReleasedRef.current = onReleased;
  }, [onReleased]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const view = held ?? { task: state === 'task' ? task : null, dueText, overdue, description };
  const shown = view.task;
  const viewState = shown ? 'task' : state === 'done' ? 'done' : 'empty';
  const checking = held !== null;

  // 체크 버튼이 완주 그림으로 바뀌면 TalkBack 초점이 갈 곳을 잃으므로 글자 묶음으로 옮긴다.
  // 이 히어로의 체크로 끝낸 경우만(그때 초점이 히어로 안에 있었다) — 목록 등 다른 곳에서 끝내 완주가 되면 초점을 빼앗지 않는다.
  useEffect(() => {
    if (released === handledReleaseRef.current) return;
    handledReleaseRef.current = released;
    if (viewState !== 'task' && textRef.current) AccessibilityInfo.sendAccessibilityEvent(textRef.current, 'focus');
    onReleasedRef.current?.();
  }, [released, viewState]);

  useEffect(() => {
    if (!focusRequest || handledFocusRef.current === focusRequest) return;
    handledFocusRef.current = focusRequest;
    const target = viewState === 'task' ? checkRef.current : textRef.current;
    if (target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
  }, [focusRequest, viewState]);

  async function handleComplete(event: GestureResponderEvent) {
    if (busyRef.current || !shown) return;
    busyRef.current = true;
    const current = shown;
    setHeld({ task: current, dueText: view.dueText, overdue: view.overdue, description: view.description });

    let completed = true;
    try {
      await onComplete(current, pressOrigin(event));
    } catch {
      completed = false;
    }
    if (!mountedRef.current) return;

    const release = () => {
      timerRef.current = null;
      busyRef.current = false;
      setHeld(null);
      setReleased((n) => n + 1);
    };
    if (!completed || reduceMotion) release();
    else timerRef.current = setTimeout(release, CHECK_HOLD_MS);
  }

  const title = shown ? shown.title : viewState === 'done' ? '오늘 할 일을 다 끝냈어요' : '지금 할 일이 없어요';
  const dueLine = shown && view.dueText ? (view.overdue ? `${view.dueText} 마감 지남` : `${view.dueText} 마감`) : null;
  const subLine = shown ? view.description : nextText || null;
  const groupLabel = ['지금 할 일', title, dueLine, subLine].filter(Boolean).join(', ');
  const onAction = onUndo
    ? (event: AccessibilityActionEvent) => { if (event.nativeEvent.actionName === 'undo') onUndo(); }
    : undefined;

  return (
    <PixelFrame testID="home-hero" color={colors.pxLine} style={[styles.box, { backgroundColor: colors.card }]}>
      <View
        ref={textRef}
        accessible
        accessibilityLabel={groupLabel}
        accessibilityActions={onUndo ? UNDO_ACTIONS : undefined}
        onAccessibilityAction={onAction}
        style={styles.text}
      >
        <Text style={[styles.label, { fontFamily: fonts.displayBold, color: colors.accentText }]}>지금 할 일</Text>
        <Text
          numberOfLines={2}
          style={[styles.title, { fontFamily: fonts.displayBold, color: checking ? colors.sub : colors.fg }, checking && styles.struck]}
        >
          {title}
        </Text>
        {dueLine ? (
          <Text style={[styles.due, { fontFamily: fonts.chrome, color: view.overdue ? colors.dangerText : colors.warnText }]}>
            {dueLine}
          </Text>
        ) : null}
        {subLine ? (
          <Text numberOfLines={1} style={[styles.desc, { fontFamily: fonts.body, color: colors.sub }]}>{subLine}</Text>
        ) : null}
      </View>
      <View style={styles.side}>
        {viewState === 'done' ? (
          <PixelArt name="finish" scale={2} />
        ) : (
          <BigCheckButton
            ref={checkRef}
            box={44}
            label={shown?.title}
            done={checking}
            disabled={!shown}
            onPress={handleComplete}
          />
        )}
      </View>
    </PixelFrame>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    columnGap: 8,
    paddingTop: HOME.heroPad,
    paddingRight: HOME.heroPad,
    paddingBottom: HOME.heroPad,
    paddingLeft: HOME.heroPad,
  },
  text: { flex: 1, minWidth: 0 },
  label: { fontSize: 12.5, lineHeight: HOME.heroLabelLine },
  title: { fontSize: 20, lineHeight: HOME.heroTitleLine, marginTop: HOME.heroGap },
  due: { fontSize: 14, lineHeight: HOME.heroDueLine, marginTop: HOME.heroGap },
  desc: { fontSize: 12.5, lineHeight: HOME.heroDescLine, marginTop: HOME.heroGap },
  side: { justifyContent: 'center', alignItems: 'center', gap: 8 },
  struck: { textDecorationLine: 'line-through' },
});
