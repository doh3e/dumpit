import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { createIdea, fetchIdeas, patchIdea } from '../src/api/ideas';
import type { IdeaResponse } from '../src/api/types';
import { DraftRestoredStrip } from '../src/components/common/DraftRestoredStrip';
import { MIN_TOUCH } from '../src/components/common/hit';
import { MarkdownView } from '../src/components/common/MarkdownView';
import PixelButton from '../src/components/common/PixelButton';
import { PixelCheckbox } from '../src/components/common/PixelCheckbox';
import PixelDots from '../src/components/common/PixelDots';
import { PixelField, PixelPickerField } from '../src/components/common/PixelField';
import PixelFrame from '../src/components/common/PixelFrame';
import { PixelIcon } from '../src/components/common/PixelIcon';
import { PixelSheet } from '../src/components/common/PixelSheet';
import TabStrip from '../src/components/common/TabStrip';
import { useToast } from '../src/components/common/ToastProvider';
import { AppBackground } from '../src/components/shell/AppBackground';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useOptionalAccountKey } from '../src/auth/accountKey';
import { readFormDraft } from '../src/draft/formDraft';
import { useDraftGuard } from '../src/draft/useDraftGuard';
import { sortParentCandidates } from '../src/ideas/tree';
import { useContentFrame } from '../src/layout/useContentFrame';
import { keys } from '../src/query/keys';
import { TASK_CATEGORIES } from '../src/tasks/constants';
import { useTheme } from '../src/theme/useTheme';

const CONTENT_TABS = [
  { id: 'write', label: '쓰기' },
  { id: 'preview', label: '미리보기' },
] as const;

type IdeaDraft = {
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  parentId: string | null;
};

function sameIdeaDraft(a: IdeaDraft, b: IdeaDraft): boolean {
  return (
    a.title === b.title
    && a.content === b.content
    && a.category === b.category
    && a.pinned === b.pinned
    && a.parentId === b.parentId
  );
}

