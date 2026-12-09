import SegmentBar from './SegmentBar'

// live=false: 호출하는 화면이 announce()로 같은 단계를 이미 알리면 이중 낭독을 막으려고 끈다.
export default function ProcessLog({ steps, filled, total = 20, label = '정리하는 중', live = true }) {
  return (
    <div className="process-log mt-10 flex flex-col items-center gap-4">
      <span className="font-galmuri text-[.9375rem] font-bold">{label}</span>
      <SegmentBar total={total} filled={filled} label={label} />
      <ul
        aria-live={live ? 'polite' : undefined}
        className="m-0 min-h-[140px] w-[min(380px,100%)] list-none p-0 font-dungeon text-[.875rem]"
      >
        {steps.map((step, i) => (
          <li
            key={i}
            className="my-[3px] before:text-primary before:content-['>_']"
          >
            {step}
          </li>
        ))}
      </ul>
    </div>
  )
}
