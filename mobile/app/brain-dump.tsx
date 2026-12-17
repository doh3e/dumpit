import { Stack, router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { announce } from '../src/a11y/announce';
import type { DumpSegment } from '../src/api/types';
import { useAuth } from '../src/auth/AuthContext';
import { clearDraft, readDraft, writeDraft } from '../src/brainDump/draft';
import { doneMessage, type FlowPhase } from '../src/brainDump/flow';
import { counts, insertRescued, rescueItem, type ClientItem } from '../src/brainDump/items';
import { isFreeResend, useDumpFlow, type DumpFlow, type FlowCore, type FlowError } from '../src/brainDump/useDumpFlow';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import TextLink from '../src/components/common/TextLink';
import DumpDone from '../src/components/brainDump/DumpDone';
import DumpInput from '../src/components/brainDump/DumpInput';
import DumpItemList from '../src/components/brainDump/DumpItemList';
import DumpMakeBar from '../src/components/brainDump/DumpMakeBar';
import DumpOriginalPanel from '../src/components/brainDump/DumpOriginalPanel';
import DumpProcess, { retryCopy, spokenDetail } from '../src/components/brainDump/DumpProcess';
import { useReduceMotion } from '../src/hooks/useAccessibilityFlag';
import { DUMP_SCREEN, SHELL } from '../src/layout/homeMetrics';
import { useContentFrame } from '../src/layout/useContentFrame';
import { useAiUsage } from '../src/query/hooks';
import { PLANET_SPRITES, spriteFor, type SpriteEntry } from '../src/shop/spriteRegistry';
import { AI_COSTS } from '../src/tasks/constants';
import { useTheme } from '../src/theme/useTheme';

// v1 원문 초안 저장소 한도(draft.ts MAX_RAW_TEXT_LENGTH). 넘는 글은 저장소가 거절한다.
const DRAFT_MAX_LENGTH = 3000;

const PROCESS_PHASES = new Set<FlowPhase>(['classifying', 'extracting', 'error', 'refunded', 'expired']);
const RESULT_PHASES = new Set<FlowPhase>(['result', 'confirming']);

const restoredNotice = (cleared: number) => `지난 마감 ${cleared}개를 비웠어요.`;

/** 단계 라벨 낭독에 덧붙일 한 문장. 결과·완료 단계도 라벨("정리했어요")과 한 번에 알린다. */
function announceDetail(state: FlowCore): string | null {
  if (state.phase === 'done' && state.done) return doneMessage(state.done);
  // 확정 중에도 같은 문장을 두어 만들기를 누를 때 라벨을 다시 읽지 않는다.
  if (RESULT_PHASES.has(state.phase) && state.restoredCleared > 0) return restoredNotice(state.restoredCleared);
  return spokenDetail(state);
}

const REVEAL_GAP = 4;

type ResultProps = Pick<DumpFlow, 'state' | 'setItems' | 'confirm' | 'clock'> & {
  frame: { paddingLeft: number; paddingRight: number };
  bottomInset: number;
};

/**
 * 결과(시안 B3·B3-2·B4): 목록 위에 붙는 접히는 원문 판, 항목 목록, 맨 아래 만들기 줄.
 * 항목을 펼치면 판도 펼쳐 근거를 보이고, 그 항목을 판 바로 아래로 스크롤한다.
 */
function DumpResult({ state, setItems, confirm, clock, frame, bottomInset }: ResultProps) {
  const { colors, fonts } = useTheme();
  const reduceMotion = useReduceMotion();
  const scrollRef = useRef<ScrollView>(null);
  const listRef = useRef<View>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  // reopen: 키보드가 내려가면 판을 다시 펼칠지. 키보드가 떠 있는 동안 펼친 항목도 펼침으로 센다.
  const [panel, setPanel] = useState({ open: false, keyboard: false, reopen: false });
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [seenError, setSeenError] = useState(state.error);
  const [dismissedError, setDismissedError] = useState<FlowError | null>(null);
  const { items, view } = state;
  const confirming = state.phase === 'confirming';
  const { error } = state;
  // 검증 실패가 화면의 항목을 가리키지 못하면(키 없음·모르는 키) 만들기 줄에 알린다.
  const onItem = error?.kind === 'itemInvalid' && items.some((item) => item.key === error.itemKey);
  const barErrorState = error && !onItem ? error : null;
  // 편집 칸은 이 값이 바뀔 때 초점을 옮긴다 — 다시 그릴 때마다 새 값이면 키보드·TalkBack 초점이 되돌아간다.
  const itemError = useMemo(
    () => (onItem && error && error !== dismissedError
      ? { itemKey: error.itemKey!, field: error.field, message: error.message }
      : null),
    [onItem, error, dismissedError],
  );
  const barError = barErrorState?.message ?? null;

  // 확정이 항목 검증에서 막히면 그 항목을 펼쳐 칸 아래 문구를 보인다(초점은 편집 칸이 그 칸으로 옮긴다).
  if (error !== seenError) {
    setSeenError(error);
    if (onItem) setExpandedKey(error.itemKey!);
  }

  // 항목 칸 오류는 편집 칸이 그 칸으로 초점을 옮겨 읽힌다 — 여기서도 알리면 두 번 읽힌다.
  useEffect(() => {
    if (barErrorState) announce(barErrorState.message);
  }, [barErrorState]);

  // 360×780에서 판(272)·만들기 줄·키보드를 함께 두면 목록이 한 칸도 남지 않는다 — 키보드가 뜬 동안 판을 접는다.
  // 높이만 바뀐 show가 다시 와도 처음 접기 전 상태를 덮지 않는다.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setPanel((current) => (current.keyboard ? current : { open: false, keyboard: true, reopen: current.open }));
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setPanel((current) => (current.keyboard ? { open: current.reopen, keyboard: false, reopen: false } : current));
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // 목록은 판 바로 아래에서 시작하고 판은 스크롤해도 맨 위에 붙어 있다 — 목록 안 y만큼 내리면 그 행이 판 바로 아래에 온다.
  const reveal = useCallback((row: View | null) => {
    const scroll = scrollRef.current;
    const list = listRef.current;
    if (!row || !scroll || !list) return;
    row.measureLayout(list, (_x, y) => {
      scroll.scrollTo({ y: Math.max(0, y - REVEAL_GAP), animated: !reduceMotion });
    }, () => {});
  }, [reduceMotion]);

  const expand = (key: string | null) => {
    setExpandedKey(key);
    if (key !== null) setPanel((current) => (current.keyboard ? { ...current, reopen: true } : { ...current, open: true }));
  };

  const handleChange = (key: string, update: (item: ClientItem) => ClientItem) => {
    if (itemError?.itemKey === key) setDismissedError(error);
    setItems((current) => current.map((item) => (item.key === key ? update(item) : item)));
  };

  const handleRescue = (segment: DumpSegment) => {
    if (!view) return;
    const item = rescueItem(segment, view.text, state.nextClientKey);
    if (!item) return;
    setItems((current) => insertRescued(current, item));
    setExpandedKey(item.key);
    setFocusKey(item.key);
  };

  const clearFocusKey = useCallback(() => setFocusKey(null), []);

  if (!view) return null;
  const tally = counts(items);
  return (
    <>
      <ScrollView
        ref={scrollRef}
        testID="dump-body"
        stickyHeaderIndices={[0]}
        keyboardShouldPersistTaps="handled"
        style={styles.resultScroll}
        contentContainerStyle={styles.resultBody}
      >
        <DumpOriginalPanel
          text={view.text}
          segments={view.segments ?? []}
          items={items}
          activeKey={expandedKey}
          open={panel.open}
          onToggle={() => setPanel((current) => ({ ...current, open: !current.open, reopen: !current.open }))}
          onRescue={handleRescue}
          disabled={confirming}
          style={frame}
        />
        <View ref={listRef} testID="dump-list-box" style={frame}>
          {state.phase === 'result' && state.restoredCleared > 0 ? (
            <Text style={[styles.note, { color: colors.fg, fontFamily: fonts.body }]}>{restoredNotice(state.restoredCleared)}</Text>
          ) : null}
          <Text testID="dump-list-head" style={[styles.listHead, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            {`항목 ${items.length}개`}
            <Text style={{ color: colors.sub, fontFamily: fonts.body, fontSize: 13 }}> — 만들 것만 골라요</Text>
          </Text>
          {state.truncated ? (
            <Text style={[styles.note, { color: colors.warnText, fontFamily: fonts.bodyBold }]}>할 일이 많아 20개까지만 정리했어요</Text>
          ) : null}
          <DumpItemList
            items={items}
            expandedKey={expandedKey}
            onExpand={expand}
            onChange={handleChange}
            error={itemError}
            focusKey={focusKey}
            onFocused={clearFocusKey}
            clock={clock}
            disabled={confirming}
            onReveal={reveal}
          />
        </View>
      </ScrollView>
      <DumpMakeBar
        counts={tally}
        busy={confirming}
        error={barError}
        onMake={() => { void confirm(); }}
        bottomInset={panel.keyboard ? 0 : bottomInset}
      />
    </>
  );
}

/** 브레인덤프(설계 §4·§5, 시안 dump_v1 B1·B1-2·B2·B6·B7): ＋ 명령에서 아래로부터 올라오는 쌓인 화면, 탭바 없음 */
export default function BrainDumpScreen() {
  const { me } = useAuth();
  const accountKey = me?.email ?? null;
  return (
    <AccountBrainDumpScreen
      key={accountKey ?? 'anonymous'}
      accountKey={accountKey}
      sprite={spriteFor(PLANET_SPRITES, me?.equipments?.PLANET)}
    />
  );
}

function AccountBrainDumpScreen({ accountKey, sprite }: { accountKey: string | null; sprite: SpriteEntry }) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const edge = useContentFrame(0);
  const frame = useContentFrame(DUMP_SCREEN.bodyX);
  const reduceMotion = useReduceMotion();
  const confirmDialog = useConfirm();
  const aiUsage = useAiUsage();
  const { state, start, retry, restartFresh, setItems, confirm, reset, clock } = useDumpFlow({ accountKey, announceDetail });
  const { phase } = state;
  const [text, setText] = useState('');
  const [hydrated, setHydrated] = useState(accountKey === null);
  const [quietError, setQuietError] = useState<FlowError | null>(null);
  const [freeResend, setFreeResend] = useState<{ text: string; free: boolean } | null>(null);
  const mountedRef = useRef(true);

  const sendText = phase === 'refunded' || phase === 'expired' ? state.view?.text ?? '' : text;
  // 사용량을 못 읽었으면 막지 않는다 — 한도는 서버(429)가 마지막으로 판정한다.
  const hasEnough = aiUsage.data == null || aiUsage.data.remaining >= AI_COSTS.BRAIN_DUMP;
  const canAfford = hasEnough || (freeResend?.text === sendText && freeResend.free);
  // 서버가 거절한 까닭은 글을 고치기 전까지 보인다.
  const serverNotice = phase === 'input' && state.error && state.error !== quietError
    ? state.error.message
    : phase === 'input' ? state.restoreNotice : null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 입력 칸은 비제어라 원문 초안을 읽은 뒤에 그린다 — 먼저 그리면 빈 칸이 남는다.
  useEffect(() => {
    if (!accountKey) return undefined;
    let active = true;
    readDraft(accountKey)
      .then((draft) => {
        if (active) setText(draft?.rawText ?? '');
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [accountKey]);

  // 보내는 중 표식과 같은 글은 서버가 앞선 덤프를 차감 없이 돌려준다. 표식은 보내고 답을 받을 때 바뀌므로 단계마다 다시 본다.
  useEffect(() => {
    if (hasEnough || !accountKey) return undefined;
    let active = true;
    isFreeResend(accountKey, sendText)
      .then((free) => {
        if (active) setFreeResend({ text: sendText, free });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accountKey, hasEnough, sendText, phase]);

  // 처리 중에 떠나도 흐름은 남는다: 1단계는 보내는 중 표식이, 그 뒤는 결과 임시 저장이 다시 열 때 이어 준다.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.back();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const startOver = useCallback(() => {
    setText('');
    if (accountKey) clearDraft(accountKey).catch(() => undefined);
    reset();
  }, [accountKey, reset]);

  const askStartOver = useCallback(() => {
    void confirmDialog({
      title: '새로 쏟아내기',
      body: '정리한 항목은 저장되지 않아요.',
      cancelLabel: '닫기',
      confirmLabel: '새로 쏟아내기',
      danger: true,
    }).then((ok) => {
      if (ok) startOver();
    });
  }, [confirmDialog, startOver]);

  const handleTextChange = useCallback((next: string) => {
    // 로그아웃으로 화면이 내려간 뒤 남은 입력 콜백이 지운 초안을 되살리지 않게 한다.
    if (!mountedRef.current) return;
    setText(next);
    setQuietError(state.error);
    if (accountKey && next.length <= DRAFT_MAX_LENGTH) {
      writeDraft(accountKey, next).catch(() => undefined);
    }
  }, [accountKey, state.error]);

  // 두 번 눌러도 흐름은 정리하는 중이 된 뒤의 start를 버린다.
  const handleSubmit = useCallback(async () => {
    // 다시 열어 같은 글을 보내면 보내는 중 표식의 requestId를 다시 쓴다(글 해시로 찾는다). 원문 초안이 보낸 글과
    // 다르면 새 id로 다시 차감되므로, 3,000자를 넘어 초안에 못 담던 글도 보내기 전에 보낼 글(앞뒤 공백 정리)로 남긴다.
    if (accountKey) {
      try {
        await writeDraft(accountKey, text.length > DRAFT_MAX_LENGTH ? text.trim() : text);
      } catch { /* 이 기기에 못 남겨도 보내기는 이어진다 */ }
    }
    if (mountedRef.current) void start(text);
  }, [accountKey, start, text]);

  // 처음부터 다시가 한도에 막혀 입력으로 돌아와도 그 글이 입력 칸에 있게 한다.
  const handleRestart = useCallback(() => {
    const restartText = state.view?.text ?? '';
    setText(restartText);
    void restartFresh(restartText);
  }, [restartFresh, state.view]);

  const loading = phase === 'restoring' || (phase === 'input' && !hydrated);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <View
        testID="dump-header"
        style={[
          styles.header,
          { paddingLeft: edge.paddingLeft + DUMP_SCREEN.headerLeft, paddingRight: edge.paddingRight + DUMP_SCREEN.headerRight },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
        >
          <Text style={[styles.backText, { color: colors.fg, fontFamily: fonts.chrome }]}>←</Text>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          브레인덤프
        </Text>
        {RESULT_PHASES.has(phase) ? (
          <TextLink label="새로 쏟아내기" onPress={askStartOver} disabled={phase === 'confirming'} style={styles.headerLink} />
        ) : null}
      </View>

      {loading ? (
        <Text style={[styles.loading, { color: colors.sub, fontFamily: fonts.chrome }]}>불러오는 중이에요.</Text>
      ) : null}

      {phase === 'input' && hydrated ? (
        <KeyboardAvoidingView style={styles.stage} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            testID="dump-body"
            contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 16 }]}
            keyboardShouldPersistTaps="handled"
          >
            <DumpInput
              text={text}
              onTextChange={handleTextChange}
              onSubmit={handleSubmit}
              canAfford={canAfford}
              serverNotice={serverNotice}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}

      {PROCESS_PHASES.has(phase) ? (
        <ScrollView testID="dump-body" contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 24 }]}>
          <DumpProcess
            phase={phase}
            filled={state.filled}
            warn={state.warn}
            lines={state.log}
            label={state.label}
            sprite={sprite}
            reduceMotion={reduceMotion}
            retry={phase === 'error' ? retryCopy(state) : null}
            onRetry={() => { void retry(); }}
            onRestart={handleRestart}
            keptText={state.view?.text ?? ''}
            canAfford={canAfford}
          />
        </ScrollView>
      ) : null}

      {RESULT_PHASES.has(phase) ? (
        <KeyboardAvoidingView style={styles.stage} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <DumpResult
            state={state}
            setItems={setItems}
            confirm={confirm}
            clock={clock}
            frame={frame}
            bottomInset={insets.bottom}
          />
        </KeyboardAvoidingView>
      ) : null}

      {phase === 'done' && state.done ? (
        <ScrollView testID="dump-body" contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 24 }]}>
          {/* dismissTo(POP_TO)는 이 화면을 걷어내고 아래 탭으로 돌아간다 — navigate는 이 화면 위에 탭을 하나 더 쌓는다.
              '/'는 인증 게이트 app/index.tsx와도 맞아 파라미터 없이 넘어가므로 탭 묶음 경로를 쓴다. */}
          <DumpDone
            done={state.done}
            onTasks={() => router.dismissTo({ pathname: '/(tabs)', params: { tab: 'all', at: String(Date.now()) } } as Href)}
            onIdeas={() => router.dismissTo('/(tabs)/ideas' as Href)}
            onReset={startOver}
          />
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { flex: 1 },
  header: { height: SHELL.stackHeader, flexDirection: 'row', alignItems: 'center', gap: 2 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 22, lineHeight: 26 },
  headerLink: { alignSelf: 'center' },
  title: { flex: 1, fontSize: 17, lineHeight: 24 },
  body: { paddingTop: DUMP_SCREEN.bodyTop },
  // 판(sticky)은 스크롤 영역 맨 위에 붙는다 — 본문 위 여백 4는 스크롤 영역 밖에 둔다(시안 .pc 4 + .op 2)
  resultScroll: { marginTop: DUMP_SCREEN.bodyTop },
  resultBody: { paddingBottom: 16 },
  listHead: { marginTop: 10, marginBottom: 4, fontSize: 15, lineHeight: 22 },
  note: { marginTop: 6, fontSize: 12.5, lineHeight: 18 },
  loading: { marginTop: 40, fontSize: 14, lineHeight: 22, textAlign: 'center' },
});
