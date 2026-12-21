import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarkdownView } from '../src/components/common/MarkdownView';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useContentFrame } from '../src/layout/useContentFrame';
import { fetchNoticeById, formatNoticeDate, getCachedNotice } from '../src/notices/noticeHelpers';
import { useTheme } from '../src/theme/useTheme';

function NoticeViewSkeleton() {
  const { colors, fonts } = useTheme();
  return (
    <View testID="notice-view-loading" style={styles.skeletonWrap}>
      <Text
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        style={[styles.loadingLabel, { color: colors.sub, fontFamily: fonts.chrome }]}
      >
        불러오는 중
      </Text>
      <View style={[styles.skelMeta, { backgroundColor: colors.chip }]} />
      <View style={[styles.skelTitle, { backgroundColor: colors.line }]} />
      <PixelDots />
      <View style={[styles.skelLine, { backgroundColor: colors.line }]} />
      <View style={[styles.skelLine, { width: '85%', backgroundColor: colors.line }]} />
      <View style={[styles.skelLine, { width: '64%', backgroundColor: colors.line }]} />
    </View>
  );
}

/** 공지사항 읽기 화면(misc_v2 B2 · 결정 12) */
export default function NoticeViewScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const noticeId = typeof id === 'string' ? id : '';
  const initialNotice = noticeId ? getCachedNotice(noticeId, qc) : null;

  const query = useQuery({
    queryKey: ['notice-detail', noticeId] as const,
    queryFn: () => fetchNoticeById(noticeId, qc),
    enabled: Boolean(noticeId),
    initialData: initialNotice ?? undefined,
  });

  const notice = query.data ?? initialNotice;
  const registeredDate = notice ? formatNoticeDate(notice.publishAt ?? notice.createdAt) : '';
  const updatedDate = notice?.updatedAt ? formatNoticeDate(notice.updatedAt) : '';
  const showUpdated = Boolean(updatedDate && updatedDate !== registeredDate);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="공지사항" />

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}>
        {!noticeId ? (
          <View style={styles.stateBox}>
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              공지를 찾지 못했어요.
            </Text>
            <PixelButton label="돌아가기" secondary onPress={() => router.back()} />
          </View>
        ) : !notice && (query.isLoading || query.isFetching) ? (
          <NoticeViewSkeleton />
        ) : !notice && query.isError ? (
          <View style={styles.stateBox} accessibilityRole="alert">
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              공지를 불러오지 못했어요.
            </Text>
            <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
              연결을 확인한 뒤 다시 시도해 주세요.
            </Text>
            <PixelButton label="다시 시도" secondary onPress={() => { void query.refetch(); }} />
          </View>
        ) : !notice ? (
          <View style={styles.stateBox}>
            <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              공지를 찾지 못했어요.
            </Text>
            <PixelButton label="돌아가기" secondary onPress={() => router.back()} />
          </View>
        ) : (
          <View style={styles.article}>
            <View style={styles.metaRow}>
              {notice.pinned ? (
                <View style={[styles.pinTag, { backgroundColor: colors.chip }]}>
                  <Text style={[styles.pinTagText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                    고정
                  </Text>
                </View>
              ) : null}
              {registeredDate ? (
                <Text style={[styles.metaText, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  {registeredDate} 등록
                </Text>
              ) : null}
              {showUpdated ? (
                <Text style={[styles.metaText, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  · {updatedDate} 수정
                </Text>
              ) : null}
            </View>

            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
            >
              {notice.title}
            </Text>

            <PixelDots style={styles.divider} />

            <MarkdownView>{notice.content}</MarkdownView>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 16 },
  skeletonWrap: { gap: 16 },
  loadingLabel: { fontSize: 13, lineHeight: 18 },
  skelMeta: { width: 120, height: 14, borderRadius: 0 },
  skelTitle: { width: '78%', height: 24, borderRadius: 0 },
  skelLine: { width: '100%', height: 14, borderRadius: 0 },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 16,
    gap: 8,
  },
  stateTitle: { fontSize: 16, lineHeight: 24, textAlign: 'center' },
  stateSub: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  article: { gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  pinTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 0 }, // spacing-ok: 웹 .px-tag padding 2 8과 같은 꼬리표 안쪽 — 꼬리표 줄 16 + 2·2 = 20
  pinTagText: { fontSize: 12, lineHeight: 16 },
  metaText: { fontSize: 12, lineHeight: 16 },
  title: { fontSize: 19, lineHeight: 27 },
  divider: { marginVertical: 4 },
});
