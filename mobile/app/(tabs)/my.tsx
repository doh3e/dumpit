import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../../src/api/client';
import { fetchOverdueTasks, fetchProfile, patchProfile } from '../../src/api/profile';
import { patchTask } from '../../src/api/tasks';
import type { OverdueTask } from '../../src/api/types';
import { type PixelIconName as PixelGlyphName } from '../../src/assets/pixel/icons.generated';
import { useAuth } from '../../src/auth/AuthContext';
import { MIN_TOUCH } from '../../src/components/common/hit';
import PixelButton from '../../src/components/common/PixelButton';
import { PixelCheckbox } from '../../src/components/common/PixelCheckbox';
import PixelDots from '../../src/components/common/PixelDots';
import { PixelField } from '../../src/components/common/PixelField';
import PixelFrame from '../../src/components/common/PixelFrame';
import PixelGlyph from '../../src/components/common/PixelGlyph';
import PixelLogo from '../../src/components/common/PixelLogo';
import PixelMark from '../../src/components/common/PixelMark';
import { TiledImage } from '../../src/components/common/TiledImage';
import { AiBadge } from '../../src/components/home/AiBadge';
import { CoinBadge } from '../../src/components/home/CoinBadge';
import { useToast } from '../../src/components/common/ToastProvider';
import { AiMemoryCard } from '../../src/components/settings/AiMemoryCard';
import { contentFrame } from '../../src/layout/contentFrame';
import { HOME } from '../../src/layout/homeMetrics';
import { useContentFrame } from '../../src/layout/useContentFrame';
import { PRIVACY_URL, TERMS_URL } from '../../src/legal/links';
import { useSheetKeyboardOverlap } from '../../src/layout/useSheetKeyboardOverlap';
import { formatOverdueDeadline, objectParticle } from '../../src/my/stats';
import { useAiUsage, useMyAchievements } from '../../src/query/hooks';
import { keys } from '../../src/query/keys';
import { getCategory } from '../../src/tasks/constants';
import { useTheme } from '../../src/theme/useTheme';

const OVERDUE_COIN = 5;
const BIO_MAX_LENGTH = 500;

const QUICK_MENU: readonly { icon: PixelGlyphName; label: string; href: Href }[] = [
  { icon: 'coin', label: '상점', href: '/shop' as Href },
  { icon: 'megaphone', label: '공지사항', href: '/notices' as Href },
  { icon: 'clipboard', label: '도움말', href: '/help' as Href },
  { icon: 'chat', label: '문의하기', href: '/inquiry' as Href },
];

function MyAppBar() {
  const { colors, chromeDeco, chromeEquipped } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { me } = useAuth();
  const aiUsage = useAiUsage();
  const frame = contentFrame(width, insets.left, insets.right, 0);

  return (
    <View
      style={[
        styles.appBar,
        {
          height: HOME.appBar + insets.top,
          paddingTop: insets.top,
          paddingLeft: frame.paddingLeft + 16,
          paddingRight: frame.paddingRight + 6,
          backgroundColor: chromeEquipped ? colors.chromeBg : 'transparent',
        },
      ]}
    >
      {chromeEquipped && chromeDeco ? <TiledImage source={chromeDeco} /> : null}
      <PixelLogo variant="text" scale={1} title="덤핏" />
      <View style={styles.appBarRight}>
        <AiBadge usage={aiUsage.data} />
        <CoinBadge coins={me?.coins ?? 0} />
        <Pressable
          onPress={() => router.push('/settings' as Href)}
          accessibilityRole="button"
          accessibilityLabel="설정"
          style={({ pressed }) => [
            styles.gearBtn,
            { backgroundColor: pressed ? colors.chip : 'transparent' },
          ]}
        >
          <PixelGlyph name="setting" size={22} color={colors.fg} />
        </Pressable>
      </View>
    </View>
  );
}

