import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Fragment, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { convertIdeaToTask, deleteIdea, fetchIdeas, setIdeaSticker } from '../src/api/ideas';
import type { IdeaResponse } from '../src/api/types';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import { MIN_TOUCH } from '../src/components/common/hit';
import { MarkdownView } from '../src/components/common/MarkdownView';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { PixelIcon } from '../src/components/common/PixelIcon';
import PixelMark from '../src/components/common/PixelMark';
import { PixelSheet } from '../src/components/common/PixelSheet';
import { useToast } from '../src/components/common/ToastProvider';
import { AppBackground } from '../src/components/shell/AppBackground';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { StickerPicker } from '../src/components/task/StickerPicker';
import { useContentFrame } from '../src/layout/useContentFrame';
import { invalidateAfterAi, useAiUsage } from '../src/query/hooks';
import { keys } from '../src/query/keys';
import { AI_COSTS, getCategory } from '../src/tasks/constants';
import { parseDate } from '../src/tasks/dates';
import { SpriteImage } from '../src/components/shop/SpriteImage';
import { STICKER_SPRITES } from '../src/tasks/stickers';
import { useTheme } from '../src/theme/useTheme';

function formatUpdated(iso: string | null | undefined): string | null {
  const d = parseDate(iso);
  if (!d) return null;
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 아이디어 읽기 화면(idea_v2) — 점선 구획 + 머리 단일 '편집' + 하단 한 줄 동작(태스크로 전환 · 스티커 · 삭제).
 */
export default function IdeaViewScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const { ideaId } = useLocalSearchParams<{ ideaId?: string }>();
  const ideas = useQuery({ queryKey: keys.ideas, queryFn: fetchIdeas });
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const aiUsage = useAiUsage();
  const remaining = aiUsage.data?.remaining ?? Infinity;
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState(false);
  const confirmingConversion = useRef(false);
  const stickerSheet = useRef<BottomSheetModal>(null);

  const idea = useMemo(
    () => ideas.data?.find((i) => i.ideaId === ideaId) ?? null,
    [ideas.data, ideaId],
  );
  const children: IdeaResponse[] = useMemo(
    () => (idea ? (ideas.data ?? []).filter((i) => i.parentIdeaId === idea.ideaId) : []),
    [ideas.data, idea],
  );
  const parent = useMemo(
    () => (idea?.parentIdeaId ? ideas.data?.find((i) => i.ideaId === idea.parentIdeaId) ?? null : null),
    [ideas.data, idea],
  );

  if (!idea) {
    return (
      <View style={styles.screen}>
        <AppBackground />
        <ScreenHeader title="아이디어" />
        <View style={styles.centered}>
          {ideas.isLoading || ideas.isFetching ? (
            <ActivityIndicator color={colors.accent} />
          ) : ideas.isError ? (
            <>
              <Text style={[styles.notFound, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                아이디어를 불러오지 못했어요.
              </Text>
              <PixelButton label="다시 시도" secondary onPress={() => { void ideas.refetch(); }} />
            </>
          ) : (
            <>
              <Text style={[styles.notFound, { color: colors.sub, fontFamily: fonts.body }]}>
                아이디어를 찾지 못했어요.
              </Text>
              <PixelButton label="돌아가기" secondary onPress={() => router.back()} />
            </>
          )}
        </View>
      </View>
    );
  }

  const sticker = idea.stickerCode ? STICKER_SPRITES[idea.stickerCode] : null;
  const category = idea.category ? getCategory(idea.category) : null;
  const updatedLabel = formatUpdated(idea.updatedAt);
  const hasChildren = children.length > 0;

  const confirmConvert = async () => {
    if (idea.convertedTaskId || busy || confirmingConversion.current || remaining < AI_COSTS.IDEA_CONVERT) return;
    confirmingConversion.current = true;
    const ok = await confirm({
      title: '태스크로 전환',
      body: `AI ${AI_COSTS.IDEA_CONVERT}점을 사용해 태스크로 전환해요.\n아이디어는 남아 있어요.`,
      cancelLabel: '취소',
      confirmLabel: '전환',
    });
    confirmingConversion.current = false;
    if (!ok) return;
    setConverting(true);
    setBusy(true);
    try {
      await convertIdeaToTask(idea.ideaId);
      invalidateAfterAi(qc);
      await qc.invalidateQueries({ queryKey: keys.ideas });
      qc.invalidateQueries({ queryKey: keys.planning });
      toast.show('태스크로 전환했어요');
    } catch (e) {
      toast.error(getApiErrorMessage(e, '전환에 실패했어요.'));
    } finally {
      setConverting(false);
      setBusy(false);
    }
  };

  const applySticker = async (code: string | null) => {
    if (busy) return;
    setBusy(true);
    try {
      await setIdeaSticker(idea.ideaId, code);
      qc.invalidateQueries({ queryKey: keys.ideas });
      stickerSheet.current?.dismiss();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '스티커를 바꾸지 못했어요.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (hasChildren || busy) return;
    const ok = await confirm({
      title: '아이디어 삭제',
      body: '이 아이디어를 삭제할까요?',
      cancelLabel: '취소',
      confirmLabel: '삭제',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteIdea(idea.ideaId);
      qc.invalidateQueries({ queryKey: keys.ideas });
      router.replace('/ideas' as Href);
    } catch (e) {
      toast.error(getApiErrorMessage(e, '삭제하지 못했어요.'));
      setBusy(false);
    }
  };

  const convertDisabled = busy || remaining < AI_COSTS.IDEA_CONVERT;

  return (
    <View style={styles.screen}>
      <AppBackground />
      <ScreenHeader
        title="아이디어"
        right={
          <Pressable
            onPress={() => router.push({ pathname: '/idea-edit', params: { ideaId: idea.ideaId } } as never)}
            accessibilityRole="button"
            accessibilityLabel="편집"
            style={({ pressed }) => [
              styles.headerBtn,
              { backgroundColor: pressed ? colors.chip : 'transparent' },
            ]}
          >
            <Text style={[styles.headerBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              편집
            </Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}>
        <View style={styles.section}>
          <View style={styles.metaRow}>
            {category ? (
              <View style={styles.catInline}>
                <PixelIcon name={category.icon} size={14} />
                <Text style={[styles.metaText, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  {category.label}
                </Text>
              </View>
            ) : null}
            {idea.pinned ? (
              <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
                  고정
                </Text>
              </View>
            ) : null}
            {updatedLabel ? (
              <Text style={[styles.metaText, { color: colors.sub, fontFamily: fonts.chrome }]}>
                {updatedLabel}
              </Text>
            ) : null}
          </View>

          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              {idea.title}
            </Text>
            {sticker ? <SpriteImage sprite={sticker} size={32} /> : null}
          </View>

          {parent ? (
            <Pressable
              onPress={() => router.push({ pathname: '/idea-view', params: { ideaId: parent.ideaId } } as never)}
              accessibilityRole="button"
              accessibilityLabel={`상위 아이디어 ${parent.title} 열기`}
              style={({ pressed }) => [
                styles.parentLink,
                { backgroundColor: pressed ? colors.chip : 'transparent' },
              ]}
            >
              <Text numberOfLines={1} style={[styles.parentText, { color: colors.sub, fontFamily: fonts.body }]}>
                상위 · {parent.title}
              </Text>
              <PixelMark name="chevron" size={12} color={colors.sub} rotate={270} />
            </Pressable>
          ) : null}
        </View>

        <PixelDots />

        <View style={styles.section}>
          {idea.content?.trim() ? (
            <MarkdownView>{idea.content}</MarkdownView>
          ) : (
            <Text style={[styles.emptyContent, { color: colors.sub, fontFamily: fonts.body }]}>
              내용이 없어요.
            </Text>
          )}
        </View>

        <PixelDots />

        <View style={styles.section}>
          <View style={styles.childHeader}>
            <Text style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              하위 아이디어{children.length > 0 ? ` ${children.length}` : ''}
            </Text>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/idea-edit', params: { parentIdeaId: idea.ideaId } } as never)
              }
              accessibilityRole="button"
              accessibilityLabel="하위 아이디어 추가"
              style={({ pressed }) => [
                styles.textBtn,
                { backgroundColor: pressed ? colors.chip : 'transparent' },
              ]}
            >
              <Text style={[styles.textBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                + 하위 아이디어
              </Text>
            </Pressable>
          </View>

          {children.length === 0 ? (
            <Text style={[styles.emptyContent, { color: colors.sub, fontFamily: fonts.body }]}>
              연결된 하위 아이디어가 없어요.
            </Text>
          ) : (
            <View>
              {children.map((child, idx) => {
                const childCategory = child.category ? getCategory(child.category) : null;
                return (
                  <Fragment key={child.ideaId}>
                    {idx > 0 ? <PixelDots /> : null}
                    <Pressable
                      onPress={() => router.push({ pathname: '/idea-view', params: { ideaId: child.ideaId } } as never)}
                      accessibilityRole="button"
                      accessibilityLabel={`${child.title} 열기`}
                      style={({ pressed }) => [
                        styles.childRow,
                        { backgroundColor: pressed ? colors.chip : 'transparent' },
                      ]}
                    >
                      {childCategory ? <PixelIcon name={childCategory.icon} size={16} /> : null}
                      <Text numberOfLines={1} style={[styles.childTitle, { color: colors.fg, fontFamily: fonts.body }]}>
                        {child.title}
                      </Text>
                      {child.pinned ? (
                        <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                          <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
                            고정
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  </Fragment>
                );
              })}
            </View>
          )}
        </View>

        <PixelDots />

        {/* 결정 1: 보기 아래 한 줄 동작 모음(태스크로 전환 · 스티커 · 삭제) */}
        <View style={styles.actionBlock}>
          <View style={styles.actionRow}>
            {idea.convertedTaskId ? (
              <View style={styles.convertedWrap}>
                <Text style={[styles.convertedText, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  ✓ 태스크 전환됨
                </Text>
              </View>
            ) : (
              <View>
                <Pressable
                  onPress={convertDisabled ? undefined : () => { void confirmConvert(); }}
                  disabled={convertDisabled}
                  accessibilityRole="button"
                  accessibilityLabel={converting ? '전환 중' : '태스크로 전환'}
                  accessibilityHint={`AI ${AI_COSTS.IDEA_CONVERT}점 사용`}
                  accessibilityState={{ disabled: convertDisabled, busy: converting }}
                  style={({ pressed }) => [
                    styles.actionBtn, styles.convertBtn,
                    { backgroundColor: pressed ? colors.chip : 'transparent', opacity: convertDisabled && !converting ? 0.45 : 1 },
                  ]}
                >
                  {converting && <ActivityIndicator size="small" color={colors.accentText} />}
                  <Text style={[styles.actionLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                    {converting ? '전환 중' : '태스크로 전환'}
                  </Text>
                </Pressable>
                <Text style={[styles.cost, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  AI {AI_COSTS.IDEA_CONVERT}점 사용
                </Text>
              </View>
            )}

            <Pressable
              onPress={busy ? undefined : () => stickerSheet.current?.present()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="스티커"
              accessibilityState={{ disabled: busy }}
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: pressed && !busy ? colors.chip : 'transparent', opacity: busy ? 0.45 : 1 },
              ]}
            >
              <Text style={[styles.actionLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                스티커
              </Text>
            </Pressable>

            <Pressable
              onPress={hasChildren || busy ? undefined : () => { void confirmDelete(); }}
              disabled={hasChildren || busy}
              accessibilityRole="button"
              accessibilityLabel="삭제"
              accessibilityState={{ disabled: hasChildren || busy }}
              style={({ pressed }) => [
                styles.actionBtn,
                {
                  backgroundColor: pressed && !hasChildren && !busy ? colors.chip : 'transparent',
                  opacity: hasChildren || busy ? 0.45 : 1,
                },
              ]}
            >
              <Text style={[styles.actionLabel, { color: colors.dangerText, fontFamily: fonts.displayBold }]}>
                삭제
              </Text>
            </Pressable>
          </View>
          {hasChildren ? (
            <Text style={[styles.deleteHint, { color: colors.sub, fontFamily: fonts.body }]}>
              하위 아이디어가 있으면 삭제할 수 없어요.
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <PixelSheet
        ref={stickerSheet}
        title="스티커"
        closeLabel="스티커 닫기"
        maxHeightRatio={0.62}
        contentPad={20}
      >
        <StickerPicker current={idea.stickerCode} onSelect={(code) => { void applySticker(code); }} disabled={busy} />
      </PixelSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  notFound: { fontSize: 14, textAlign: 'center' },
  headerBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  headerBtnLabel: { fontSize: 14, lineHeight: 20 },
  body: { padding: 16, gap: 14 },
  section: { gap: 10 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  catInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, lineHeight: 16 },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 0 },
  tagText: { fontSize: 12, lineHeight: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 18, lineHeight: 26, flex: 1, flexShrink: 1 },
  parentLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH,
    alignSelf: 'flex-start',
    paddingHorizontal: 2,
    borderRadius: 0,
  },
  parentText: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  sectionTitle: { fontSize: 15, lineHeight: 22 },
  childHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
  },
  textBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  textBtnLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  emptyContent: { fontSize: 13, lineHeight: 20 },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    minHeight: MIN_TOUCH,
    borderRadius: 0,
  },
  childTitle: { fontSize: 14, lineHeight: 20, flex: 1 },
  actionBlock: { gap: 6 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  convertedWrap: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  convertedText: { fontSize: 13, lineHeight: 18 },
  actionBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  convertBtn: { flexDirection: 'row', gap: 6 },
  cost: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
  actionLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  deleteHint: { fontSize: 12, lineHeight: 18 },
});
