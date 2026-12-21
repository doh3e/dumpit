import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Fragment, useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchIdeas } from '../../src/api/ideas';
import { MIN_TOUCH } from '../../src/components/common/hit';
import PixelButton from '../../src/components/common/PixelButton';
import PixelDots from '../../src/components/common/PixelDots';
import { PixelField } from '../../src/components/common/PixelField';
import { PixelIcon } from '../../src/components/common/PixelIcon';
import PixelMark from '../../src/components/common/PixelMark';
import { buildTreeRows } from '../../src/ideas/tree';
import { useContentFrame } from '../../src/layout/useContentFrame';
import { keys } from '../../src/query/keys';
import { getCategory } from '../../src/tasks/constants';
import { SpriteImage } from '../../src/components/shop/SpriteImage';
import { STICKER_SPRITES } from '../../src/tasks/stickers';
import { useTheme } from '../../src/theme/useTheme';

function firstLine(content: string | null | undefined): string | null {
  if (!content) return null;
  const line = content
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#>*\-\s]+/, '').trim())
    .find(Boolean);
  return line || null;
}

export default function IdeasScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const ideas = useQuery({ queryKey: keys.ideas, queryFn: fetchIdeas });

  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const toggleExpand = useCallback((ideaId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ideaId)) next.delete(ideaId);
      else next.add(ideaId);
      return next;
    });
  }, []);

  const rows = useMemo(
    () => buildTreeRows(ideas.data ?? [], query, expandedIds),
    [ideas.data, query, expandedIds],
  );

  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(() => {
    setPulling(true);
    ideas.refetch().finally(() => setPulling(false));
  }, [ideas]);

  return (
    <View style={styles.screen}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[colors.accent]} tintColor={colors.accent} />
        }
        contentContainerStyle={[styles.body, frame, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <View style={styles.headingWrap}>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              아이디어
            </Text>
            {ideas.data ? (
              <Text style={[styles.count, { color: colors.sub, fontFamily: fonts.chrome }]}>
                {ideas.data.length}
              </Text>
            ) : null}
          </View>
          <PixelButton
            label="+ 새 아이디어"
            onPress={() => router.push('/idea-edit' as Href)}
          />
        </View>

        {/* 한글 IME 조합 보호 — uncontrolled */}
        <PixelField
          surface="page"
          defaultValue=""
          onChangeText={setQuery}
          placeholder="제목·내용 검색"
          accessibilityLabel="아이디어 검색"
        />

        {ideas.isLoading ? (
          <View style={styles.listWrap} accessibilityLabel="아이디어를 불러오는 중">
            <PixelDots />
            {[0, 1, 2, 3].map((i) => (
              <Fragment key={i}>
                {i > 0 ? <PixelDots /> : null}
                <View style={styles.skeletonRow}>
                  <View style={[styles.skeletonTitle, { backgroundColor: colors.chip }]} />
                  <View style={[styles.skeletonSub, { backgroundColor: colors.chip }]} />
                </View>
              </Fragment>
            ))}
          </View>
        ) : ideas.isError ? (
          <View style={styles.stateBox} accessibilityRole="alert">
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              아이디어를 불러오지 못했어요.
            </Text>
            <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
              연결을 확인한 뒤 다시 시도해 주세요.
            </Text>
            <PixelButton
              label="다시 시도"
              secondary
              onPress={() => { void ideas.refetch(); }}
              style={styles.retryBtn}
            />
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              {query.trim() ? '검색 결과가 없어요.' : '아직 아이디어가 없어요.'}
            </Text>
            {!query.trim() ? (
              <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
                브레인덤프에서 정리한 아이디어도 여기에 모여요.
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.listWrap}>
            <PixelDots />
            {rows.map(({ idea, depth, childCount, isExpanded }, index) => {
              const sticker = idea.stickerCode ? STICKER_SPRITES[idea.stickerCode] : null;
              const category = idea.category ? getCategory(idea.category) : null;
              const previewLine = firstLine(idea.content);
              const metaParts = [
                category?.label ?? null,
                childCount > 0 ? `하위 ${childCount}` : null,
                previewLine,
              ].filter(Boolean);

              return (
                <Fragment key={idea.ideaId}>
                  {index > 0 ? <PixelDots /> : null}
                  <View style={[
                    styles.row,
                    { paddingLeft: Math.min(depth, 3) * 20 },
                    !depth && { backgroundColor: colors.card },
                  ]}>
                    {depth > 0 ? (
                      <View style={[styles.branchConnector, { borderColor: colors.sub }]} />
                    ) : null}
                    {childCount > 0 ? (
                      <Pressable
                        onPress={() => toggleExpand(idea.ideaId)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isExpanded }}
                        accessibilityLabel={isExpanded ? '하위 접기' : `하위 ${childCount}개 펼치기`}
                        style={({ pressed }) => [
                          styles.chevronBtn,
                          { backgroundColor: pressed ? colors.chip : 'transparent' },
                        ]}
                      >
                        <PixelMark
                          name="chevron"
                          size={12}
                          color={colors.sub}
                          rotate={isExpanded ? 0 : 270}
                        />
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={({ pressed }) => [
                        styles.rowMain,
                        { backgroundColor: pressed ? colors.chip : 'transparent' },
                      ]}
                      onPress={() => router.push({ pathname: '/idea-view', params: { ideaId: idea.ideaId } } as never)}
                      accessibilityRole="button"
                      accessibilityLabel={`${depth ? `하위 ${depth}단계, ` : ''}${idea.title} 열기`}
                    >
                      <View style={styles.titleRow}>
                        {category ? <PixelIcon name={category.icon} size={16} /> : null}
                        <Text numberOfLines={2} style={[styles.title, { color: colors.fg, fontFamily: depth ? fonts.display : fonts.displayBold }]}>
                          {idea.title}
                        </Text>
                        {sticker ? <SpriteImage sprite={sticker} size={16} /> : null}
                        {idea.pinned ? (
                          <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                            <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
                              고정
                            </Text>
                          </View>
                        ) : null}
                        {idea.convertedTaskId ? (
                          <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                            <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>
                              ✓ 태스크
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {metaParts.length > 0 ? (
                        <Text numberOfLines={1} style={[styles.meta, { color: colors.sub, fontFamily: fonts.body }]}>
                          {metaParts.join(' · ')}
                        </Text>
                      ) : null}
                    </Pressable>
                  </View>
                </Fragment>
              );
            })}
            <PixelDots />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: 16, gap: 16 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
    flexWrap: 'wrap',
  },
  headingWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 },
  heading: { fontSize: 18, lineHeight: 24 },
  count: { fontSize: 14, lineHeight: 20 },
  listWrap: { gap: 0 },
  // 연결선 오른쪽 4 + gap 4, 펼침 단추 + gap 4 + 본문 안쪽 4 — 웹 트리 행 gap 8과 같은 보이는 간격
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  branchConnector: {
    width: 12, height: 16, borderLeftWidth: 2, borderBottomWidth: 2,
    marginBottom: 24, marginRight: 4,
  },
  chevronBtn: {
    minWidth: 36,
    minHeight: MIN_TOUCH,
    marginVertical: -1, // spacing-ok: R1 — 누르는 48을 둔 채 행 높이에는 46만 넣는다(rowMain과 같은 ±1 겹침)
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  // R1(행 상자 + 자기 구분선 2 = 한 줄 48, 두 줄 56): 누르는 상자는 48을 지키고 위아래 1씩 구분선에 겹친다.
  // 한 줄 48 − 1·2 = 46(+ 2 = 48), 두 줄 20 + 4 + 16 + 8·2 = 56 − 1·2 = 54(+ 2 = 56)
  rowMain: {
    flex: 1,
    minHeight: MIN_TOUCH,
    marginVertical: -1, // spacing-ok: R1 터치 보정 음수 margin — 위 계산
    paddingVertical: 8,
    paddingHorizontal: 4,
    justifyContent: 'center',
    gap: 4,
    borderRadius: 0,
  },
  titleRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  title: { fontSize: 14, lineHeight: 20, flexGrow: 1, flexShrink: 1, flexBasis: 120 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 0 }, // spacing-ok: 웹 .px-tag padding 2 8과 같은 꼬리표 안쪽 — 꼬리표 줄 16 + 2·2 = 20
  tagText: { fontSize: 12, lineHeight: 16 },
  meta: { fontSize: 12, lineHeight: 16 },
  stateBox: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 16, gap: 8 },
  stateTitle: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  stateSub: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  retryBtn: { alignSelf: 'center', marginTop: 8 },
  skeletonRow: { paddingVertical: 8, gap: 8, minHeight: 56 },
  skeletonTitle: { height: 16, width: '54%' },
  skeletonSub: { height: 12, width: '76%' },
});
