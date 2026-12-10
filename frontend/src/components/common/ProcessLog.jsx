import SegmentBar from './SegmentBar'

const BASE = "my-[3px] before:content-['>_']"
const TONE_CLASS = {
  run: `${BASE} log-run text-sub before:text-primary`,
  err: `${BASE} log-err text-[color:var(--warn-text)] before:text-[color:var(--warn-text)]`,
}

// steps 원소: 문자열 또는 { text, tone: 'run' | 'err' }
// top: 라벨 위에 놓을 것(떠다니는 행성 등). children: 로그 아래에 놓을 것(다시 시도 등). warn·blinkHead는 막대로 넘긴다.
// live=false: 호출하는 화면이 announce()로 같은 단계를 이미 알리면 이중 낭독을 막으려고 끈다.
export default function ProcessLog({ steps, filled, total = 20, label = '정리하는 중', live = true, top, warn, blinkHead, children }) {
  return (
    <div className="process-log mt-10 flex flex-col items-center gap-4">
      {top}
      <span className="font-galmuri text-[.9375rem] font-bold">{label}</span>
      <SegmentBar total={total} filled={filled} label={label} warn={warn} blinkHead={blinkHead} />
      <ul
        aria-live={live ? 'polite' : undefined}
        className="m-0 min-h-[140px] w-[min(380px,100%)] list-none p-0 font-dungeon text-[.875rem]"
      >
        {steps.map((step, i) => {
          const { text, tone } = typeof step === 'string' ? { text: step } : step
          return (
            <li key={i} className={TONE_CLASS[tone] ?? `${BASE} before:text-primary`}>
              {text}
            </li>
          )
        })}
      </ul>
      {children}
    </div>
  )
}
