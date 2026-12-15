import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { equipItem, unequipSlot } from '../src/api/shop';
import type { AchievementItem } from '../src/api/types';
import { PIXEL_ICONS, type PixelCatKey, type PixelIconName as PixelGlyphName } from '../src/assets/pixel/icons.generated';
import { useAuth } from '../src/auth/AuthContext';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelDots from '../src/components/common/PixelDots';
import PixelGlyph from '../src/components/common/PixelGlyph';
import { useToast } from '../src/components/common/ToastProvider';
import { useContentFrame } from '../src/layout/useContentFrame';
import { PixelProgressCells } from '../src/my/PixelProgressCells';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { filledCells, formatAchievedDate } from '../src/my/stats';
import { useMyAchievements } from '../src/query/hooks';
import { keys } from '../src/query/keys';
import { PLANET_SPRITES } from '../src/shop/spriteRegistry';
import { SpriteImage } from '../src/components/shop/SpriteImage';
import { STICKER_SPRITES } from '../src/tasks/stickers';
import { useTheme } from '../src/theme/useTheme';

function resolveAchievementIcon(iconName: string | null | undefined): { name: PixelGlyphName; cat?: PixelCatKey } {
  const key = typeof iconName === 'string' ? iconName.replace(/^[ai]-/, '') : '';
  if (key && Object.prototype.hasOwnProperty.call(PIXEL_ICONS, key)) {
    const name = key as PixelGlyphName;
    const icon = PIXEL_ICONS[name];
    return { name, cat: icon.kind === 'cat' ? (name as PixelCatKey) : undefined };
  }
  return { name: 'sparkle' };
}

