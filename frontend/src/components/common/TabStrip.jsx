import { useEffect, useRef } from 'react'

// 바깥 스크롤러가 44px 높이를 갖는다 — .px-hit의 44px 영역이 안 잘리게. 36px 띠는 안쪽 .px-strip이다.
// 좁은 폭·큰 글자에서는 페이지를 넓히지 않고 스크롤러 안에서 가로로 스크롤한다.
export default function TabStrip({ tabs, value, onChange, label }) {
  const ref = useRef(null)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) { first.current = false; return }
    const el = ref.current?.querySelector('[aria-pressed="true"]')
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      data-testid="tab-scroller"
      className="px-scroll-x flex h-11 max-w-full min-w-0 items-center"
    >
      <div className="px-strip w-max min-w-full shrink-0">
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
    </div>
  )
}
