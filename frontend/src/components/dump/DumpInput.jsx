import { useEffect, useId, useRef } from 'react'
import PixelIcon from '../common/PixelIcon'

// 서버 UnifiedDumpServiceImpl.MAX_TEXT_LENGTH·앱 입력 칸과 같아야 한다. 앞뒤 공백을 뺀 UTF-16 길이로 센다(String.prototype.trim).
const DUMP_TEXT_LIMIT = 1500
export const DUMP_COST = 5
export const NO_USAGE_NOTICE = '사용 가능 횟수를 모두 사용했어요.'

const HINT = '할 일은 대시보드 목록에, 아이디어는 아이디어 화면에 들어가요. 무엇으로 만들지는 정리한 뒤 항목마다 바꿀 수 있어요.'
const OVER_NOTICE = `${DUMP_TEXT_LIMIT.toLocaleString('en-US')}자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.`

const count = (n) => n.toLocaleString('en-US')

/**
 * 쏟아내기 입력(시안 A1·A1-2). 넘친 글은 자르지 않는다 — maxLength를 걸면 붙여 넣은 글이 조용히 잘린다.
 * serverNotice는 서버가 보내기를 거절한 까닭(한도·길이 초과)이다.
 * @param {{ text: string, onTextChange: (text: string) => void, onSubmit: () => void, canAfford: boolean,
 *   serverNotice?: string|null }} props
 */
export default function DumpInput({ text, onTextChange, onSubmit, canAfford, serverNotice = null }) {
  const id = useId()
  const boxRef = useRef(null)
  const length = text.trim().length
  const over = length > DUMP_TEXT_LIMIT
  const blocked = over || !canAfford || length === 0

  // 한도를 넘는 순간(넘친 초안을 열 때도) 끝(커서 자리)이 보이게 내린다. 넘친 채 고치는 동안은 건드리지 않는다.
  useEffect(() => {
    if (over && boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight
  }, [over])

  let notice = null
  if (over) notice = <p role="alert" className="dump-note is-warn">{OVER_NOTICE}</p>
  else if (serverNotice) notice = <p role="alert" className="dump-note is-warn">{serverNotice}</p>
  else if (!canAfford) notice = <p className="dump-note is-warn">{NO_USAGE_NOTICE}</p>

  return (
    <>
      <label htmlFor={id} className="dump-lbl font-galmuri font-bold">쏟아내기</label>
      <textarea
        id={id}
        ref={boxRef}
        aria-label="쏟아내기"
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        className={`dump-box px-frame${over ? ' is-over' : ''}`}
      />
      <div className="dump-foot">
        {notice ?? <p className="dump-note">{HINT}</p>}
        <span className={`dump-count font-dungeon${over ? ' is-over' : ''}`}>
          {count(length)}/{count(DUMP_TEXT_LIMIT)}
        </span>
        <span className="dump-cost font-dungeon">
          <PixelIcon name="energy" size={24} />
          {DUMP_COST}점
        </span>
        <button
          type="button"
          onClick={() => { if (!blocked) onSubmit() }}
          disabled={blocked}
          className="dump-go px-btn"
        >
          정리하기
          <PixelIcon name="play" size={24} />
        </button>
      </div>
    </>
  )
}
