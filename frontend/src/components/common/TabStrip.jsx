// 좁은 폭·큰 글자에서는 페이지를 넓히지 않고 띠 안에서 가로 스크롤한다.
// overflow-y를 잘라야 .px-hit의 44px 영역이 세로 스크롤을 만들지 않는다.
export default function TabStrip({ tabs, value, onChange, label }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="px-strip max-w-full min-w-0 overflow-x-auto overflow-y-hidden"
      style={{ scrollbarWidth: 'none' }}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={value === t.id}
          onClick={() => onChange?.(t.id)}
          className="px-tab px-hit shrink-0 whitespace-nowrap"
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
