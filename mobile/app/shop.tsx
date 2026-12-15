import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { equipItem, fetchCatalog, purchaseItem, unequipSlot } from '../src/api/shop';
import type { CatalogItem } from '../src/api/types';
import { useAuth } from '../src/auth/AuthContext';
import { CoinIcon } from '../src/components/common/CoinIcon';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { PixelSheet } from '../src/components/common/PixelSheet';
import TabStrip from '../src/components/common/TabStrip';
import { CelebrationOverlay } from '../src/components/fx/CelebrationOverlay';
import { useToast } from '../src/components/common/ToastProvider';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { ShopItemBigPreview, ShopItemThumb } from '../src/components/shop/ShopPreview';
import { useReduceMotion } from '../src/hooks/useAccessibilityFlag';
import { useContentFrame } from '../src/layout/useContentFrame';
import { keys } from '../src/query/keys';
import { useA11yPrefs, useSkinPreview } from '../src/theme/ThemeProvider';
import type { Equipments } from '../src/theme/compose';
import { useTheme } from '../src/theme/useTheme';

// 웹 SHOP_TABS 순서 대응 — 탭 키는 slot(스티커만 type)
const TABS = [
  { id: 'BACKGROUND', label: '배경' },
  { id: 'CHROME', label: '메뉴' },
  { id: 'POMODORO', label: '뽀모도로' },
  { id: 'PLANET', label: '행성' },
  { id: 'CELEBRATION', label: '축하' },
  { id: 'STICKER', label: '스티커' },
] as const;

type TabKey = (typeof TABS)[number]['id'];

const SLOT_KO: Record<string, string> = {
  BACKGROUND: '배경',
  CHROME: '메뉴',
  POMODORO: '뽀모도로',
  PLANET: '행성',
  CELEBRATION: '축하',
  STICKER: '스티커',
};

const WHERE_APP: Record<string, string> = {
  BACKGROUND: '화면 전체 색',
  CHROME: '머리줄과 탭바 색',
  POMODORO: '뽀모도로 화면과 위젯 색',
  PLANET: '홈 궤도선 · 브레인덤프 처리 화면',
  CELEBRATION: '오늘 할 일을 다 끝냈을 때',
  STICKER: '할 일과 아이디어에 붙여요',
};

/** 테마 미리보기를 지원하는 슬롯 — 화면 전체가 즉시 바뀐다 */
const PREVIEWABLE = new Set(['BACKGROUND', 'CHROME', 'POMODORO']);

function eul(word: string): string {
  if (!word) return '을(를)';
  const code = word.charCodeAt(word.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return `${word}${(code - 0xac00) % 28 !== 0 ? '을' : '를'}`;
  }
  return `${word}을(를)`;
}

type EquipmentAcknowledgement = {
  mutationId: number;
  accountKey: string;
  accountRevision: number;
  previewRevision: number;
  slot: string;
  expectedCode: string | null;
  refreshCompleted: boolean;
  resolve: (confirmed: boolean) => void;
};

function withoutPreviewSlot(current: Equipments, slot: string): Equipments {
  if (!current?.[slot]) return current;
  const next = { ...current };
  delete next[slot];
  return Object.keys(next).length > 0 ? next : null;
}

