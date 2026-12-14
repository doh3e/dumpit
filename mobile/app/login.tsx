import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeError, type ErrorInfo } from '../src/api/errors';
import { useAuth } from '../src/auth/AuthContext';
import { GoogleGIcon } from '../src/components/common/GoogleGIcon';
import PixelFrame from '../src/components/common/PixelFrame';
import { PixelLoadingDots } from '../src/components/common/PixelLoadingDots';
import PixelLogo from '../src/components/common/PixelLogo';
import { useContentFrame } from '../src/layout/useContentFrame';
import { PRIVACY_URL, TERMS_URL } from '../src/legal/links';
import { useTheme } from '../src/theme/useTheme';

/** 웹 랜딩과 동일한 밤하늘 고정색 토큰(결정 11 · misc_v2 E2) */
export const NIGHT_SKY = {
  bg: '#1B162C',
  fg: '#F2E9D8',
  sub: '#B9AFC6',
  big: '#FEEAA7',
  err: '#F2A193',
  btnBg: '#FFFDF6',
  btnPressed: '#F2EBDC',
  btnInk: '#33271E',
  btnDrop: '#8E2A1F',
  starBright: '#FEEAA7',
  starSoft: '#B9AFC6',
  starDim: '#4F4373',
} as const;

type StarSpec = {
  left: `${number}%`;
  top: `${number}%`;
  size: number;
  color: string;
};

/** 글자가 놓이는 가운데 띠를 비운 정적 도트 별(misc_v2 E2) */
const STATIC_STARS: readonly StarSpec[] = [
  { left: '8%', top: '7%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '16%', top: '12%', size: 3, color: NIGHT_SKY.starBright },
  { left: '84%', top: '9%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '91%', top: '15%', size: 3, color: NIGHT_SKY.starBright },
  { left: '6%', top: '24%', size: 2, color: NIGHT_SKY.starDim },
  { left: '92%', top: '27%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '5%', top: '42%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '94%', top: '45%', size: 3, color: NIGHT_SKY.starDim },
  { left: '7%', top: '61%', size: 3, color: NIGHT_SKY.starBright },
  { left: '91%', top: '64%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '11%', top: '79%', size: 2, color: NIGHT_SKY.starDim },
  { left: '86%', top: '81%', size: 3, color: NIGHT_SKY.starBright },
  { left: '22%', top: '91%', size: 2, color: NIGHT_SKY.starSoft },
  { left: '74%', top: '92%', size: 2, color: NIGHT_SKY.starDim },
];

// 문구는 웹 랜딩(frontend/src/pages/HomePage.jsx)과 글자 단위로 같아야 한다 — 바꿀 때 양쪽 동시 수정
export default function LoginScreen() {
  const { fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame(24);
  const { signInWithGoogle } = useAuth();
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [busy, setBusy] = useState(false);

  const onPress = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      const info = describeError(e, '로그인에 실패했어요. 다시 시도해주세요.');
      if (!info.silent) setError(info);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="login-screen" style={[styles.screen, { backgroundColor: NIGHT_SKY.bg }]}>
      <StatusBar style="light" />
      <View
        testID="login-stars"
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {STATIC_STARS.map((star, idx) => (
          <View
            key={idx}
            style={{
              position: 'absolute',
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              backgroundColor: star.color,
              borderRadius: 0,
            }}
          />
        ))}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          frame,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.logo}>
          <PixelLogo variant="planet" scale={2} title="덤핏 로고" />
        </View>
        <Text style={[styles.headline, { color: NIGHT_SKY.fg, fontFamily: fonts.displayBold }]}>
          머릿속 일을 적으면, 할 일로 정리해 줘요
        </Text>
        <Text style={[styles.body, { color: NIGHT_SKY.sub, fontFamily: fonts.body }]}>
          순서 없이 적은 메모도 마감과 우선순위로 나눠요.
        </Text>
        <Text style={[styles.shout, { color: NIGHT_SKY.big, fontFamily: fonts.chrome }]}>
          그냥 적어 두기만 하세요
        </Text>

        <Pressable
          testID="google-login-button"
          onPress={busy ? undefined : () => { void onPress(); }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={busy ? '로그인 중' : 'Google로 시작하기'}
          accessibilityState={{ disabled: busy, busy }}
          style={styles.buttonTarget}
        >
          {({ pressed }) => (
            <PixelFrame
              color={NIGHT_SKY.btnBg}
              thickness={2}
              drop={{ color: NIGHT_SKY.btnDrop, height: 5 }}
              style={[
                styles.button,
                { backgroundColor: pressed && !busy ? NIGHT_SKY.btnPressed : NIGHT_SKY.btnBg },
              ]}
            >
              {busy ? (
                <PixelLoadingDots
                  color={NIGHT_SKY.btnInk}
                  size={6}
                  gap={6}
                  accessibilityLabel="로그인 중"
                  testID="login-loading-dots"
                />
              ) : (
                <View style={styles.buttonContent}>
                  <GoogleGIcon size={20} />
                  <Text style={[styles.buttonText, { color: NIGHT_SKY.btnInk, fontFamily: fonts.displayBold }]}>
                    Google로 시작하기
                  </Text>
                </View>
              )}
            </PixelFrame>
          )}
        </Pressable>

        <View style={styles.errorSlot}>
          {error ? (
            <>
              <Text
                selectable
                accessibilityRole="alert"
                style={[styles.error, { color: NIGHT_SKY.err, fontFamily: fonts.body }]}
              >
                {error.message}
              </Text>
              {error.code ? (
                <Text selectable style={[styles.errorCode, { color: NIGHT_SKY.sub, fontFamily: fonts.chrome }]}>
                  오류 코드 {error.code}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>

        {/* 동의 고지 — 만 14세 미만은 이용할 수 없다(약관 제4조). 12px 이상 · 대비 4.5:1 이상 */}
        <Text style={[styles.consent, { color: NIGHT_SKY.sub, fontFamily: fonts.body }]}>
          로그인하면 만 14세 이상이며{' '}
          <Text style={styles.consentLink} onPress={() => Linking.openURL(TERMS_URL)}>
            서비스 이용약관
          </Text>
          {' '}및{' '}
          <Text style={styles.consentLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
            개인정보처리방침
          </Text>
          에 동의하는 것으로 간주됩니다.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  logo: { marginBottom: 4 },
  headline: { fontSize: 19, lineHeight: 27, letterSpacing: 0.3, textAlign: 'center', marginBottom: 14 },
  body: { fontSize: 15, lineHeight: 23, textAlign: 'center' },
  shout: { fontSize: 26, lineHeight: 34, textAlign: 'center', marginVertical: 10 },
  buttonTarget: { marginTop: 28, minWidth: 232, minHeight: 52, justifyContent: 'center' },
  button: {
    borderRadius: 0,
    paddingHorizontal: 24,
    paddingVertical: 14,
    minWidth: 232,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonContent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  buttonText: { fontSize: 16, lineHeight: 22 },
  // 에러 출현으로 버튼이 밀리지 않도록 자리 확보
  errorSlot: { minHeight: 48, marginTop: 12, alignItems: 'center', gap: 4 },
  error: { fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 300 },
  errorCode: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  consent: { fontSize: 12, lineHeight: 18, textAlign: 'center', maxWidth: 300, marginTop: 8 },
  consentLink: { textDecorationLine: 'underline' },
});
