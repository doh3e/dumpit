import { Redirect } from 'expo-router';

// 통합 전 링크와 알림도 브레인덤프로 연결한다.
export default function IdeaDumpRedirect() {
  return <Redirect href="/brain-dump" />;
}
