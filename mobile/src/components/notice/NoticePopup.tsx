import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchUnreadNotices, markNoticeRead } from '../../api/notices';
import type { NoticeResponse } from '../../api/types';
import { formatNoticeDate } from '../../notices/noticeHelpers';
import { useTheme } from '../../theme/useTheme';
import { isNoticePopupSuppressed, useTourState } from '../../tour/tourStore';
import { MIN_TOUCH } from '../common/hit';
import { MarkdownView } from '../common/MarkdownView';
import PixelButton from '../common/PixelButton';
import PixelDots from '../common/PixelDots';
import PixelFrame from '../common/PixelFrame';

type Props = {
  /** 테스트·외부 조율용 강제 보류 플래그 */
  suppressed?: boolean;
};

/**
 * 미읽음 업데이트 공지 팝업(misc_v2 C1).
 * 0px PixelFrame 도트 창 + '지난 공지' + [확인].
 * 홈 화면 둘러보기가 진행 중이거나 첫 방문 확인 중일 때는 표시를 보류한다.
 */
export function NoticePopup({ suppressed: suppressedProp = false }: Props) {
  const { colors, fonts } = useTheme();
  const tour = useTourState();
  const [queue, setQueue] = useState<NoticeResponse[]>([]);
  const titleRef = useRef<Text>(null);

  useEffect(() => {
    let alive = true;
    fetchUnreadNotices()
      .then((list) => {
        if (alive) setQueue(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const suppressed = suppressedProp || isNoticePopupSuppressed(tour);
  const current = suppressed ? undefined : queue[0];
  if (!current) return null;

  const date = formatNoticeDate(current.publishAt ?? current.createdAt);

  const dismiss = () => {
    markNoticeRead(current.noticeId).catch(() => {});
    setQueue((prev) => prev.slice(1));
  };

  const openPastNotices = () => {
    markNoticeRead(current.noticeId).catch(() => {});
    setQueue([]);
    router.push('/notices' as Href);
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismiss}
      onShow={() => {
        const tag = titleRef.current ? findNodeHandle(titleRef.current) : null;
        if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
      }}
    >
      <View style={styles.overlay} accessibilityViewIsModal>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.edge, opacity: 0.55 }]}
        />
        <View style={styles.center}>
          <PixelFrame
            testID="notice-popup-frame"
            color={colors.pxLine}
            thickness={2}
            drop={{ color: colors.pxLine, height: 6, opacity: 0.25 }}
            style={[styles.card, { backgroundColor: colors.card }]}
          >
            <View style={styles.header}>
              <Text
                ref={titleRef}
                accessibilityRole="header"
                style={[styles.dialogTitle, { color: colors.sub, fontFamily: fonts.chrome }]}
              >
                공지사항
              </Text>
              {date ? (
                <Text style={[styles.date, { color: colors.sub, fontFamily: fonts.chrome }]}>
                  {date}
                </Text>
              ) : null}
            </View>

            <Text style={[styles.noticeTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              {current.title}
            </Text>

            <PixelDots />

            <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
              <MarkdownView>{current.content}</MarkdownView>
            </ScrollView>

            <PixelDots />

            <View style={styles.footer}>
              <Pressable
                onPress={openPastNotices}
                accessibilityRole="button"
                accessibilityLabel="지난 공지"
                style={({ pressed }) => [
                  styles.pastBtn,
                  { backgroundColor: pressed ? colors.chip : 'transparent' },
                ]}
              >
                <Text style={[styles.pastBtnText, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                  지난 공지
                </Text>
              </Pressable>
              <PixelButton label="확인" onPress={dismiss} />
            </View>
          </PixelFrame>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  center: {
    width: '100%',
    maxWidth: 336,
    zIndex: 1,
  },
  card: {
    width: '100%',
    maxHeight: '78%',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 10,
    borderRadius: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dialogTitle: { fontSize: 12, lineHeight: 16 },
  date: { fontSize: 12, lineHeight: 16 },
  noticeTitle: { fontSize: 17, lineHeight: 24 },
  content: { flexGrow: 0, maxHeight: 300 },
  contentInner: { paddingVertical: 4 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  pastBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  pastBtnText: {
    fontSize: 13,
    lineHeight: 18,
    textDecorationLine: 'underline',
  },
});