function MySkeleton() {
  const { colors } = useTheme();
  return (
    <View style={styles.skeletonWrap} accessibilityLabel="마이페이지를 불러오는 중">
      <PixelFrame color={colors.pxLine} style={[styles.profileCard, { backgroundColor: colors.card }]}>
        <View style={styles.profileRow}>
          <View style={[styles.avatarBox, { backgroundColor: colors.line }]} />
          <View style={styles.skeletonTextCol}>
            <View style={[styles.skeletonLine, { width: 120, height: 18, backgroundColor: colors.line }]} />
            <View style={[styles.skeletonLine, { width: 170, height: 12, backgroundColor: colors.chip }]} />
          </View>
        </View>
      </PixelFrame>
      <View style={styles.quickRow}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.quickTile, { backgroundColor: colors.chip }]} />
        ))}
      </View>
      <View style={styles.skeletonRows}>
        {[0, 1, 2, 3].map((i) => (
          <Fragment key={i}>
            {i > 0 ? <PixelDots /> : null}
            <View style={styles.skeletonRow}>
              <View style={[styles.skeletonIcon, { backgroundColor: colors.line }]} />
              <View style={[styles.skeletonLine, { flex: 1, height: 14, backgroundColor: colors.line }]} />
              <View style={[styles.skeletonIcon, { backgroundColor: colors.chip }]} />
            </View>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export default function MyScreen() {
  const { colors, fonts } = useTheme();
  const frame = useContentFrame();
  const toast = useToast();
  const qc = useQueryClient();
  const { me, refresh } = useAuth();
  const insets = useSafeAreaInsets();
  const viewport = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const { keyboardOverlap, onViewportLayout } = useSheetKeyboardOverlap(viewport);

  const profile = useQuery({ queryKey: keys.profile, queryFn: fetchProfile });
  const overdue = useQuery({ queryKey: keys.overdue, queryFn: fetchOverdueTasks });
  const achievements = useMyAchievements();

  const shownAchievedRef = useRef<Set<string>>(new Set());
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  // 자기소개 인라인 편집 (한글 IME 보호 — 비제어 입력)
  const [editingBio, setEditingBio] = useState(false);
  const [bioCount, setBioCount] = useState(0);
  const [savingBio, setSavingBio] = useState(false);
  const bioDraftRef = useRef('');

  useEffect(() => {
    const data = achievements.data;
    const newly = Array.isArray(data?.newlyAchieved) ? data.newlyAchieved : [];
    if (newly.length === 0) return;

    const items = Array.isArray(data?.items) ? data.items : [];
    const fresh: { code: string; title: string }[] = [];
    for (const entry of newly) {
      const code = typeof entry === 'string' ? entry : entry?.code;
      if (!code || shownAchievedRef.current.has(code)) continue;
      shownAchievedRef.current.add(code);
      const matched = items.find((it) => it.code === code);
      const title = (typeof entry === 'object' && entry?.title) || matched?.title || '';
      if (title) fresh.push({ code, title });
    }
    if (fresh.length === 0) return;

    const first = fresh[0];
    const message = fresh.length === 1
      ? `‘${first.title}’${objectParticle(first.title)} 이뤘어요 · 전용 꾸미기를 받았어요`
      : `‘${first.title}’ 외 ${fresh.length - 1}개 업적을 이뤘어요 · 전용 꾸미기를 받았어요`;
    toast.show(message);
    qc.invalidateQueries({ queryKey: keys.catalog });
    refresh();
  }, [achievements.data, qc, refresh, toast]);

  useFocusEffect(
    useCallback(() => {
      overdue.refetch();
      achievements.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(() => {
    setPulling(true);
    Promise.all([profile.refetch(), overdue.refetch(), achievements.refetch()]).finally(() => setPulling(false));
  }, [profile, overdue, achievements]);

  const startBioEdit = () => {
    const initial = profile.data?.bio ?? '';
    bioDraftRef.current = initial;
    setBioCount(initial.length);
    setEditingBio(true);
  };

  const cancelBioEdit = () => {
    const initial = profile.data?.bio ?? '';
    bioDraftRef.current = initial;
    setBioCount(initial.length);
    setEditingBio(false);
  };

  const saveBio = async () => {
    setSavingBio(true);
    try {
      await patchProfile({ bio: bioDraftRef.current.trim() || null });
      qc.invalidateQueries({ queryKey: keys.profile });
      setEditingBio(false);
      toast.show('자기소개를 저장했어요.');
    } catch (e) {
      toast.error(getApiErrorMessage(e, '자기소개를 저장하지 못했어요.'));
    } finally {
      setSavingBio(false);
    }
  };

  const completeOverdue = async (task: OverdueTask) => {
    setCompletingTaskId(task.taskId);
    try {
      const updated = await patchTask(task.taskId, { status: 'DONE' });
      qc.invalidateQueries({ queryKey: keys.overdue });
      qc.invalidateQueries({ queryKey: keys.stats });
      qc.invalidateQueries({ queryKey: keys.planning });
      qc.invalidateQueries({ queryKey: keys.achievements });
      refresh();
      const coins = updated.coinsGranted ?? OVERDUE_COIN;
      toast.show(coins > 0 ? `‘${task.title}’ 끝냈어요 +${coins}` : `‘${task.title}’ 끝냈어요`);
    } catch (e) {
      toast.error(getApiErrorMessage(e, '완료 처리에 실패했어요.'));
    } finally {
      setCompletingTaskId(null);
    }
  };

  const p = profile.data;
  const displayName = p?.nickname ?? me?.name ?? '이름 없음';
  const displayEmail = p?.email ?? me?.email ?? '';
  const initialChar = (displayName.trim()[0] ?? '?').toUpperCase();

  const achData = achievements.data;
  const overdueList = overdue.data ?? [];

  return (
    <View style={styles.screen}>
      <MyAppBar />
      <View ref={viewport} style={styles.screen} onLayout={onViewportLayout} collapsable={false}>
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets
          refreshControl={
            <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[colors.accent]} tintColor={colors.accent} />
          }
          contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 40 + keyboardOverlap }]}
          keyboardShouldPersistTaps="handled"
        >
          {profile.isLoading && !p ? (
            <MySkeleton />
          ) : profile.isError && !p ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text style={[styles.errorTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                마이페이지를 불러오지 못했어요.
              </Text>
              <Text style={[styles.errorSub, { color: colors.sub, fontFamily: fonts.body }]}>
                연결을 확인한 뒤 다시 시도해 주세요.
              </Text>
              <PixelButton
                label="다시 시도"
                secondary
                onPress={() => {
                  profile.refetch();
                  overdue.refetch();
                  achievements.refetch();
                }}
              />
            </View>
          ) : (
            <>
              <AiMemoryCard onEditFocus={(y) => scrollRef.current?.scrollTo({ y, animated: false })} />

              <PixelDots />
              <View style={styles.entries}>
                <Pressable
                  testID="my-stats-entry"
                  onPress={() => router.push('/stats' as Href)}
                  accessibilityRole="button"
                  accessibilityLabel="통계 — 완료 기록, 카테고리별 완료, 루틴 기록"
                  style={({ pressed }) => [
                    styles.statsRow,
                    { backgroundColor: pressed ? colors.chip : 'transparent' },
                  ]}
                >
                  <View style={styles.statsRowText}>
                    <Text style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                      통계
                    </Text>
                    <Text style={[styles.statsSub, { color: colors.sub, fontFamily: fonts.body }]}>
                      완료 기록 · 카테고리별 완료 · 루틴 기록
                    </Text>
                  </View>
                  <PixelMark name="chevron" size={12} color={colors.sub} rotate={270} />
                </Pressable>
                <PixelDots />
                <Pressable
                  testID="my-achievements-entry"
                  onPress={() => router.push('/achievements' as Href)}
                  accessibilityRole="button"
                  accessibilityLabel={achData ? `업적 ${achData.achievedCount} / ${achData.totalCount}` : '업적'}
                  style={({ pressed }) => [styles.statsRow, { backgroundColor: pressed ? colors.chip : 'transparent' }]}
                >
                  <Text style={[styles.sectionTitle, styles.entryLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                    업적
                  </Text>
                  {achData ? (
                    <Text style={[styles.sectionCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                      {achData.achievedCount} / {achData.totalCount}
                    </Text>
                  ) : null}
                  <PixelMark name="chevron" size={12} color={colors.sub} rotate={270} />
                </Pressable>
                {achievements.isError && !achData ? (
                    <View accessibilityRole="alert" style={styles.inlineErrorRow}>
                      <Text style={[styles.stateText, { color: colors.sub, fontFamily: fonts.body }]}>
                        업적을 불러오지 못했어요.
                      </Text>
                      <Pressable
                        onPress={() => achievements.refetch()}
                        accessibilityRole="button"
                        accessibilityLabel="업적 다시 시도"
                        style={({ pressed }) => [
                          styles.textBtn,
                          { backgroundColor: pressed ? colors.chip : 'transparent' },
                        ]}
                      >
                        <Text style={[styles.textBtnLabel, { color: colors.fg, fontFamily: fonts.display }]}>
                          다시 시도
                        </Text>
                      </Pressable>
                    </View>
                ) : null}
              </View>

              {/* 화면의 유일한 테두리 상자(PixelFrame) — 프로필 */}
              <PixelFrame
                testID="my-profile-card"
                color={colors.pxLine}
                style={[styles.profileCard, { backgroundColor: colors.card }]}
              >
                <View style={styles.profileRow}>
                  <PixelFrame color={colors.pxLine} style={[styles.avatarBox, { backgroundColor: colors.chip }]}>
                    {p?.picture ? (
                      <Image
                        source={{ uri: p.picture }}
                        style={styles.avatarImg}
                        accessibilityLabel="프로필 사진"
                      />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                          style={[styles.avatarLetter, { color: colors.fg, fontFamily: fonts.displayBold }]}
                        >
                          {initialChar}
                        </Text>
                      </View>
                    )}
                  </PixelFrame>
                  <View style={styles.profileText}>
                    <Text numberOfLines={1} style={[styles.nickname, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                      {displayName}
                    </Text>
                    <Text numberOfLines={1} style={[styles.email, { color: colors.sub, fontFamily: fonts.body }]}>
                      {displayEmail}
                    </Text>
                  </View>
                </View>

                <PixelDots />

                {editingBio ? (
                  <View style={styles.bioEditWrap}>
                    <PixelField
                      testID="my-bio-field"
                      surface="card"
                      defaultValue={p?.bio ?? ''}
                      onChangeText={(text) => {
                        bioDraftRef.current = text;
                        setBioCount(text.length);
                      }}
                      maxLength={BIO_MAX_LENGTH}
                      currentLength={bioCount}
                      showCount
                      multiline
                      numberOfLines={3}
                      placeholder="자기소개를 입력하세요"
                      accessibilityLabel="자기소개"
                    />
                    <View style={styles.bioActions}>
                      <PixelButton label="취소" secondary disabled={savingBio} onPress={cancelBioEdit} />
                      <PixelButton label="저장" busy={savingBio} onPress={saveBio} />
                    </View>
                  </View>
                ) : (
                  <View style={styles.bioViewRow}>
                    <Text style={[styles.bio, { color: p?.bio ? colors.fg : colors.sub, fontFamily: fonts.body }]}>
                      {p?.bio || '자기소개가 없어요'}
                    </Text>
                    <Pressable
                      onPress={startBioEdit}
                      accessibilityRole="button"
                      accessibilityLabel="자기소개 수정"
                      style={({ pressed }) => [
                        styles.textBtn,
                        { backgroundColor: pressed ? colors.chip : 'transparent' },
                      ]}
                    >
                      <Text style={[styles.textBtnLabel, { color: colors.fg, fontFamily: fonts.display }]}>수정</Text>
                    </Pressable>
                  </View>
                )}
              </PixelFrame>

              {/* 프로필 아래 4칸 바로 가기 (결정 3 · D1) */}
              <View style={styles.quickRow} accessibilityLabel="바로 가기">
                {QUICK_MENU.map((m) => (
                  <Pressable
                    key={m.label}
                    onPress={() => router.push(m.href)}
                    accessibilityRole="button"
                    accessibilityLabel={m.label}
                    style={({ pressed }) => [
                      styles.quickTile,
                      { backgroundColor: colors.chip, opacity: pressed ? 0.78 : 1 },
                    ]}
                  >
                    <PixelGlyph name={m.icon} size={24} />
                    <Text
                      numberOfLines={1}
                      style={[styles.quickLabel, { color: colors.fg, fontFamily: fonts.display }]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <PixelDots />

              {/* 기한 지난 할 일 */}
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                    기한 지난 할 일
                  </Text>
                  <Text style={[styles.sectionCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                    {overdueList.length}
                  </Text>
                </View>

                {overdueList.length === 0 ? (
                  <Text style={[styles.stateText, { color: colors.sub, fontFamily: fonts.body }]}>
                    기한 지난 할 일이 없어요.
                  </Text>
                ) : (
                  <View style={styles.overdueList}>
                    {overdueList.map((task, idx) => {
                      const cat = getCategory(task.category);
                      const meta = task.estimatedMinutes
                        ? `${cat.label} · ${task.estimatedMinutes}분 소요`
                        : cat.label;
                      const dueText = formatOverdueDeadline(task.deadline);

                      return (
                        <Fragment key={task.taskId}>
                          {idx > 0 ? <PixelDots /> : null}
                          <View testID={`overdue-row-${task.taskId}`} style={styles.overdueRow}>
                            <View style={styles.checkSlot}>
                              <PixelCheckbox
                                checked={false}
                                disabled={completingTaskId === task.taskId}
                                label={`${task.title} 완료`}
                                onChange={() => { void completeOverdue(task); }}
                              />
                            </View>
                            <PixelGlyph name={cat.catKey} cat={cat.catKey} size={24} />
                            <View style={styles.overdueMain}>
                              <Text numberOfLines={1} style={[styles.overdueTitle, { color: colors.fg, fontFamily: fonts.display }]}>
                                {task.title}
                              </Text>
                              <Text numberOfLines={1} style={[styles.overdueMeta, { color: colors.sub, fontFamily: fonts.body }]}>
                                {meta}
                              </Text>
                              <View style={styles.overdueFooter}>
                                {dueText ? (
                                  <Text style={[styles.overdueDue, { color: colors.warnText, fontFamily: fonts.chrome }]}>
                                    {dueText}
                                  </Text>
                                ) : null}
                                <View
                                  accessible
                                  accessibilityLabel={`완료하면 코인 ${OVERDUE_COIN}개`}
                                  style={styles.overdueCoin}
                                >
                                  <PixelGlyph name="coin" size={18} />
                                  <Text style={[styles.overdueCoinText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                                    +{OVERDUE_COIN}
                                  </Text>
                                </View>
                              </View>
                            </View>
                          </View>
                        </Fragment>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* 맨 아래 약관 글자 링크 2개 (결정 3) */}
              <View style={styles.legalRow}>
                <Pressable
                  onPress={() => { void Linking.openURL(TERMS_URL); }}
                  accessibilityRole="link"
                  accessibilityLabel="서비스 이용약관"
                  style={({ pressed }) => [
                    styles.legalBtn,
                    { backgroundColor: pressed ? colors.chip : 'transparent' },
                  ]}
                >
                  <Text style={[styles.legalText, { color: colors.sub, fontFamily: fonts.body }]}>
                    서비스 이용약관
                  </Text>
                </Pressable>
                <Text style={[styles.legalDot, { color: colors.sub, fontFamily: fonts.body }]}>·</Text>
                <Pressable
                  onPress={() => { void Linking.openURL(PRIVACY_URL); }}
                  accessibilityRole="link"
                  accessibilityLabel="개인정보처리방침"
                  style={({ pressed }) => [
                    styles.legalBtn,
                    { backgroundColor: pressed ? colors.chip : 'transparent' },
                  ]}
                >
                  <Text style={[styles.legalText, { color: colors.sub, fontFamily: fonts.body }]}>
                    개인정보처리방침
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  appBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  gearBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 24,
  },
  skeletonWrap: { gap: 16 },
  skeletonTextCol: { flex: 1, gap: 8 },
  skeletonLine: { borderRadius: 0 },
  skeletonRows: { gap: 0 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  skeletonIcon: { width: 24, height: 24, borderRadius: 0 },
  errorBox: {
    paddingVertical: 64,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 16, lineHeight: 22, textAlign: 'center' },
  errorSub: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 4 },
  profileCard: {
    padding: 16,
    gap: 12,
    borderRadius: 0,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarBox: { width: 52, height: 52, borderRadius: 0 },
  avatarImg: { width: 52, height: 52, borderRadius: 0 },
  avatarFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 22, lineHeight: 26 },
  profileText: { flex: 1, minWidth: 0, gap: 3 },
  nickname: { fontSize: 18, lineHeight: 24 },
  email: { fontSize: 12, lineHeight: 17 },
  bioViewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bio: { flex: 1, fontSize: 14, lineHeight: 20 },
  bioEditWrap: { gap: 10 },
  bioActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  textBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginRight: -8,
    borderRadius: 0,
  },
  textBtnLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickTile: {
    flex: 1,
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 0,
  },
  quickLabel: { fontSize: 12, lineHeight: 16 },
  entries: { gap: 12 },
  entryLabel: { flex: 1 },
  statsRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
    borderRadius: 0,
  },
  statsRowText: { flex: 1, minWidth: 0, gap: 3 },
  statsSub: { fontSize: 12, lineHeight: 18 },
  section: { gap: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    minHeight: 32,
  },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  sectionCount: { fontSize: 14, lineHeight: 20 },
  stateText: { fontSize: 13, lineHeight: 20, paddingVertical: 6 },
  inlineErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  overdueList: { gap: 0 },
  overdueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  checkSlot: {
    marginLeft: -14,
    marginRight: -12,
  },
  overdueMain: { flex: 1, minWidth: 0, gap: 3 },
  overdueTitle: { fontSize: 15, lineHeight: 20 },
  overdueMeta: { fontSize: 12, lineHeight: 17 },
  overdueFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  overdueDue: { fontSize: 12, lineHeight: 16 },
  overdueCoin: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  overdueCoinText: { fontSize: 12, lineHeight: 16 },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 6,
  },
  legalBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderRadius: 0,
  },
  legalText: { fontSize: 12, lineHeight: 16, textDecorationLine: 'underline' },
  legalDot: { fontSize: 12, lineHeight: 16 },
});
