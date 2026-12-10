function formatDateTimeInput(d) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 빈 칸에서 날짜만 고르면 브라우저가 00:00을 채운다 — 그때만 기본 시각으로 바꾼다.
export function applyDefaultTime(nextValue, currentValue, defaultTimeWhenEmpty) {
  if (!defaultTimeWhenEmpty) return nextValue
  if (currentValue || !nextValue || !nextValue.endsWith('T00:00')) return nextValue
  return `${nextValue.slice(0, 11)}${defaultTimeWhenEmpty}`
}

export function getTodayDeadline() {
  const d = new Date()
  d.setHours(23, 59, 0, 0)
  return formatDateTimeInput(d)
}

// icon: 도트 아이콘(iconProps 이름) — 모바일 DEADLINE_MODES와 도상 통일 (도트 통일 Phase C)
export const DEADLINE_MODES = [
  { value: 'AI', label: 'AI가 알아서', icon: 'sparkle', help: "제목·메모에 시점 단서가 있으면 마감을 잡고, 없으면 '언젠가'로 분류해요." },
  { value: 'TODAY', label: '오늘까지', help: '오늘 밤 11시 59분 마감으로 만들어요.' },
  { value: 'NONE', label: '언젠가', icon: 'moon', help: '기한 없는 일로 만들어요. AI가 마감을 지어내지 않아요.' },
  { value: 'CUSTOM', label: '직접 입력', icon: 'appointment', help: '마감 날짜와 시간을 직접 정해요.' },
]
