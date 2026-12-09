// 체험판 가상 데이터 — 확정 시안(sandbox2_c)의 값이다. day는 오늘 기준 날짜 차이(null = 언젠가).
// 화면 부품이 읽는 모양으로는 sandboxAdapter가 바꾼다.
export const DEMO_TASKS = [
  { category: 'WORK', title: '발표 자료 만들기', day: 0, time: '18:00', minutes: 90 },
  { category: 'HEALTH', title: '헬스장 가기', day: 0, time: '19:30', minutes: 60 },
  { category: 'STUDY', title: '도서관 책 반납', day: 0, time: '21:00', minutes: 15 },
  // 원문이 "금요일까지"라 날짜 차이 대신 다가오는 금요일(오늘이 금요일이면 다음 주)로 잡는다. 시안의 오늘(월)에서는 4일 뒤다
  { category: 'OTHER', title: '엄마 생신 선물 사기', weekday: 5, time: '18:00', minutes: 30 },
  { category: 'WORK', title: '팀 회의', day: 1, time: '10:00', minutes: 60 },
  { category: 'HOBBY', title: '기타 배워 보기', day: null, time: null, minutes: 30 },
]

export const DEMO_EVENTS = [
  { id: 'g1', summary: '치과 정기 검진', day: 1, start: '15:00', end: '15:30', category: 'HEALTH', minutes: 30 },
  { id: 'g2', summary: '동아리 정기 모임', day: 3, start: '19:00', end: '21:00', category: 'APPOINTMENT', minutes: 120 },
  { id: 'g3', summary: '친구 결혼식', day: 5, start: '12:30', end: '14:00', category: 'APPOINTMENT', minutes: 90 },
  { id: 'g4', summary: '영화 보기', day: 11, start: '20:00', end: '21:30', category: 'HOBBY', minutes: 90 },
]

// i는 DEMO_TASKS 순번이다. 이 순서로 빈칸을 넣어 이은 글이 ① 예시 글이다
export const DEMO_DUMP_PARTS = [
  { i: 4, text: '내일 오전 10시에 팀 회의가 있어서' },
  { i: 0, text: '오늘 6시까지 발표 자료 끝내야 함.' },
  { i: 1, text: '퇴근하고 7시 반에 헬스장 가기로 했고…' },
  { i: 3, text: '엄마 생신 선물은 금요일까지 사야 하는데 아직 못 골랐다.' },
  { i: 2, text: '아 맞다, 도서관 책 반납 오늘 9시까지!' },
  { i: 5, text: '언젠가 기타도 배워 보고 싶다.' },
]

export const DEMO_DUMP_TEXT = DEMO_DUMP_PARTS.map((part) => part.text).join(' ')

// 오늘 할 일 마감(18:00~21:00)이 모두 아직 남아 있는 시각이다
export function demoNow(base = new Date()) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), 15, 12)
}

export function demoDate(dayOffset, hhmm, now = demoNow()) {
  const [hours, minutes] = hhmm.split(':').map(Number)
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hours, minutes)
}
