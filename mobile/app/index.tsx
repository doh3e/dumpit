import { Redirect, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { PixelLoadingDots } from '../src/components/common/PixelLoadingDots';
import PixelLogo from '../src/components/common/PixelLogo';
import LoginScreen, { NIGHT_SKY } from './login';

export default function Index() {
  const { me, loading } = useAuth();

  if (loading) {
    return (
      <View style={[styles.boot, { backgroundColor: NIGHT_SKY.bg }]}>
        <StatusBar style="light" />
        <PixelLogo variant="planet" scale={2} title="덤핏 로고" />
        <PixelLoadingDots color={NIGHT_SKY.fg} size={6} gap={8} accessibilityLabel="불러오는 중" />
      </View>
    );
  }
  if (!me) return <LoginScreen />;
  // typegen(.expo/types)이 다음 expo start에서 (tabs)를 반영하기 전까지 캐스트 유지
  return <Redirect href={'/(tabs)' as Href} />;
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
});
