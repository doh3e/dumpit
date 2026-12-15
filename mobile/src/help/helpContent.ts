import type { PixelIconName } from '../components/common/PixelIcon';

export type HelpTopicId = 'ai' | 'dashboard' | 'brain-dump' | 'ideas' | 'routine' | 'pomodoro' | 'achievements';

export type HelpTopic = {
  id: HelpTopicId;
  icon: PixelIconName;
  title: string;
  summary: string;
  body: string[];
};

export type AiCostRow = {
  label: string;
  cost: string;
};

export const BETA_NOTICE =
  '덤핏은 현재 베타 서비스 중이에요. 모든 활동이 무료인 대신, AI를 활용하는 기능에는 일일 사용량 제한이 있어요.';

export const AI_DAILY_LIMIT = {
  label: '일일 총 한도',
  cost: '100점',
} as const;

export const AI_COST_ROWS: readonly AiCostRow[] = [
  { label: '태스크 추가 및 AI 분석', cost: '1점' },
  { label: '우선순위 재분석', cost: '1점' },
  { label: '서브태스크 제안', cost: '3점' },
  { label: '브레인덤프 분석', cost: '5점' },
  { label: '아이디어 분석', cost: '5점' },
  { label: '아이디어를 태스크로 변환', cost: '1점' },
  { label: '그 외 모든 활동', cost: '무료' },
];

export const AI_RESET_NOTE = '매일 자정(KST)에 초기화돼요.';

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'ai',
    icon: 'token',
    title: '베타 서비스와 AI 사용량',
    summary: '모든 활동이 무료인 대신 AI 기능에는 하루 사용량 제한이 있어요.',
    body: [BETA_NOTICE],
  },
  {
    id: 'dashboard',
    icon: 'home',
    title: '대시보드',
    summary: '태스크를 등록하면 AI가 우선순위를 분석하고 오늘의 궤도와 목록에 정리해요.',
    body: [
      '태스크를 등록하면 AI가 우선순위를 분석해 줘요. 마감 시각과 우선순위에 따라 지금 할 일과 오늘의 궤도, 할 일 목록에 정리돼요.',
      '구글 캘린더를 연결하면 달력에서 일정을 확인하고 할 일로 가져올 수 있어요.',
    ],
  },
  {
    id: 'brain-dump',
    icon: 'bubble',
    title: '브레인덤프',
    summary: '생각나는 대로 줄글로 적으면 AI가 할 일과 아이디어로 나눠 정리해요.',
    body: [
      '생각나는 대로 줄글로 적으면 AI가 할 일과 아이디어로 나눠 정리해 줘요.',
      '분류된 항목 중 필요한 것만 골라 수정한 뒤 한 번에 담을 수 있어요.',
    ],
  },
  {
    id: 'ideas',
    icon: 'bulb',
    title: '아이디어',
    summary: '떠오른 생각을 계층 구조로 정리하고 필요하면 태스크로 전환해요.',
    body: [
      '떠오른 생각을 상위·하위 계층 구조로 모아 정리할 수 있어요.',
      '새 하위 아이디어는 상위의 카테고리를 따라가요. 태스크로 전환한 뒤에도 할 일 상세에서 상위 아이디어 제목을 볼 수 있어요.',
    ],
  },
  {
    id: 'routine',
    icon: 'loop',
    title: '루틴',
    summary: '반복 일정을 설정하면 정한 주기에 맞춰 자동으로 태스크가 생성돼요.',
    body: [
      '매일, 요일, 날짜, 주차 주기로 반복 일정을 설정하면 정한 주기에 맞춰 자동으로 태스크가 생성돼요.',
      '화면 위에서 활동 시간을 설정해 오늘의 궤도 기준을 맞출 수 있어요.',
    ],
  },
  {
    id: 'pomodoro',
    icon: 'tomato',
    title: '뽀모도로',
    summary: '정해 둔 시간만큼 집중한 뒤 휴식해요. 완료 시 코인을 받아요.',
    body: [
      '정해 둔 시간만큼 집중한 뒤 휴식하는 타이머예요. 세트를 마치면 코인을 받을 수 있어요.',
      '집중할 태스크를 선택해 두면 홈의 지금 할 일과 하단 바에서도 진행 상황을 확인할 수 있어요.',
    ],
  },
  {
    id: 'achievements',
    icon: 'sparkle',
    title: '마이페이지와 업적',
    summary: 'AI 메모리와 통계를 확인하고 업적으로 받은 꾸미기를 찾아보세요.',
    body: [
      '마이페이지 위쪽에서 AI 메모리를 수정하고 통계를 열 수 있어요. 업적을 누르면 진행도와 받은 보상이 보여요.',
      '상점의 행성·스티커 목록 아래에서 업적으로 얻은 꾸미기를 확인하세요. 행성은 장착하거나 기본으로 되돌릴 수 있고, 스티커는 할 일과 아이디어에 붙일 수 있어요.',
    ],
  },
];

export function findHelpTopic(id: string | undefined): HelpTopic {
  return HELP_TOPICS.find((t) => t.id === id) ?? HELP_TOPICS[0];
}
