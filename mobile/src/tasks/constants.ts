import type { Category, RecommendationBucket } from '../api/types';
import type { PixelCatKey } from '../assets/pixel/icons.generated';
import type { PixelIconName } from '../components/common/PixelIcon';

/** 웹 constants/categories.js 이식 (색 클래스 제외 — 모바일은 토큰 직접 사용).
 *  icon은 옛 PNG 도트 아이콘 이름, catKey는 SVG 두 색 아이콘(PixelGlyph name·cat) 키 */
export const CATEGORIES: { value: Category; label: string; icon: PixelIconName; catKey: PixelCatKey }[] = [
  { value: 'WORK', label: '업무', icon: 'briefcase', catKey: 'work' },
  { value: 'STUDY', label: '학업', icon: 'books', catKey: 'study' },
  { value: 'APPOINTMENT', label: '약속', icon: 'calendar', catKey: 'appointment' },
  { value: 'CHORE', label: '집안일', icon: 'broom', catKey: 'chore' },
  { value: 'ROUTINE', label: '루틴', icon: 'loop', catKey: 'routine' },
  { value: 'HEALTH', label: '건강', icon: 'dumbbell', catKey: 'health' },
  { value: 'HOBBY', label: '취미', icon: 'gamepad', catKey: 'hobby' },
  { value: 'OTHER', label: '기타', icon: 'pin', catKey: 'other' },
];
export const TASK_CATEGORIES = CATEGORIES.filter((c) => c.value !== 'ROUTINE');
const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));
export function getCategory(value: string | null | undefined) {
  return (value && CATEGORY_MAP[value]) || CATEGORY_MAP.OTHER;
}

/** 서버 UsageType 비용표와 일치 (변경 시 백엔드 확인) */
export const AI_COSTS = {
  TASK_CREATE: 1, TASK_REANALYZE: 1, SUBTASK_PROPOSAL: 3, BRAIN_DUMP: 5,
  IDEA_EXTRACT: 5, IDEA_CONVERT: 1,
} as const;

export const QUEUE_BUCKET_LABEL: Record<RecommendationBucket, string> = {
  OVERDUE: '마감 지남', TODAY: '오늘', TOMORROW: '내일',
  NEXT_7_DAYS: '일주일 내', LATER: '그 외', SOMEDAY: '언젠가',
};

/** 웹 shop/registry.js STICKER_SPRITES의 코드→이름. 이미지 require는 tasks/stickers.ts(Task 15)에서 */
export const STICKER_NAMES: Record<string, string> = {
  'sticker.heart': '하트', 'sticker.important': '중요', 'sticker.star': '별',
  'sticker.fire': '불꽃', 'sticker.check': '체크', 'sticker.circle': '동그라미',
  'sticker.cross': '엑스', 'sticker.clover': '네잎클로버',
  'sticker.ach.sprout': '새싹 배지', 'sticker.ach.medal': '백 개 메달',
  'sticker.ach.spark': '주간 불꽃', 'sticker.ach.cloud': '생각 구름',
  'sticker.ach.prism': '프리즘', 'sticker.ach.tomato': '황금 토마토',
  'sticker.ach.ribbon': '리본', 'sticker.ach.trophy': '트로피',
};
