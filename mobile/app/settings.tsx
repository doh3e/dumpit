import Constants from 'expo-constants';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { deleteAccount } from '../src/api/profile';
import { useAuth } from '../src/auth/AuthContext';
import { useConfirm } from '../src/components/common/ConfirmDialogProvider';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { PixelField } from '../src/components/common/PixelField';
import { PixelSwitch } from '../src/components/common/PixelSwitch';
import TabStrip from '../src/components/common/TabStrip';
import { useToast } from '../src/components/common/ToastProvider';
import { NotificationSettingsCard } from '../src/components/settings/NotificationSettingsCard';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { useContentFrame } from '../src/layout/useContentFrame';
import { useA11yPrefs, useThemeMode, type ThemeMode } from '../src/theme/ThemeProvider';
import { useTheme } from '../src/theme/useTheme';

const THEME_MODES: readonly { id: ThemeMode; label: string }[] = [
  { id: 'system', label: '시스템' },
  { id: 'light', label: '라이트' },
  { id: 'dark', label: '다크' },
];

function WithdrawalControls({
  colors,
  fonts,
  signOut,
  showError,
}: {
  colors: ReturnType<typeof useTheme>['colors'];
  fonts: ReturnType<typeof useTheme>['fonts'];
  signOut: ReturnType<typeof useAuth>['signOut'];
  showError: (message: string) => void;
}) {
  const confirm = useConfirm();
  const [withdrawStage, setWithdrawStage] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const startWithdraw = async () => {
    const ok = await confirm({
      title: '회원 탈퇴',
      body: '탈퇴하면 바로 이용할 수 없고 기록도 볼 수 없어요.\n\n30일 안에 같은 구글 계정으로 다시 로그인하면 되돌릴 수 있어요. 30일이 지나면 완전히 삭제돼요.\n\n계속할까요?',
      cancelLabel: '취소',
      confirmLabel: '계속',
      danger: true,
    });
    if (ok) setWithdrawStage(true);
  };

  const doWithdraw = async () => {
    setWithdrawing(true);
    try {
      await deleteAccount();
      await signOut({ afterWithdrawal: true });
    } catch (error) {
      showError(getApiErrorMessage(error, '탈퇴 처리에 실패했어요.'));
      setWithdrawing(false);
    }
  };

  return (
    <View style={styles.withdrawWrap}>
      {withdrawStage ? (
        <View style={styles.withdrawStage}>
          <Text style={[styles.hint, { color: colors.warnText, fontFamily: fonts.body }]}>
            정말 탈퇴하시려면 아래에 &quot;탈퇴&quot;를 입력해주세요.
          </Text>
          {/* 한글 IME 조합 보호 — uncontrolled */}
          <PixelField
            surface="page"
            defaultValue=""
            onChangeText={setConfirmText}
            placeholder="탈퇴"
            accessibilityLabel="탈퇴 확인 입력"
          />
          <View style={styles.withdrawActions}>
            <PixelButton
              label="취소"
              secondary
              onPress={() => { setWithdrawStage(false); setConfirmText(''); }}
              disabled={withdrawing}
            />
            <PixelButton
              label="영구 탈퇴"
              danger
              onPress={() => { void doWithdraw(); }}
              busy={withdrawing}
              disabled={confirmText.trim() !== '탈퇴'}
            />
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => { void startWithdraw(); }}
          accessibilityRole="button"
          accessibilityLabel="회원 탈퇴"
          style={({ pressed }) => [
            styles.textBtn,
            { backgroundColor: pressed ? colors.chip : 'transparent' },
          ]}
        >
          <Text style={[styles.dangerTextBtn, { color: colors.dangerText, fontFamily: fonts.displayBold }]}>
            회원 탈퇴
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export default function SettingsScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const { preferencesReady: themePreferencesReady, mode, setMode } = useThemeMode();
  const {
    preferencesReady: a11yPreferencesReady,
    contrastMode,
    setContrastMode,
    boldText,
    setBoldText,
  } = useA11yPrefs();
  const { me, signOut } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [preferencePending, setPreferencePending] = useState(false);
  const preferencePendingRef = useRef(false);
  const [preferenceFeedback, setPreferenceFeedback] = useState<'success' | 'error' | null>(null);
  const preferencesReady = themePreferencesReady && a11yPreferencesReady;
  const prefDisabled = !preferencesReady || preferencePending;

  const saveDevicePreference = async (save: () => Promise<void>) => {
    if (!preferencesReady || preferencePendingRef.current) return;
    preferencePendingRef.current = true;
    setPreferencePending(true);
    setPreferenceFeedback(null);
    try {
      await save();
      setPreferenceFeedback('success');
    } catch {
      setPreferenceFeedback('error');
    } finally {
      preferencePendingRef.current = false;
      setPreferencePending(false);
    }
  };

  const confirmSignOut = async () => {
    const ok = await confirm({
      title: '로그아웃',
      body: '정말 로그아웃할까요?',
      cancelLabel: '취소',
      confirmLabel: '로그아웃',
    });
    if (ok) {
      void signOut();
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="설정" />

      <ScrollView
        contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            화면
          </Text>
          <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
            선택하면 바로 적용되고 이 기기에 저장돼요.
          </Text>

          <PixelDots />

          <View style={styles.rowBlock}>
            <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>테마</Text>
            <TabStrip
              tabs={THEME_MODES}
              value={mode}
              disabled={prefDisabled}
              onChange={(m) => { void saveDevicePreference(() => setMode(m)); }}
              label="테마"
            />
          </View>

          <PixelDots />

          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>글자 크기</Text>
            <Text style={[styles.valueText, { color: colors.sub, fontFamily: fonts.body }]}>
              휴대폰 시스템 설정을 따라요
            </Text>
          </View>

          <PixelDots />

          <View style={styles.rowBlock}>
            <View style={styles.row}>
              <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>고대비</Text>
              <PixelSwitch
                value={contrastMode === 'high'}
                disabled={prefDisabled}
                onValueChange={(on) => { void saveDevicePreference(() => setContrastMode(on ? 'high' : 'system')); }}
                accessibilityLabel="고대비"
              />
            </View>
            <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
              끄면 휴대폰의 고대비 텍스트 설정을 따라요.
            </Text>
          </View>

          <PixelDots />

          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>굵은 글자</Text>
            <PixelSwitch
              value={boldText}
              disabled={prefDisabled}
              onValueChange={(on) => { void saveDevicePreference(() => setBoldText(on)); }}
              accessibilityLabel="굵은 글자"
            />
          </View>

          {preferenceFeedback && (
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.feedback,
                { color: preferenceFeedback === 'error' ? colors.dangerText : colors.sub, fontFamily: fonts.body },
              ]}
            >
              {preferenceFeedback === 'error' ? '이 기기에 저장하지 못했어요.' : '이 기기에 저장했어요.'}
            </Text>
          )}
        </View>

        <NotificationSettingsCard />

        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
            계정
          </Text>

          <PixelDots />

          <View style={styles.row}>
            <View style={styles.accountText}>
              <Text style={[styles.label, { color: colors.fg, fontFamily: fonts.body }]}>구글 계정</Text>
              {me?.email ? (
                <Text numberOfLines={1} style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
                  {me.email}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => { void confirmSignOut(); }}
              accessibilityRole="button"
              accessibilityLabel="로그아웃"
              style={({ pressed }) => [
                styles.textBtn,
                { backgroundColor: pressed ? colors.chip : 'transparent' },
              ]}
            >
              <Text style={[styles.textBtnLabel, { color: colors.fg, fontFamily: fonts.displayBold }]}>
                로그아웃
              </Text>
            </Pressable>
          </View>

          <PixelDots />

          <WithdrawalControls
            key={me?.email ?? 'signed-out'}
            colors={colors}
            fonts={fonts}
            signOut={signOut}
            showError={toast.error}
          />
        </View>

        <Text style={[styles.version, { color: colors.sub, fontFamily: fonts.chrome }]}>
          Dumpit! v{Constants.expoConfig?.version ?? '?'}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, gap: 24 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, lineHeight: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: MIN_TOUCH,
    paddingVertical: 4,
  },
  rowBlock: { paddingVertical: 6, gap: 4 },
  label: { fontSize: 14, lineHeight: 20 },
  valueText: { fontSize: 12, lineHeight: 18, flexShrink: 1, textAlign: 'right' },
  hint: { fontSize: 12, lineHeight: 18 },
  feedback: { fontSize: 12, lineHeight: 18, fontWeight: '700', marginTop: 2 },
  accountText: { flex: 1, minWidth: 0, gap: 2 },
  textBtn: {
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH,
    paddingHorizontal: 6,
    justifyContent: 'center',
    borderRadius: 0,
  },
  textBtnLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  dangerTextBtn: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  withdrawWrap: { paddingVertical: 4 },
  withdrawStage: { gap: 10, paddingVertical: 6 },
  withdrawActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  version: { fontSize: 12, lineHeight: 16, textAlign: 'center', marginTop: 4 },
});