export default function AchievementsScreen() {
  const { colors, fonts } = useTheme();
  const frame = useContentFrame();
  const toast = useToast();
  const qc = useQueryClient();
  const { me, refresh } = useAuth();
  const insets = useSafeAreaInsets();
  const achievements = useMyAchievements();
  const [equippingCode, setEquippingCode] = useState<string | null>(null);
  const [planetOverride, setPlanetOverride] = useState<{ base: string | null; value: string | null } | null>(null);
  const serverPlanet = me?.equipments?.PLANET ?? null;
  const equippedPlanet = planetOverride && planetOverride.base === serverPlanet
    ? planetOverride.value
    : serverPlanet;

  const togglePlanetEquip = async (item: AchievementItem) => {
    const rewardCode = item.rewardItemCode ?? item.rewardCode;
    if (!rewardCode || equippingCode) return;
    const isEquipped = equippedPlanet === rewardCode;
    setEquippingCode(rewardCode);
    try {
      if (isEquipped) {
        await unequipSlot('PLANET');
        setPlanetOverride({ base: serverPlanet, value: null });
        toast.show('기본 행성으로 되돌렸어요.');
      } else {
        await equipItem(rewardCode);
        setPlanetOverride({ base: serverPlanet, value: rewardCode });
        toast.show('행성을 장착했어요.');
      }
      qc.invalidateQueries({ queryKey: keys.catalog });
      await refresh();
    } catch {
      toast.error('장착을 바꾸지 못했어요.');
    } finally {
      setEquippingCode(null);
    }
  };

  const achData = achievements.data;
  const achItems = Array.isArray(achData?.items) ? achData.items : [];
  const inProgressAchievements = achItems.filter((a) => !a.achieved);
  const achievedAchievements = achItems.filter((a) => a.achieved);
  const achTotal = achData?.totalCount ?? achItems.length;
  const achDoneCount = achData?.achievedCount ?? achievedAchievements.length;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="업적" />
      <ScrollView
        contentContainerStyle={[frame, { paddingTop: 16, paddingBottom: insets.bottom + 40 }]}
        refreshControl={
          <RefreshControl refreshing={Boolean(achievements.isRefetching)} onRefresh={() => achievements.refetch()} />
        }
      >
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
              업적
            </Text>
            {achData ? (
              <Text style={[styles.sectionCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                {achDoneCount} / {achTotal}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.sectionHint, { color: colors.sub, fontFamily: fonts.body }]}>
            업적을 이루면 상점에서 살 수 없는 꾸미기를 하나씩 받아요.
          </Text>

          {achievements.isLoading && !achData ? (
            <Text style={[styles.stateText, { color: colors.sub, fontFamily: fonts.body }]}>
              업적을 불러오는 중...
            </Text>
          ) : achievements.isError && !achData ? (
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
          ) : (
            <View style={styles.achGroups}>
              {inProgressAchievements.length > 0 ? (
                <View style={styles.achGroup}>
                  <View style={styles.subHead}>
                    <Text style={[styles.subHeadTitle, { color: colors.sub, fontFamily: fonts.displayBold }]}>
                      진행 중
                    </Text>
                    <Text style={[styles.subHeadCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                      {inProgressAchievements.length}
                    </Text>
                  </View>
                  {inProgressAchievements.map((item, idx) => {
                    const ico = resolveAchievementIcon(item.icon);
                    const filled = filledCells(item.current, item.target, 20);
                    return (
                      <Fragment key={item.code}>
                        {idx > 0 ? <PixelDots /> : null}
                        <View testID={`ach-row-${item.code}`} style={styles.achRow}>
                          <PixelGlyph name={ico.name} cat={ico.cat} size={24} />
                          <View style={styles.achMain}>
                            <Text style={[styles.achTitle, { color: colors.fg, fontFamily: fonts.display }]}>
                              {item.title}
                            </Text>
                            <View style={styles.achProgressLine}>
                              <PixelProgressCells
                                testID={`ach-bar-${item.code}`}
                                filled={filled}
                                label={`${item.title} 진행도`}
                                valueNow={item.current}
                                valueMax={item.target}
                                style={styles.achBar}
                              />
                              <Text style={[styles.achProgressText, { color: colors.fg, fontFamily: fonts.chrome }]}>
                                {item.current} / {item.target}{item.unit || ''}
                              </Text>
                            </View>
                          </View>
                          <View
                            accessible
                            accessibilityRole="image"
                            accessibilityLabel="꾸미기 — 아직 받지 않음"
                            style={[styles.rewardSlotPending, { borderColor: colors.pxDot }]}
                          >
                            <Text style={[styles.rewardQuestion, { color: colors.sub, fontFamily: fonts.chrome }]}>?</Text>
                          </View>
                        </View>
                      </Fragment>
                    );
                  })}
                </View>
              ) : null}

              {achievedAchievements.length > 0 ? (
                <View style={styles.achGroup}>
                  <View style={styles.subHead}>
                    <Text style={[styles.subHeadTitle, { color: colors.sub, fontFamily: fonts.displayBold }]}>
                      이룬 업적
                    </Text>
                    <Text style={[styles.subHeadCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                      {achievedAchievements.length}
                    </Text>
                  </View>
                  {achievedAchievements.map((item, idx) => {
                    const ico = resolveAchievementIcon(item.icon);
                    const rewardCode = item.rewardItemCode ?? item.rewardCode ?? null;
                    const rewardName = item.rewardItemName ?? item.rewardName ?? null;
                    const isPlanet = item.rewardSlot === 'PLANET' || Boolean(rewardCode?.startsWith('planet.'));
                    const sprite = rewardCode ? (PLANET_SPRITES[rewardCode] ?? STICKER_SPRITES[rewardCode] ?? null) : null;
                    const rewardAlt = rewardName ?? sprite?.name ?? '전용 꾸미기';
                    const isEquipped = isPlanet && Boolean(rewardCode) && equippedPlanet === rewardCode;
                    const isBusy = Boolean(rewardCode) && equippingCode === rewardCode;

                    return (
                      <Fragment key={item.code}>
                        {idx > 0 ? <PixelDots /> : null}
                        <View testID={`ach-row-${item.code}`} style={styles.achRow}>
                          <PixelGlyph name={ico.name} cat={ico.cat} size={24} />
                          <View style={styles.achMain}>
                            <Text style={[styles.achTitle, { color: colors.fg, fontFamily: fonts.display }]}>
                              {item.title}
                            </Text>
                            <Text style={[styles.achDoneMeta, { color: colors.sub, fontFamily: fonts.body }]}>
                              {formatAchievedDate(item.achievedAt)}{rewardName ? ` · ${rewardName}` : ''}
                            </Text>
                          </View>
                          {isPlanet && rewardCode ? (
                            <Pressable
                              onPress={() => { void togglePlanetEquip(item); }}
                              disabled={equippingCode !== null}
                              accessibilityRole="button"
                              accessibilityLabel={`${rewardAlt} ${isEquipped ? '장착 해제' : '장착'}`}
                              accessibilityState={{ selected: isEquipped, disabled: equippingCode !== null, busy: isBusy }}
                              style={({ pressed }) => [
                                styles.equipBtn,
                                { backgroundColor: pressed ? colors.chip : 'transparent', opacity: isBusy ? 0.5 : 1 },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.equipBtnText,
                                  {
                                    color: isEquipped ? colors.accentText : colors.fg,
                                    fontFamily: isEquipped ? fonts.displayBold : fonts.display,
                                  },
                                ]}
                              >
                                {isEquipped ? '장착 중' : '장착'}
                              </Text>
                            </Pressable>
                          ) : null}
                          <View
                            accessible
                            accessibilityRole="image"
                            accessibilityLabel={rewardAlt}
                            style={[styles.rewardSlotEarned, { backgroundColor: colors.chip }]}
                          >
                            {sprite?.img ? (
                              <SpriteImage sprite={sprite} size={32} />
                            ) : (
                              <PixelGlyph name="sparkle" size={24} />
                            )}
                          </View>
                        </View>
                      </Fragment>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  textBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginRight: -8,
    borderRadius: 0,
  },
  textBtnLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  section: { gap: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    minHeight: 32,
  },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  sectionCount: { fontSize: 14, lineHeight: 20 },
  sectionHint: { fontSize: 12, lineHeight: 18 },
  stateText: { fontSize: 13, lineHeight: 20, paddingVertical: 6 },
  inlineErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  achGroups: { gap: 14 },
  achGroup: { gap: 0 },
  subHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    paddingTop: 4,
    paddingBottom: 6,
  },
  subHeadTitle: { fontSize: 13, lineHeight: 18 },
  subHeadCount: { fontSize: 12, lineHeight: 16 },
  achRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    minHeight: 56,
  },
  achMain: { flex: 1, minWidth: 0, gap: 5 },
  achTitle: { fontSize: 14, lineHeight: 20 },
  achProgressLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  achBar: { flex: 1 },
  achProgressText: { flexShrink: 0, fontSize: 12, lineHeight: 16 },
  achDoneMeta: { fontSize: 12, lineHeight: 17 },
  rewardSlotPending: {
    width: 32,
    height: 32,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardQuestion: { fontSize: 14, lineHeight: 18 },
  rewardSlotEarned: {
    width: 32,
    height: 32,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  equipBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderRadius: 0,
  },
  equipBtnText: { fontSize: 12, lineHeight: 16, textDecorationLine: 'underline' },
});
