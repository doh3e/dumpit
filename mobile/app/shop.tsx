import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { equipItem, fetchCatalog, purchaseItem, unequipSlot } from '../src/api/shop';
import type { CatalogItem } from '../src/api/types';
import { useAuth } from '../src/auth/AuthContext';
import { celebrationFor } from '../src/celebration/registry';
import { CoinIcon } from '../src/components/common/CoinIcon';
import { PixelIcon } from '../src/components/common/PixelIcon';
import { CelebrationOverlay } from '../src/components/fx/CelebrationOverlay';
import { Chip } from '../src/components/retro/Chip';
import { RetroBadge } from '../src/components/retro/RetroBadge';
import { RetroButton } from '../src/components/retro/RetroButton';
import { RetroCard } from '../src/components/retro/RetroCard';
import { useToast } from '../src/components/retro/ToastProvider';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { PetVariantSheet } from '../src/components/shop/PetVariantSheet';
import { PixelSprite } from '../src/components/shop/PixelSprite';
import { keys } from '../src/query/keys';
import { useContentFrame } from '../src/layout/useContentFrame';
import { isPetStation, petSpriteFor } from '../src/shop/petSprites';
import { PLANET_SPRITES, STATION_SPRITES } from '../src/shop/spriteRegistry';
import { STICKER_SPRITES } from '../src/tasks/stickers';
import { useSkinPreview } from '../src/theme/ThemeProvider';
import type { Equipments } from '../src/theme/compose';
import { BG_SKINS, CHROME_SKINS, POMO_SKINS, skinKey } from '../src/theme/skins';
import { useTheme } from '../src/theme/useTheme';

