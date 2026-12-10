import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/auth/AuthContext';
import { readDraft, writeDraft } from '../src/brainDump/draft';
import type { FlowPhase } from '../src/brainDump/flow';
import { isFreeResend, useDumpFlow, type FlowError } from '../src/brainDump/useDumpFlow';
import DumpInput from '../src/components/brainDump/DumpInput';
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
  const aiUsage = useAiUsage();
  const { state, start, retry, restartFresh } = useDumpFlow({ accountKey, announceDetail: spokenDetail });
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
  const serverNotice = phase === 'input' && state.error && state.error !== quietError ? state.error.message : null;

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

  const handleTextChange = useCallback((next: string) => {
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { flex: 1 },
  header: { height: SHELL.stackHeader, flexDirection: 'row', alignItems: 'center', gap: 2 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 22, lineHeight: 26 },
  title: { flex: 1, fontSize: 17, lineHeight: 24 },
  body: { paddingTop: DUMP_SCREEN.bodyTop },
  loading: { marginTop: 40, fontSize: 14, lineHeight: 22, textAlign: 'center' },
});