export default function ShopScreen() {
  const { colors, fonts, scheme } = useTheme();
  const { contrastMode } = useA11yPrefs();
  const highContrastOn = contrastMode === 'high';
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { me, refresh } = useAuth();
  const { preview, setPreview } = useSkinPreview();
  const reduceMotion = useReduceMotion();
  const catalog = useQuery({ queryKey: keys.catalog, queryFn: fetchCatalog });

  const [tab, setTab] = useState<TabKey>('BACKGROUND');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const productSheet = useRef<BottomSheetModal>(null);
  const mountedRef = useRef(true);
  const mutationInFlightRef = useRef(false);
  const mutationSequenceRef = useRef(0);
  const previewRevisionRef = useRef(0);
  const accountRef = useRef({ key: me?.email ?? null, revision: 0 });
  const actualEquipmentsRef = useRef(me?.equipments ?? {});
  const acknowledgementRef = useRef<EquipmentAcknowledgement | null>(null);

  const resolveAcknowledgementFromActual = useCallback(() => {
    const acknowledgement = acknowledgementRef.current;
    if (!acknowledgement?.refreshCompleted) return;
    const account = accountRef.current;
    const sameMutation = acknowledgement.mutationId === mutationSequenceRef.current;
    const sameAccount = account.key === acknowledgement.accountKey
      && account.revision === acknowledgement.accountRevision;
    const actualCode = actualEquipmentsRef.current[acknowledgement.slot] ?? null;
    if (!sameMutation || !sameAccount || actualCode !== acknowledgement.expectedCode) return;
    acknowledgementRef.current = null;
    acknowledgement.resolve(true);
  }, []);

  const cancelAcknowledgement = useCallback((mutationId?: number) => {
    const acknowledgement = acknowledgementRef.current;
    if (!acknowledgement || (mutationId !== undefined && acknowledgement.mutationId !== mutationId)) return;
    acknowledgementRef.current = null;
    acknowledgement.resolve(false);
  }, []);

  useLayoutEffect(() => {
    const key = me?.email ?? null;
    if (accountRef.current.key !== key) {
      accountRef.current = { key, revision: accountRef.current.revision + 1 };
    }
    actualEquipmentsRef.current = me?.equipments ?? {};
    const acknowledgement = acknowledgementRef.current;
    if (acknowledgement) {
      const account = accountRef.current;
      if (account.key !== acknowledgement.accountKey || account.revision !== acknowledgement.accountRevision) {
        cancelAcknowledgement();
      } else {
        resolveAcknowledgementFromActual();
      }
    }
  }, [cancelAcknowledgement, me, resolveAcknowledgementFromActual]);

  const updatePreview = useCallback((next: React.SetStateAction<Equipments>) => {
    previewRevisionRef.current += 1;
    setPreview(next);
  }, [setPreview]);

  // 화면을 벗어나면 실제 장착으로 되돌린다 (웹 applySkinsTransient와 같은 취지)
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelAcknowledgement();
      updatePreview(null);
    };
  }, [cancelAcknowledgement, updatePreview]);

  const allItems = useMemo(() => catalog.data?.items ?? [], [catalog.data]);

  const items = useMemo(() => {
    const filtered = tab === 'STICKER'
      ? allItems.filter((i) => i.type === 'STICKER')
      : allItems.filter((i) => i.slot === tab);
    // 웹 정렬: 보유(장착 우선) → 미보유(가격→이름)
    return [...filtered].sort((a, b) => {
      if (a.owned !== b.owned) return a.owned ? -1 : 1;
      if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;
      if (a.price !== b.price) return a.price - b.price;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [allItems, tab]);

  const ownedItems = useMemo(() => items.filter((i) => i.owned), [items]);
  const shopItems = useMemo(() => items.filter((i) => !i.owned), [items]);
  const groups = useMemo(() => {
    const result: { label: string | null; list: CatalogItem[] }[] = [];
    if (ownedItems.length && shopItems.length) {
      result.push({ label: '보유', list: ownedItems }, { label: '구매 가능', list: shopItems });
    } else if (items.length) {
      result.push({ label: null, list: items });
    }
    const rewards = (catalog.data?.earnedRewards ?? [])
      .filter((reward) => reward.slot === tab)
      .map((reward): CatalogItem => ({
        code: reward.code,
        name: reward.name,
        slot: reward.slot === 'STICKER' ? null : reward.slot,
        type: reward.slot === 'STICKER' ? 'STICKER' : 'THEME',
        description: `‘${reward.achievementTitle}’ 업적으로 획득`,
        equipped: reward.equipped,
        owned: true,
        tier: 'COLOR',
        price: 0,
      }));
    if (rewards.length) result.push({ label: '업적으로 획득', list: rewards });
    return result;
  }, [items, ownedItems, shopItems, catalog.data, tab]);

  const selectedItem = selectedCode
    ? groups.flatMap(group => group.list).find(item => item.code === selectedCode)
    : null;

  const coin = catalog.data?.coinBalance ?? 0;
  const hasCatalog = catalog.data != null;
  const actualEquipments = me?.equipments ?? {};

  const runMutation = async ({
    item,
    operation,
    expectedCode,
    errorMessage,
    onSuccess,
  }: {
    item: CatalogItem;
    operation: () => Promise<unknown>;
    expectedCode: string | null;
    errorMessage: string;
    onSuccess?: () => void;
  }) => {
    if (mutationInFlightRef.current) return;

    const account = accountRef.current;
    const accountKey = account.key;
    if (!accountKey) return;
    mutationInFlightRef.current = true;
    const mutationId = ++mutationSequenceRef.current;
    const previewRevision = previewRevisionRef.current;
    cancelAcknowledgement();
    setBusyCode(item.code);

    const isCurrent = () => {
      const currentAccount = accountRef.current;
      return mountedRef.current
        && mutationId === mutationSequenceRef.current
        && currentAccount.key === account.key
        && currentAccount.revision === account.revision;
    };

    try {
      await operation();
      if (!isCurrent()) return;
      onSuccess?.();
      void qc.invalidateQueries({ queryKey: keys.catalog });
      const confirmation = new Promise<boolean>((resolve) => {
        if (!item.slot) {
          resolve(false);
          return;
        }
        acknowledgementRef.current = {
          mutationId,
          accountKey,
          accountRevision: account.revision,
          previewRevision,
          slot: item.slot,
          expectedCode,
          refreshCompleted: false,
          resolve,
        };
      });
      void confirmation.then((confirmed) => {
        if (!confirmed || !isCurrent() || previewRevisionRef.current !== previewRevision || !item.slot) return;
        updatePreview((current) => withoutPreviewSlot(current, item.slot!));
      });
      await refresh();
      if (!isCurrent()) {
        cancelAcknowledgement(mutationId);
        return;
      }
      const acknowledgement = acknowledgementRef.current;
      if (acknowledgement?.mutationId === mutationId) acknowledgement.refreshCompleted = true;
      resolveAcknowledgementFromActual();
    } catch (error) {
      if (isCurrent()) toast.error(getApiErrorMessage(error, errorMessage));
    } finally {
      if (mutationId === mutationSequenceRef.current) {
        mutationInFlightRef.current = false;
        if (mountedRef.current) setBusyCode(null);
      }
    }
  };

  const confirmPurchase = async (item: CatalogItem) => {
    if (item.owned) return;
    const account = accountRef.current;
    const slotKey = item.type === 'STICKER' ? 'STICKER' : (item.slot ?? 'BACKGROUND');
    const note = item.type === 'THEME'
      ? '사면 바로 장착돼요.'
      : '할 일·아이디어에서 붙일 수 있어요.';
    const body = [
      `${item.name} · ${SLOT_KO[slotKey] ?? ''}`,
      `내 코인 ${coin.toLocaleString()} / 가격 -${item.price.toLocaleString()} / 구매 후 ${(coin - item.price).toLocaleString()}`,
      note,
    ].join('\n');

    const ok = await confirm({
      title: '상품 구매',
      body,
      cancelLabel: '취소',
      confirmLabel: '구매하기',
    });
    if (!ok) return;
    if (!mountedRef.current || accountRef.current.key !== account.key
      || accountRef.current.revision !== account.revision) return;

    await runMutation({
      item,
      operation: () => purchaseItem(item.code),
      expectedCode: item.type === 'THEME' ? item.code : null,
      errorMessage: '구매에 실패했어요.',
      onSuccess: () => {
        const suffix = item.type === 'THEME' ? ' 바로 장착했어요.' : '';
        toast.show(`${eul(item.name)} 샀어요.${suffix}`);
      },
    });
  };

  const toggleEquip = async (item: CatalogItem) => {
    await runMutation({
      item,
      operation: () => (item.equipped ? unequipSlot(item.slot!) : equipItem(item.code)),
      expectedCode: item.equipped ? null : item.code,
      errorMessage: '장착을 바꾸지 못했어요.',
    });
  };

  const toggleTryOn = (item: CatalogItem) => {
    if (!item.slot || !PREVIEWABLE.has(item.slot)) return;
    const wasPreviewed = preview?.[item.slot] === item.code;
    updatePreview((current) => {
      if (current?.[item.slot!] === item.code) return withoutPreviewSlot(current, item.slot!);
      return { ...(current ?? {}), [item.slot!]: item.code };
    });
    if (!wasPreviewed) {
      productSheet.current?.dismiss();
    }
  };

  const previewCodes = preview ? Object.values(preview).filter(Boolean) : [];
  const previewing = previewCodes.length > 0;
  const previewNames = useMemo(() => {
    if (!preview) return '';
    return Object.values(preview)
      .map((code) => allItems.find((i) => i.code === code)?.name ?? code)
      .join(', ');
  }, [allItems, preview]);

  const selectedSlotKey = selectedItem
    ? (selectedItem.type === 'STICKER' ? 'STICKER' : (selectedItem.slot ?? 'BACKGROUND'))
    : null;
  const selectedIsPreviewed = Boolean(
    selectedItem?.slot && preview?.[selectedItem.slot] === selectedItem.code,
  );
  const selectedShort = selectedItem ? !selectedItem.owned && selectedItem.price > coin : false;

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="상점"
        right={
          hasCatalog ? (
            <View style={styles.coinRow} accessible accessibilityLabel={`코인 ${coin.toLocaleString()}`}>
              <CoinIcon size={14} />
              <Text style={[styles.coin, { color: colors.fg, fontFamily: fonts.chrome }]}>
                {coin.toLocaleString()}
              </Text>
            </View>
          ) : null
        }
      />

      {catalog.isLoading && !hasCatalog ? (
        <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}>
          <View style={[styles.skeletonTabs, { backgroundColor: colors.chip }]} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Fragment key={i}>
              {i > 0 ? <PixelDots /> : null}
              <View style={styles.skeletonRow}>
                <View style={[styles.skeletonThumb, { backgroundColor: colors.chip }]} />
                <View style={styles.skeletonCol}>
                  <View style={[styles.skeletonTitle, { backgroundColor: colors.chip }]} />
                  <View style={[styles.skeletonSub, { backgroundColor: colors.chip }]} />
                </View>
                <View style={[styles.skeletonPrice, { backgroundColor: colors.chip }]} />
              </View>
            </Fragment>
          ))}
        </ScrollView>
      ) : catalog.isError || !hasCatalog ? (
        <View style={[styles.stateBox, frame]} accessibilityRole="alert">
          <Text style={[styles.stateTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            상점을 불러오지 못했어요.
          </Text>
          <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
            연결을 확인한 뒤 다시 시도해 주세요.
          </Text>
          <PixelButton
            label="다시 시도"
            secondary
            onPress={() => { void catalog.refetch(); }}
            style={styles.retryBtn}
          />
        </View>
      ) : (
        <>
          <View style={[styles.tabWrap, frame]}>
            <TabStrip
              tabs={TABS}
              value={tab}
              onChange={setTab}
              label="상품 종류"
            />
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.body,
              frame,
              { paddingBottom: insets.bottom + (previewing ? 96 : 36) },
            ]}
          >
            {tab === 'CELEBRATION' ? (
              <View style={styles.motionNotice}>
                {reduceMotion ? (
                  <>
                    <Text style={[styles.motionWarn, { color: colors.warnText, fontFamily: fonts.body }]}>
                      이 기기는 &apos;애니메이션 줄이기&apos;가 켜져 있어 완료 축하가 움직이지 않아요.
                    </Text>
                    <Text style={[styles.motionSub, { color: colors.sub, fontFamily: fonts.body }]}>
                      설정 위치 — 모바일: 접근성 &gt; 모션
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.motionSub, { color: colors.sub, fontFamily: fonts.body }]}>
                    완료 축하는 기기의 모션 설정을 따라요. &apos;애니메이션 줄이기&apos;가 켜져 있으면 움직임 없이 보여요.
                  </Text>
                )}
              </View>
            ) : null}

            {groups.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={[styles.stateSub, { color: colors.sub, fontFamily: fonts.body }]}>
                  이 탭에는 상품이 없어요.
                </Text>
              </View>
            ) : (
              groups.map((group, groupIdx) => (
                <View key={group.label ?? 'all'} style={styles.group}>
                  {group.label ? (
                    <>
                      {groupIdx > 0 ? <PixelDots style={styles.groupSep} /> : null}
                      <View style={styles.groupHeader}>
                        <Text accessibilityRole="header" style={[styles.groupTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                          {group.label}
                        </Text>
                        <Text style={[styles.groupCount, { color: colors.sub, fontFamily: fonts.chrome }]}>
                          {group.list.length}
                        </Text>
                      </View>
                    </>
                  ) : null}
                  <PixelDots />
                  {group.list.map((item, idx) => {
                    const isPreviewed = Boolean(item.slot && preview?.[item.slot] === item.code);
                    const isShort = !item.owned && item.price > coin;
                    const primaryTag = isPreviewed
                      ? { label: '입혀 보는 중', bg: colors.fg, fg: colors.bg }
                      : item.equipped
                        ? { label: '장착 중', bg: colors.accentSoft, fg: colors.onAccentSoft }
                        : item.owned
                          ? { label: '보유', bg: colors.chip, fg: colors.subOnChip }
                          : item.tier === 'CONCEPT' && item.type !== 'STICKER'
                            ? { label: '컨셉', bg: colors.chip, fg: colors.subOnChip }
                            : null;

                    return (
                      <Fragment key={item.code}>
                        {idx > 0 ? <PixelDots /> : null}
                        <Pressable
                          testID={`shop-row-${item.code}`}
                          onPress={() => {
                            setSelectedCode(item.code);
                            productSheet.current?.present();
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={item.name}
                          accessibilityHint={group.label === '업적으로 획득' ? item.description : undefined}
                          style={({ pressed }) => [
                            styles.itemRow,
                            { backgroundColor: pressed ? colors.chip : 'transparent' },
                          ]}
                        >
                          <ShopItemThumb
                            item={item}
                            scheme={scheme}
                            actualEquipments={actualEquipments}
                            highContrast={highContrastOn}
                          />
                          <View style={styles.itemText}>
                            <View style={styles.itemTitleRow}>
                              <Text numberOfLines={1} style={[styles.itemName, { color: colors.fg, fontFamily: fonts.display }]}>
                                {item.name}
                              </Text>
                              {primaryTag ? (
                                <View style={[styles.tag, { backgroundColor: primaryTag.bg }]}>
                                  <Text style={[styles.tagText, { color: primaryTag.fg, fontFamily: fonts.chrome }]}>
                                    {primaryTag.label}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text numberOfLines={2} style={[styles.itemDesc, { color: colors.sub, fontFamily: fonts.body }]}>
                              {item.description}
                            </Text>
                          </View>
                          {!item.owned ? (
                            <View style={styles.priceCol}>
                              <View style={[styles.priceRow, isShort && styles.priceShort]}>
                                <CoinIcon size={13} />
                                <Text
                                  style={[
                                    styles.priceText,
                                    { color: isShort ? colors.sub : colors.fg, fontFamily: fonts.chrome },
                                  ]}
                                >
                                  {item.price.toLocaleString()}
                                </Text>
                              </View>
                              {isShort ? (
                                <Text style={[styles.lackSmall, { color: colors.sub, fontFamily: fonts.body }]}>
                                  {(item.price - coin).toLocaleString()} 모자라요
                                </Text>
                              ) : null}
                            </View>
                          ) : null}
                        </Pressable>
                      </Fragment>
                    );
                  })}
                  <PixelDots />
                </View>
              ))
            )}

            <View style={styles.credits}>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="아이콘 출처"
                onPress={() => {
                  void Linking.openURL('https://dumpit.kr/licenses/icons-essential.txt')
                    .catch(() => toast.error('출처 링크를 열지 못했어요.'));
                }}
                style={styles.creditLink}
              >
                <Text style={[styles.creditText, { color: colors.sub, fontFamily: fonts.body }]}>
                  아이콘 출처
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="HackerNoon·Streamline 아이콘 출처"
                onPress={() => {
                  void Linking.openURL('https://dumpit.kr/licenses/pixel-icons.txt')
                    .catch(() => toast.error('출처 링크를 열지 못했어요.'));
                }}
                style={styles.creditLink}
              >
                <Text style={[styles.creditText, { color: colors.sub, fontFamily: fonts.body }]}>
                  아이콘: HackerNoon·Streamline(CC BY 4.0)
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </>
      )}

      {previewing ? (
        <View
          testID="shop-preview-strip"
          style={[
            styles.previewBar,
            { backgroundColor: colors.chip, borderTopColor: colors.pxLine, paddingBottom: insets.bottom + 10 },
          ]}
        >
          <View style={[styles.previewBarContent, frame]}>
            <Text
              numberOfLines={2}
              style={[styles.previewBarText, { color: colors.fg, fontFamily: fonts.body }]}
            >
              입혀 보는 중 · {previewNames} · 아직 장착되지 않았어요
            </Text>
            <Pressable
              onPress={() => updatePreview(null)}
              accessibilityRole="button"
              accessibilityLabel="원래대로"
              style={({ pressed }) => [
                styles.resetBtn,
                { backgroundColor: pressed ? colors.card : 'transparent' },
              ]}
            >
              <Text style={[styles.resetText, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                원래대로
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <PixelSheet
        ref={productSheet}
        title={selectedItem?.name ?? '상품 보기'}
        closeLabel="상품 보기 닫기"
        maxHeightRatio={0.85}
        contentPad={20}
      >
        {selectedItem && selectedSlotKey ? (
          <View style={styles.sheetBody}>
            <ShopItemBigPreview
              item={selectedItem}
              scheme={scheme}
              actualEquipments={actualEquipments}
              highContrast={highContrastOn}
            />

            {selectedItem.slot === 'BACKGROUND' ? (
              <Text style={[styles.sheetHint, { color: colors.sub, fontFamily: fonts.body }]}>
                뽀모도로 스킨이 없으면 뽀모도로도 이 색을 따라가요.
              </Text>
            ) : null}

            <View style={styles.sheetMetaBlock}>
              <View style={styles.sheetTagRow}>
                <Text style={[styles.sheetMeta, { color: colors.sub, fontFamily: fonts.body }]}>
                  {SLOT_KO[selectedSlotKey]} · {WHERE_APP[selectedSlotKey]}
                </Text>
                {selectedItem.tier === 'CONCEPT' && selectedItem.type !== 'STICKER' ? (
                  <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                    <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>컨셉</Text>
                  </View>
                ) : null}
                {selectedItem.equipped ? (
                  <View style={[styles.tag, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.tagText, { color: colors.onAccentSoft, fontFamily: fonts.chrome }]}>장착 중</Text>
                  </View>
                ) : selectedItem.owned ? (
                  <View style={[styles.tag, { backgroundColor: colors.chip }]}>
                    <Text style={[styles.tagText, { color: colors.subOnChip, fontFamily: fonts.chrome }]}>보유</Text>
                  </View>
                ) : null}
                {selectedIsPreviewed ? (
                  <View style={[styles.tag, { backgroundColor: colors.fg }]}>
                    <Text style={[styles.tagText, { color: colors.bg, fontFamily: fonts.chrome }]}>입혀 보는 중</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.sheetDesc, { color: colors.fg, fontFamily: fonts.body }]}>
                {selectedItem.description}
              </Text>
            </View>

            {selectedShort ? (
              <View style={styles.shortBlock}>
                <Text style={[styles.lackDanger, { color: colors.dangerText, fontFamily: fonts.body }]}>
                  {(selectedItem.price - coin).toLocaleString()}코인이 모자라요.
                </Text>
                <Text style={[styles.sheetHint, { color: colors.sub, fontFamily: fonts.body }]}>
                  코인은 할 일을 끝내거나 뽀모도로를 마치면 모여요.
                </Text>
              </View>
            ) : null}

            <PixelDots />

            <View style={styles.sheetActions}>
              <View style={styles.sheetLeftActions}>
                {!selectedItem.owned ? (
                  <View style={styles.priceRow}>
                    <CoinIcon size={14} />
                    <Text style={[styles.sheetPrice, { color: selectedShort ? colors.sub : colors.fg, fontFamily: fonts.chrome }]}>
                      {selectedItem.price.toLocaleString()}
                    </Text>
                  </View>
                ) : null}

                {selectedItem.slot && PREVIEWABLE.has(selectedItem.slot) && !selectedItem.equipped ? (
                  <Pressable
                    onPress={() => toggleTryOn(selectedItem)}
                    accessibilityRole="button"
                    accessibilityLabel={selectedIsPreviewed ? '입혀 보기 해제' : '화면에 입혀 보기'}
                    style={({ pressed }) => [
                      styles.sheetTextBtn,
                      { backgroundColor: pressed ? colors.chip : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.sheetTextBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                      {selectedIsPreviewed ? '입혀 보기 해제' : '화면에 입혀 보기'}
                    </Text>
                  </Pressable>
                ) : null}

                {selectedItem.slot === 'CELEBRATION' ? (
                  <Pressable
                    onPress={() => setPlaying(selectedItem.code)}
                    accessibilityRole="button"
                    accessibilityLabel="재생"
                    style={({ pressed }) => [
                      styles.sheetTextBtn,
                      { backgroundColor: pressed ? colors.chip : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.sheetTextBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                      재생
                    </Text>
                  </Pressable>
                ) : null}

                {selectedItem.owned && selectedItem.type === 'STICKER' ? (
                  <Text style={[styles.sheetHint, { color: colors.sub, fontFamily: fonts.body }]}>
                    할 일·아이디어에서 붙여요.
                  </Text>
                ) : null}
              </View>

              <View style={styles.sheetRightActions}>
                {!selectedItem.owned ? (
                  selectedShort ? (
                    <PixelButton
                      label="코인 부족"
                      secondary
                      disabled
                      onPress={() => {}}
                    />
                  ) : (
                    <PixelButton
                      label="구매"
                      onPress={() => { void confirmPurchase(selectedItem); }}
                      busy={busyCode === selectedItem.code}
                      disabled={busyCode !== null}
                    />
                  )
                ) : selectedItem.type === 'THEME' ? (
                  selectedItem.equipped ? (
                    <Pressable
                      onPress={busyCode !== null ? undefined : () => { void toggleEquip(selectedItem); }}
                      disabled={busyCode !== null}
                      accessibilityRole="button"
                      accessibilityLabel="기본으로"
                      accessibilityState={{ disabled: busyCode !== null }}
                      style={({ pressed }) => [
                        styles.sheetTextBtn,
                        { backgroundColor: pressed && busyCode === null ? colors.chip : 'transparent', opacity: busyCode !== null ? 0.45 : 1 },
                      ]}
                    >
                      <Text style={[styles.sheetTextBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                        {busyCode === selectedItem.code ? '바꾸는 중…' : '기본으로'}
                      </Text>
                    </Pressable>
                  ) : (
                    <PixelButton
                      label={busyCode === selectedItem.code ? '바꾸는 중…' : '장착하기'}
                      onPress={() => { void toggleEquip(selectedItem); }}
                      busy={busyCode === selectedItem.code}
                      disabled={busyCode !== null}
                    />
                  )
                ) : null}
              </View>
            </View>
          </View>
        ) : null}
      </PixelSheet>

      {playing ? <CelebrationOverlay codeOverride={playing} onDone={() => setPlaying(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coin: { fontSize: 13, lineHeight: 18 },
  tabWrap: { paddingTop: 6, paddingBottom: 4 },
  body: { paddingHorizontal: 16, paddingTop: 4, gap: 10 },
  motionNotice: { gap: 2, paddingVertical: 4 },
  motionWarn: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  motionSub: { fontSize: 12, lineHeight: 18 },
  group: { gap: 0 },
  groupSep: { marginTop: 10 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    paddingTop: 10,
    paddingBottom: 6,
  },
  groupTitle: { fontSize: 14, lineHeight: 20 },
  groupCount: { fontSize: 13, lineHeight: 18 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 2,
    minHeight: 84,
    borderRadius: 0,
  },
  itemText: { flex: 1, minWidth: 0, gap: 4 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  itemName: { fontSize: 15, lineHeight: 21, flexShrink: 1 },
  itemDesc: { fontSize: 12, lineHeight: 17 },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 0 },
  tagText: { fontSize: 12, lineHeight: 16 },
  priceCol: { alignItems: 'flex-end', gap: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  priceShort: { opacity: 0.6 },
  priceText: { fontSize: 14, lineHeight: 20 },
  lackSmall: { fontSize: 12, lineHeight: 16 },
  credits: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8 },
  creditLink: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  creditText: { fontSize: 12, lineHeight: 18, textDecorationLine: 'underline' },
  emptyWrap: { paddingVertical: 32, alignItems: 'center' },
  stateBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 6 },
  stateTitle: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  stateSub: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  retryBtn: { marginTop: 8 },
  skeletonTabs: { height: 36, width: '100%', marginVertical: 6 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  skeletonThumb: { width: 64, height: 64 },
  skeletonCol: { flex: 1, gap: 8 },
  skeletonTitle: { height: 16, width: '42%' },
  skeletonSub: { height: 12, width: '74%' },
  skeletonPrice: { width: 48, height: 16 },
  previewBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 2,
  },
  previewBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
  },
  previewBarText: { fontSize: 12, lineHeight: 18, flex: 1 },
  resetBtn: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
  },
  resetText: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  sheetBody: { gap: 12 },
  sheetMetaBlock: { gap: 6 },
  sheetTagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  sheetMeta: { fontSize: 12, lineHeight: 18 },
  sheetDesc: { fontSize: 14, lineHeight: 20 },
  sheetHint: { fontSize: 12, lineHeight: 18 },
  shortBlock: { gap: 2 },
  lackDanger: { fontSize: 13, lineHeight: 19, fontWeight: '700' },
  sheetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  sheetLeftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  sheetRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetPrice: { fontSize: 16, lineHeight: 22 },
  sheetTextBtn: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    justifyContent: 'center',
    borderRadius: 0,
  },
  sheetTextBtnLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
});