/** 아이디어 추가·편집 풀스크린(idea_v2) — 점선 구획 + ㉯ 입력 + 0px 상위 선택 시트 + 닫기 경고·임시저장 */
export default function IdeaEditScreen() {
  const { colors, fonts } = useTheme();
  const { ideaId, parentIdeaId } = useLocalSearchParams<{ ideaId?: string; parentIdeaId?: string }>();
  const ideas = useQuery({ queryKey: keys.ideas, queryFn: fetchIdeas });

  const editing = useMemo(
    () => ideas.data?.find((i) => i.ideaId === ideaId) ?? null,
    [ideas.data, ideaId],
  );

  // 편집 진입인데 대상 미로드 — 빈 폼 저장이 기존 아이디어를 덮지 않게 가드 (routine-edit 패턴)
  if ((ideaId && !editing) || (parentIdeaId && !ideas.data)) {
    return (
      <View style={styles.screen}>
        <AppBackground />
        <ScreenHeader title="아이디어 수정" />
        <View style={styles.centered}>
          {ideas.isLoading || ideas.isFetching ? (
            <ActivityIndicator color={colors.accent} />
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

  return (
    <IdeaEditForm
      key={`${editing?.ideaId ?? 'new'}:${typeof parentIdeaId === 'string' ? parentIdeaId : ''}`}
      editing={editing}
      allIdeas={ideas.data ?? []}
      initialParentId={typeof parentIdeaId === 'string' ? parentIdeaId : null}
    />
  );
}

function descendantIds(all: IdeaResponse[], rootId: string): Set<string> {
  const byParent = new Map<string, IdeaResponse[]>();
  all.forEach((i) => {
    const key = i.parentIdeaId ?? 'root';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(i);
  });
  const result = new Set<string>();
  const walk = (id: string) => {
    (byParent.get(id) ?? []).forEach((child) => {
      result.add(child.ideaId);
      walk(child.ideaId);
    });
  };
  walk(rootId);
  return result;
}

function IdeaEditForm({ editing, allIdeas, initialParentId }: {
  editing: IdeaResponse | null;
  allIdeas: IdeaResponse[];
  initialParentId: string | null;
}) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const qc = useQueryClient();
  const accountKey = useOptionalAccountKey();

  const formKey = editing ? `idea:edit:${editing.ideaId}` : 'idea:new';
  const [baseline] = useState<IdeaDraft>(() => {
    const initialParent = initialParentId ? allIdeas.find((i) => i.ideaId === initialParentId) ?? null : null;
    return {
      title: editing?.title ?? '',
      content: editing?.content ?? '',
      // 서버가 미지정을 OTHER로 저장하므로 '미지정' 없이 기본값 OTHER (하위 생성 시 상위 카테고리 계승)
      category: editing?.category ?? initialParent?.category ?? 'OTHER',
      pinned: editing?.pinned ?? false,
      parentId: editing?.parentIdeaId ?? initialParentId,
    };
  });
  const [initialDraft] = useState<IdeaDraft | null>(() =>
    accountKey ? readFormDraft<IdeaDraft>(accountKey, formKey) : null,
  );
  const startState = initialDraft ?? baseline;

  const [title, setTitle] = useState(startState.title);
  const [content, setContent] = useState(startState.content);
  const [category, setCategory] = useState<string>(startState.category || 'OTHER');
  const [pinned, setPinned] = useState(startState.pinned);
  const [keepCategory, setKeepCategory] = useState(Boolean(editing || initialDraft));
  const [parentId, setParentId] = useState<string | null>(startState.parentId);
  const [draftRestored, setDraftRestored] = useState<boolean>(() => initialDraft != null);
  const [initialTitle, setInitialTitle] = useState(startState.title);
  const [inputVersion, setInputVersion] = useState(0);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parentSheetOpen, setParentSheetOpen] = useState(false);
  const parentSheet = useRef<BottomSheetModal>(null);

  const snapshot = useMemo<IdeaDraft>(
    () => ({ title, content, category, pinned, parentId }),
    [title, content, category, pinned, parentId],
  );
  const isDirty = editing
    ? !sameIdeaDraft(snapshot, baseline)
    : Boolean(title.trim() || content.trim());

  const { clearDraft, requestClose } = useDraftGuard<IdeaDraft>({
    formKey,
    enabled: true,
    isDirty,
    snapshot,
  });

  const handleClearDraft = () => {
    clearDraft();
    setDraftRestored(false);
    setTitle(baseline.title);
    setContent(baseline.content);
    setKeepCategory(Boolean(editing));
    setCategory(baseline.category);
    setPinned(baseline.pinned);
    setParentId(baseline.parentId);
    setInitialTitle(baseline.title);
    setInputVersion((v) => v + 1);
    setTitleError(null);
  };

  const handleBack = useCallback(() => {
    void requestClose(() => router.back());
  }, [requestClose]);

  // 내용이 있고 상위 선택 시트가 닫혀 있을 때만 하드웨어 뒤로가기 가로채기
  useEffect(() => {
    if (!isDirty || parentSheetOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, isDirty, parentSheetOpen]);

  // 자기 자신·자기 후손은 상위로 지정 불가 (사이클 방지)
  const invalidParents = useMemo(() => {
    if (!editing) return new Set<string>();
    const set = descendantIds(allIdeas, editing.ideaId);
    set.add(editing.ideaId);
    return set;
  }, [allIdeas, editing]);
  const parentCandidates = useMemo(
    () => sortParentCandidates(allIdeas.filter((i) => !invalidParents.has(i.ideaId)), allIdeas),
    [allIdeas, invalidParents],
  );
  const chooseParent = (parent: IdeaResponse | null) => {
    setParentId(parent?.ideaId ?? null);
    if (!keepCategory) setCategory(parent?.category ?? 'OTHER');
    parentSheet.current?.dismiss();
  };
  const parentTitle = parentId ? allIdeas.find((i) => i.ideaId === parentId)?.title ?? '(삭제됨)' : null;

  const save = async () => {
    if (!title.trim()) {
      setTitleError('제목을 입력해주세요.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim() || null,
        pinned,
        category,
        parentIdeaId: parentId,
      };
      if (editing) await patchIdea(editing.ideaId, payload);
      else await createIdea(payload);
      clearDraft();
      qc.invalidateQueries({ queryKey: keys.ideas });
      router.back();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '아이디어를 저장하지 못했어요.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <AppBackground />
      <ScreenHeader title={editing ? '아이디어 수정' : '새 아이디어'} onBack={handleBack} />

      <ScrollView
        contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}
        keyboardShouldPersistTaps="handled"
      >
        {draftRestored ? <DraftRestoredStrip onClear={handleClearDraft} /> : null}

        <View style={styles.section}>
          {/* 한글 IME 조합 보호 — uncontrolled */}
          <PixelField
            key={`title-${inputVersion}`}
            surface="page"
            label="제목 *"
            defaultValue={initialTitle}
            onChangeText={(v) => {
              setTitle(v);
              if (titleError) setTitleError(null);
            }}
            error={titleError}
            maxLength={200}
            placeholder="아이디어 제목 *"
            accessibilityLabel="아이디어 제목"
          />

          <TabStrip
            tabs={CONTENT_TABS}
            value={preview ? 'preview' : 'write'}
            onChange={(id) => setPreview(id === 'preview')}
            label="내용 보기 모드"
          />

          {preview ? (
            <View style={[styles.previewBox, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
              {content.trim() ? (
                <MarkdownView>{content}</MarkdownView>
              ) : (
                <Text style={[styles.emptyPreview, { color: colors.sub, fontFamily: fonts.body }]}>
                  내용이 비어 있어요.
                </Text>
              )}
            </View>
          ) : (
            <PixelField
              // 미리보기 토글로 리마운트될 때 서버값이 아닌 최신 입력을 복원해야 함 (uncontrolled라 마운트 시에만 읽힘)
              key={`content-${inputVersion}`}
              surface="page"
              defaultValue={content}
              onChangeText={setContent}
              maxLength={5000}
              multiline
              showCount
              currentLength={content.length}
              placeholder="내용 (마크다운 지원, 선택)"
              accessibilityLabel="내용 (마크다운 지원, 선택)"
              inputStyle={styles.contentInput}
            />
          )}
        </View>

        <PixelDots />

        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.sub, fontFamily: fonts.chrome }]}>
            카테고리
          </Text>
          <View style={styles.chipRow}>
            {TASK_CATEGORIES.map((c) => {
              const selected = category === c.value;
              return (
                <Pressable
                  key={c.value}
                  onPress={() => { setKeepCategory(true); setCategory(c.value); }}
                  accessibilityRole="button"
                  accessibilityLabel={c.label}
                  accessibilityState={{ selected }}
                  style={styles.chipTarget}
                >
                  {selected ? (
                    <PixelFrame color={colors.pxLine} style={[styles.chipBox, { backgroundColor: colors.accentSoft }]}>
                      <PixelIcon name={c.icon} size={14} />
                      <Text style={[styles.chipText, { color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}>
                        {c.label}
                      </Text>
                    </PixelFrame>
                  ) : (
                    <View style={[styles.chipBox, styles.chipIdle, { backgroundColor: colors.card, borderBottomColor: colors.sub }]}>
                      <PixelIcon name={c.icon} size={14} />
                      <Text style={[styles.chipText, { color: colors.fg, fontFamily: fonts.display }]}>
                        {c.label}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          <PixelPickerField
            surface="page"
            label="상위 아이디어"
            value={parentTitle ?? '없음 (최상위)'}
            onPress={() => parentSheet.current?.present()}
            accessibilityLabel={`상위: ${parentTitle ?? '없음 (최상위)'}`}
          />

          <View style={styles.checkRow}>
            <PixelCheckbox
              tone="fg"
              checked={pinned}
              onChange={setPinned}
              label="상단 고정"
            />
            <Text style={[styles.checkLabel, { color: colors.fg, fontFamily: fonts.body }]}>
              상단 고정
            </Text>
          </View>
        </View>

        <PixelDots />

        <PixelButton
          label={editing ? '저장' : '아이디어 추가'}
          block
          onPress={() => { void save(); }}
          busy={saving}
        />
      </ScrollView>

      <PixelSheet
        ref={parentSheet}
        title="상위 아이디어 선택"
        closeLabel="상위 아이디어 선택 닫기"
        maxHeightRatio={0.62}
        contentPad={20}
        onChange={(index) => setParentSheetOpen(index >= 0)}
      >
        <Pressable
          onPress={() => chooseParent(null)}
          accessibilityRole="button"
          accessibilityLabel="없음 (최상위)"
          accessibilityState={{ selected: parentId === null }}
          style={({ pressed }) => [
            styles.sheetRow,
            { backgroundColor: pressed || parentId === null ? colors.chip : 'transparent' },
          ]}
        >
          <Text style={[styles.sheetRowText, { color: colors.sub, fontFamily: fonts.body }]}>
            없음 (최상위)
          </Text>
        </Pressable>
        {parentCandidates.map((i) => {
          const selected = parentId === i.ideaId;
          return (
            <Fragment key={i.ideaId}>
              <PixelDots />
              <Pressable
                onPress={() => chooseParent(i)}
                accessibilityRole="button"
                accessibilityLabel={i.title}
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.sheetRow,
                  { backgroundColor: pressed || selected ? colors.chip : 'transparent' },
                ]}
              >
                <Text numberOfLines={1} style={[styles.sheetRowText, { color: colors.fg, fontFamily: fonts.body }]}>
                  {i.title}
                </Text>
              </Pressable>
            </Fragment>
          );
        })}
      </PixelSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  notFound: { fontSize: 14 },
  body: { padding: 16, gap: 14 },
  section: { gap: 10 },
  sectionLabel: { fontSize: 12, lineHeight: 16 },
  contentInput: { minHeight: 140, textAlignVertical: 'top' },
  previewBox: {
    borderBottomWidth: 2,
    borderRadius: 0,
    padding: 12,
    minHeight: 140,
  },
  emptyPreview: { fontSize: 13, lineHeight: 19 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipTarget: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  chipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 0,
  },
  chipIdle: { borderBottomWidth: 2 },
  chipText: { fontSize: 13, lineHeight: 18 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkLabel: { fontSize: 13, lineHeight: 19 },
  sheetRow: {
    paddingVertical: 12,
    paddingHorizontal: 6,
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    borderRadius: 0,
  },
  sheetRowText: { fontSize: 14, lineHeight: 20 },
});
