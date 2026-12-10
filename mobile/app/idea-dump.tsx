import { Redirect } from 'expo-router';

// 옛 링크·알림 보존용 — 브레인덤프가 아이디어 덤프를 흡수했다.
export default function IdeaDumpRedirect() {
  return <Redirect href="/brain-dump" />;
}
