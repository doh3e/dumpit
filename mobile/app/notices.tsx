import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchNotices } from '../src/api/notices';
import type { NoticePage, NoticeResponse } from '../src/api/types';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { PixelIcon } from '../src/components/common/PixelIcon';
import PixelMark from '../src/components/common/PixelMark';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useContentFrame } from '../src/layout/useContentFrame';
import { formatNoticeDate, rememberNotice, rememberNotices } from '../src/notices/noticeHelpers';
import { keys } from '../src/query/keys';
import { useTheme } from '../src/theme/useTheme';

function NoticeListSkeleton() {
  const { colors, fonts } = useTheme();
  return (
    <View testID="notices-loading" style={styles.listWrap}>
      <Text
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        style={[styles.loadingLabel, { color: colors.sub, fontFamily: fonts.chrome }]}
      >
        불러오는 중
      </Text>
      <PixelDots />
      {[0, 1, 2, 3, 4].map((idx) => (
        <Fragment key={idx}>
          {idx > 0 ? <PixelDots /> : null}
          <View style={styles.ghostRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.ghostMain}>
              <View style={[styles.ghostTitle, { backgroundColor: colors.line }]} />
              <View style={[styles.ghostSub, { backgroundColor: colors.chip }]} />
            </View>
            <View style={[styles.ghostDate, { backgroundColor: colors.line }]} />
          </View>
        </Fragment>
      ))}
      <PixelDots />
    </View>
  );
}

/** 공지사항 목록(misc_v2 B1·B2 · 결정 12) — 점선 행 목록 + 탭 시 따로 읽는 화면 이동 */
export default function NoticesScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const current = useQuery({ queryKey: keys.notices(page), queryFn: () => fetchNotices(page) });

  const allRows = useMemo(() => {
    const seen = new Set<string>();
    const result: NoticeResponse[] = [];
    const pushUnique = (list: readonly NoticeResponse[] | undefined) => {
      if (!list) return;
      for (const item of list) {
        if (seen.has(item.noticeId)) continue;
        seen.add(item.noticeId);
        result.push(item);
      }
    };

    const cachedPages: NoticePage[] = [];
    if (typeof qc.getQueryData === 'function') {
      for (let p = 0; p <= page; p += 1) {
        const cached = qc.getQueryData<NoticePage>(keys.notices(p));
        if (cached) cachedPages.push(cached);
      }
    }
    if (current.data && !cachedPages.some((c) => c.page === current.data!.page)) {
      cachedPages.push(current.data);
    }
    cachedPages.sort((a, b) => a.page - b.page);

    for (const p of cachedPages) {
      pushUnique(p.pinned);
    }
    for (const p of cachedPages) {
      pushUnique(p.notices);
    }
    return result;
  }, [qc, page, current.data]);

  useEffect(() => {
    if (allRows.length > 0) rememberNotices(allRows);
  }, [allRows]);

  const hasMore = current.data ? current.data.page + 1 < current.data.totalPages : false;
  const isInitialLoading = current.isLoading && allRows.length === 0;
  const isInitialError = current.isError && allRows.length === 0;

  const openNotice = (notice: NoticeResponse) => {
    rememberNotice(notice);
    router.push({ pathname: '/notice-view', params: { id: notice.noticeId } } as Href);
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="공지사항" />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 32 }]}>
        {isInitialLoading ? (
          <NoticeListSkeleton />
        ) : isInitialError ? (
          <View style={styles.stateBox} accessibilityRole="alert">
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              공지를 불러오지 못했어요.
            </Text>
            <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
              연결을 확인한 뒤 다시 시도해 주세요.
            </Text>
            <PixelButton label="다시 시도" secondary onPress={() => { void current.refetch(); }} />
          </View>
        ) : allRows.length === 0 ? (
          <View style={styles.stateBox}>
            <PixelIcon name="megaphone" size={48} />
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              아직 공지가 없어요.
            </Text>
            <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
              업데이트와 운영 안내를 모아볼 수 있어요.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            <PixelDots />
            {allRows.map((notice, idx) => {
              const date = formatNoticeDate(notice.publishAt ?? notice.createdAt);
              return (
                <Fragment key={notice.noticeId}>
                  {idx > 0 ? <PixelDots /> : null}
                  <Pressable
                    onPress={() => openNotice(notice)}
                    accessibilityRole="button"
                    accessibilityLabel={`${notice.pinned ? '고정 공지, ' : ''}${notice.title}${date ? `, ${date}` : ''}`}
                    style={({ pressed }) => [
                      styles.row,
                      { backgroundColor: pressed ? colors.chip : 'transparent' },
                    ]}
                  >
                    <Text numberOfLines={2} style={[styles.rowTitle, { color: colors.fg, fontFamily: fonts.display }]}>
                      {notice.title}
                    </Text>
                    <View style={styles.rowRight}>
                      {notice.pinned ? (
                        <View style={[styles.pinTag, { backgroundColor: colors.chip }]}>
                          <Text style={[styles.pinTagText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                            고정
                          </Text>
                        </View>
                      ) : null}
                      {date ? (
                        <Text style={[styles.rowDate, { color: colors.sub, fontFamily: fonts.chrome }]}>
                          {date}
                        </Text>
                      ) : null}
                      <PixelMark name="chevron" size={12} color={colors.sub} rotate={270} />
                    </View>
                  </Pressable>
                </Fragment>
              );
            })}
            <PixelDots />

            {current.isError && allRows.length > 0 ? (
              <View style={styles.moreError} accessibilityRole="alert">
                <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
                  공지를 불러오지 못했어요.
                </Text>
                <PixelButton label="다시 시도" secondary onPress={() => { void current.refetch(); }} />
              </View>
            ) : hasMore ? (
              <View style={styles.moreWrap}>
                <PixelButton
                  label="더 보기"
                  secondary
                  busy={current.isFetching}
                  onPress={() => setPage((p) => p + 1)}
                />
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 16 },
  listWrap: { gap: 0 },
  loadingLabel: { fontSize: 13, lineHeight: 18, marginBottom: 8 },
  ghostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  ghostMain: { flex: 1, gap: 8 },
  ghostTitle: { width: '68%', height: 14, borderRadius: 0 },
  ghostSub: { width: '34%', height: 12, borderRadius: 0 },
  ghostDate: { width: 52, height: 12, borderRadius: 0 },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 16,
    gap: 8,
  },
  stateTitle: { fontSize: 16, lineHeight: 24, textAlign: 'center' },
  stateSub: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  // R1: 누르는 48을 지키고 위아래 1씩 구분선에 겹친다 — 한 줄 48 − 1·2 = 46(+ 2 = 48), 제목 두 줄 20·2 + 8·2 − 1·2 = 54(+ 2 = 56)
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingVertical: 8,
    marginVertical: -1, // spacing-ok: R1 터치 보정 음수 margin — 위 계산
    paddingHorizontal: 4,
    borderRadius: 0,
  },
  rowTitle: { fontSize: 14, lineHeight: 20, flex: 1, flexShrink: 1 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  pinTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 0 }, // spacing-ok: 웹 .px-tag padding 2 8과 같은 꼬리표 안쪽 — 꼬리표 줄 16 + 2·2 = 20
  pinTagText: { fontSize: 12, lineHeight: 16 },
  rowDate: { fontSize: 12, lineHeight: 16 },
  moreWrap: { alignItems: 'center', marginTop: 16 },
  moreError: { alignItems: 'center', marginTop: 16, gap: 8 },
});