// 웹 SHOP_TABS 순서 대응 — 탭 키는 slot(스티커만 type)
const TABS = [
  { key: 'BACKGROUND', label: '배경' },
  { key: 'CHROME', label: '크롬' },
  { key: 'POMODORO', label: '뽀모도로' },
  { key: 'PLANET', label: '행성' },
  { key: 'STATION', label: '정거장' },
  { key: 'CELEBRATION', label: '축하' },
  { key: 'STICKER', label: '스티커' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

/** 테마 슬롯은 스프라이트가 없으므로 스킨 팔레트에서 대표 색을 뽑아 보여준다 */
function swatchesFor(item: CatalogItem, scheme: 'light' | 'dark'): string[] | null {
  const key = skinKey(item.code);
  if (!key) return null;
  if (item.slot === 'BACKGROUND') {
    const p = BG_SKINS[key][scheme];
    return [p.bg!, p.accent!, p.accent2!];
  }
  if (item.slot === 'CHROME') {
    const c = CHROME_SKINS[key][scheme];
    return [c.chromeBg, c.chromeLine];
  }
  if (item.slot === 'POMODORO') {
    const p = POMO_SKINS[key][scheme];
    return [p.focus, p.rest];
  }
  return null;
}

function ItemPreview({ item, scheme, variant }: { item: CatalogItem; scheme: 'light' | 'dark'; variant?: string }) {
  const pet = petSpriteFor(item.code, variant);
  if (pet) return <PixelSprite sprite={pet} size={44} />;
  if (item.slot === 'PLANET' && PLANET_SPRITES[item.code]) {
    return <PixelSprite sprite={PLANET_SPRITES[item.code]} size={44} />;
  }
  if (item.slot === 'STATION' && STATION_SPRITES[item.code]) {
    return <PixelSprite sprite={STATION_SPRITES[item.code]} size={44} />;
  }
  if (item.type === 'STICKER' && STICKER_SPRITES[item.code]) {
    return <Image source={STICKER_SPRITES[item.code].img} style={{ width: 40, height: 40 }} resizeMode="contain" />;
  }
  if (item.slot === 'CELEBRATION') {
    return <Image source={celebrationFor(item.code).img} style={{ width: 40, height: 40 }} resizeMode="contain" />;
  }
  const swatches = swatchesFor(item, scheme);
  if (swatches) {
    return (
      <View style={styles.swatchWrap}>
        {swatches.map((c, i) => (
          <View key={i} style={[styles.swatch, { backgroundColor: c }]} />
        ))}
      </View>
    );
  }
  return <PixelIcon name="palette" size={26} />;
}

/** 테마 미리보기를 지원하는 슬롯 — 화면 전체가 즉시 바뀐다 */
const PREVIEWABLE = new Set(['BACKGROUND', 'CHROME', 'POMODORO']);

type PetSelection = { id: number; code: string; variant: string; accountKey: string; accountRevision: number };
type SavedPet = { variant: string; accountKey: string };

function hasPetVariants(item: CatalogItem): boolean {
  return isPetStation(item.code) && (item.variants?.length ?? 0) > 1;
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
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const qc = useQueryClient();
  const { me, refresh } = useAuth();
  const { preview, setPreview } = useSkinPreview();
  const catalog = useQuery({ queryKey: keys.catalog, queryFn: fetchCatalog });

  const [tab, setTab] = useState<TabKey>('BACKGROUND');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [petSelection, setPetSelection] = useState<PetSelection | null>(null);
  const [savedPets, setSavedPets] = useState<Record<string, SavedPet>>({});
  const petSheetRef = useRef<BottomSheetModal>(null);
  const petSessionRef = useRef(0);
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
      petSessionRef.current += 1;
      setPetSelection(null);
      setSavedPets({});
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

  const petSessionId = petSelection?.id;
  useEffect(() => {
    if (petSessionId !== undefined) petSheetRef.current?.present();
  }, [petSessionId]);

  // 두 서버 응답이 성공한 외형을 모두 확인할 때까지 늦은 응답의 표시 역전을 막는다.
  const confirmedCodes = Object.entries(savedPets).filter(([code, saved]) => {
    const item = catalog.data?.items.find((entry) => entry.code === code);
    return item?.owned && item.selectedVariant === saved.variant
      && me?.equipments.STATION === code && me.equipmentVariants?.STATION === saved.variant;
  }).map(([code]) => code);
  if (confirmedCodes.length > 0) {
    const next = { ...savedPets };
    for (const code of confirmedCodes) delete next[code];
    setSavedPets(next);
  }

  const items = useMemo(() => {
    const all = (catalog.data?.items ?? []).map((item) => savedPets[item.code] ? { ...item, owned: true } : item);
    const filtered = tab === 'STICKER'
      ? all.filter((i) => i.type === 'STICKER')
      : all.filter((i) => i.slot === tab);
    // 웹 정렬: 보유(장착 우선) → 미보유(가격→이름)
    return [...filtered].sort((a, b) => {
      if (a.owned !== b.owned) return a.owned ? -1 : 1;
      if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;
      if (a.price !== b.price) return a.price - b.price;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [catalog.data, savedPets, tab]);

  const coin = catalog.data?.coinBalance ?? 0;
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

  const rememberPet = (item: CatalogItem, variant?: string) => {
    if (!variant) return;
    const account = accountRef.current;
    if (!account.key) return;
    const accountKey = account.key;
    setSavedPets((current) => ({ ...current, [item.code]: { variant, accountKey } }));
  };

  const confirmPurchase = (item: CatalogItem, variant?: string) => {
    const account = accountRef.current;
    const session = petSessionRef.current;
    Alert.alert('구매', `"${item.name}"을(를) ${item.price}코인에 구매할까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '구매',
        onPress: async () => {
          if (!mountedRef.current || accountRef.current.key !== account.key
            || accountRef.current.revision !== account.revision || petSessionRef.current !== session) return;
          await runMutation({
            item,
            operation: () => variant === undefined ? purchaseItem(item.code) : purchaseItem(item.code, variant),
            expectedCode: item.type === 'THEME' ? item.code : null,
            errorMessage: '구매에 실패했어요.',
            onSuccess: () => {
              rememberPet(item, variant);
              toast.show(`구매 완료! ${item.type === 'THEME' ? '바로 장착했어요.' : ''}`);
            },
          });
        },
      },
    ]);
  };

  const toggleEquip = async (item: CatalogItem) => {
    await runMutation({
      item,
      operation: () => item.equipped ? unequipSlot(item.slot!) : equipItem(item.code),
      expectedCode: item.equipped ? null : item.code,
      errorMessage: '장착을 바꾸지 못했어요.',
    });
  };

  const petVariant = (item: CatalogItem) => {
    const saved = savedPets[item.code];
    if (saved && saved.accountKey === me?.email) return saved.variant;
    const candidate = item.selectedVariant
      ?? (me?.equipments.STATION === item.code ? me.equipmentVariants?.STATION : undefined);
    if (candidate && item.variants?.some((entry) => entry.code === candidate)) return candidate;
    return item.code === 'station.dog' ? 'golden-retriever' : 'ginger';
  };

  const openPet = (item: CatalogItem) => {
    const account = accountRef.current;
    if (!account.key || mutationInFlightRef.current) return;
    setPetSelection({ id: ++petSessionRef.current, code: item.code, variant: petVariant(item), accountKey: account.key, accountRevision: account.revision });
  };

  const dismissPet = (id: number) => {
    if (petSessionRef.current !== id) return;
    petSessionRef.current += 1;
    setPetSelection((current) => current?.id === id ? null : current);
  };

  const selectedPetItem = petSelection
    ? items.find((item) => item.code === petSelection.code) ?? null : null;
  const confirmPet = async () => {
    if (!petSelection || !selectedPetItem || mutationInFlightRef.current
      || !mountedRef.current || petSelection.id !== petSessionRef.current) return;
    const selection = petSelection;
    const account = accountRef.current;
    if (account.key !== selection.accountKey || account.revision !== selection.accountRevision) return;
    if (!selectedPetItem.variants?.some((entry) => entry.code === selection.variant)) return;
    if (!selectedPetItem.owned) {
      dismissPet(selection.id);
      confirmPurchase(selectedPetItem, selection.variant);
      return;
    }
    await runMutation({
      item: selectedPetItem,
      operation: () => equipItem(selectedPetItem.code, selection.variant),
      expectedCode: selectedPetItem.code,
      errorMessage: '외형을 바꾸지 못했어요.',
      onSuccess: () => {
        rememberPet(selectedPetItem, selection.variant);
        dismissPet(selection.id);
      },
    });
  };

  /** 카드를 누르면 미리보기 — 테마는 화면 전체에 임시 적용, 축하는 연출 재생 */
  const onPreview = (item: CatalogItem) => {
    if (hasPetVariants(item)) {
      openPet(item);
      return;
    }
    if (item.slot === 'CELEBRATION') {
      setPlaying(item.code);
      return;
    }
    if (!item.slot || !PREVIEWABLE.has(item.slot)) return;
    updatePreview((current) => {
      if (current?.[item.slot!] === item.code) return withoutPreviewSlot(current, item.slot!);
      return { ...(current ?? {}), [item.slot!]: item.code };
    });
  };

  const previewing = !!preview;

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="상점"
        icon={<PixelIcon name="cart" size={16} />}
        right={
          <View style={styles.coinRow}>
            <CoinIcon size={13} />
            <Text style={[styles.coin, { color: colors.fg, fontFamily: fonts.chrome }]}>{coin}</Text>
          </View>
        }
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar} contentContainerStyle={[styles.tabRow, frame]}>
        {TABS.map((t) => (
          <Chip appearance="refined" key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} />
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 32 }]}>
        {(PREVIEWABLE.has(tab) || tab === 'CELEBRATION') && (
          <Text style={[styles.notice, { color: colors.sub, fontFamily: fonts.body }]}>
            {tab === 'CELEBRATION' ? '카드를 누르면 연출을 미리 볼 수 있어요' : '카드를 누르면 화면에 미리 입혀봐요'}
          </Text>
        )}
        {items.map((item) => {
          const isPreviewed = !!item.slot && preview?.[item.slot] === item.code;
          return (
          <RetroCard appearance="refined" key={item.code} style={[styles.itemCard, isPreviewed && { borderColor: colors.accent2 }] as never}>
            <Pressable
              onPress={() => onPreview(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name} 미리보기`}
              style={({ pressed }) => [
                styles.previewBox,
                { backgroundColor: colors.chip, borderColor: pressed ? colors.fg : isPreviewed ? colors.accent2 : colors.line },
              ]}
            >
              <ItemPreview item={item} scheme={scheme} variant={petVariant(item)} />
            </Pressable>
            <View style={styles.itemText}>
              <View style={styles.itemTitleRow}>
                <Text numberOfLines={1} style={[styles.itemName, { color: colors.fg, fontFamily: fonts.display }]}>
                  {item.name}
                </Text>
                {item.tier === 'CONCEPT' && <RetroBadge text="컨셉" tone="sub" />}
                {item.equipped && <RetroBadge text="장착중" tone="accent" />}
                {isPreviewed && <RetroBadge text="미리보기" tone="sub" />}
              </View>
              <Text numberOfLines={2} style={[styles.itemDesc, { color: colors.sub, fontFamily: fonts.body }]}>
                {item.description}
              </Text>
            </View>
            <View style={styles.itemAction}>
              {hasPetVariants(item) && item.equipped && <RetroButton appearance="refined" label="해제" size="sm" variant="ghost" onPress={() => toggleEquip(item)} disabled={busyCode !== null} />}
              {!item.owned ? (
                <RetroButton appearance="refined"
                  label={String(item.price)}
                  icon={<CoinIcon size={12} />}
                  size="sm"
                  onPress={() => hasPetVariants(item) ? openPet(item) : confirmPurchase(item)}
                  busy={busyCode === item.code}
                  disabled={busyCode !== null || coin < item.price}
                />
              ) : item.type === 'THEME' ? (
                <RetroButton appearance="refined"
                  label={hasPetVariants(item) && item.equipped ? '외형 변경' : item.equipped ? '해제' : '장착'}
                  size="sm"
                  variant={item.equipped ? 'ghost' : 'focus'}
                  onPress={() => hasPetVariants(item) ? openPet(item) : toggleEquip(item)}
                  busy={busyCode === item.code}
                  disabled={busyCode !== null}
                />
              ) : (
                <Text style={[styles.ownedText, { color: colors.accent2Text, fontFamily: fonts.chrome }]}>보유중</Text>
              )}
            </View>
          </RetroCard>
          );
        })}
        <View style={styles.credits}>
          {[{ label: '동물 이미지 출처', url: 'https://dumpit.kr/licenses/pet-stations.txt' }, { label: '아이콘 출처', url: 'https://dumpit.kr/licenses/icons-essential.txt' }].map(({ label, url }) => (
            <Pressable key={url} accessibilityRole="link" accessibilityLabel={label} onPress={() => { void Linking.openURL(url).catch(() => toast.error('출처 링크를 열지 못했어요.')); }} style={styles.creditLink}>
              <Text style={[styles.notice, { color: colors.sub, fontFamily: fonts.body, textDecorationLine: 'underline' }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {items.length === 0 && !catalog.isLoading && (
          <Text style={[styles.notice, { color: colors.sub, fontFamily: fonts.body }]}>이 슬롯엔 아이템이 없어요.</Text>
        )}
      </ScrollView>

      {previewing && (
        <View style={[styles.previewBar, { backgroundColor: colors.card, borderColor: colors.edge, paddingBottom: insets.bottom + 10 }]}>
          <View style={[styles.previewBarContent, frame]}>
            <Text style={[styles.previewBarText, { color: colors.fg, fontFamily: fonts.body }]}>
              <PixelIcon name="eye" size={12} /> 미리보기 중 — 아직 장착되지 않았어요
            </Text>
            <RetroButton appearance="refined" label="원래대로" size="sm" variant="ghost" onPress={() => updatePreview(null)} />
          </View>
        </View>
      )}

      {petSelection && selectedPetItem && <PetVariantSheet
        key={petSelection.id}
        ref={petSheetRef}
        item={selectedPetItem}
        selectedVariant={petSelection.variant}
        coinBalance={coin}
        busy={busyCode !== null}
        onSelect={(variant) => {
          if (mutationInFlightRef.current) return;
          setPetSelection((current) => current?.id === petSelection.id ? { ...current, variant } : current);
        }}
        onConfirm={confirmPet}
        onDismiss={() => dismissPet(petSelection.id)}
      />}
      {playing && <CelebrationOverlay codeOverride={playing} onDone={() => setPlaying(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coin: { fontSize: 13 },
  tabBar: { flexGrow: 0, flexShrink: 0 },
  tabRow: { paddingHorizontal: 16, gap: 6, paddingVertical: 6 },
  body: { padding: 16, gap: 10, paddingBottom: 40 },
  notice: { fontSize: 11, textAlign: 'center' },
  itemCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  previewBox: { width: 56, height: 56, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, gap: 3 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  itemName: { fontSize: 14, flexShrink: 1 },
  itemDesc: { fontSize: 11, lineHeight: 15 },
  itemAction: { alignItems: 'flex-end', gap: 6 },
  credits: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  creditLink: { minHeight: 48, justifyContent: 'center' },
  ownedText: { fontSize: 11 },
  swatchWrap: { flexDirection: 'row', gap: 3 },
  swatch: { width: 11, height: 30, borderRadius: 2 },
  previewBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    borderTopWidth: 2,
  },
  previewBarContent: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
    paddingTop: 10,
  },
  previewBarText: { fontSize: 12, flex: 1 },
});
