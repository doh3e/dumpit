import { useEffect, useRef } from 'react'
import PixelIcon from '../common/PixelIcon'

// 서버 UnifiedDumpServiceImpl.MAX_TEXT_LENGTH·앱 입력 칸과 같아야 한다. 앞뒤 공백을 뺀 UTF-16 길이로 센다(String.prototype.trim).
const DUMP_TEXT_LIMIT = 1500
export const DUMP_COST = 5
export const NO_USAGE_NOTICE = '사용 가능 횟수를 모두 사용했어요.'

const HINT = '할 일과 아이디어로 나뉘어 정리되며, 결과 화면에서 항목마다 바꿀 수 있어요.'
const OVER_NOTICE = `${DUMP_TEXT_LIMIT.toLocaleString('en-US')}자까지 쓸 수 있어요. 나눠서 쏟아내 주세요.`
const PLACEHOLDER = [
  '떠오르는 대로 적어 보세요.',
  '',
  '예)',
  '내일 오전까지 기획서 초안 보내기',
  '금요일에 엄마 생신 선물 사기',
  '주말에 대청소',
  '여행 사진으로 블로그 연재를 해 보면 어떨까',
].join('\n')

const count = (n) => n.toLocaleString('en-US')

/**
 * 브레인덤프 입력(시안 dump-foot-h1 ㉯). 넘친 글은 자르지 않는다 — maxLength를 걸면 붙여 넣은 글이 조용히 잘린다.
 * serverNotice는 서버가 보내기를 거절한 까닭(한도·길이 초과)이다.
 * @param {{ text: string, onTextChange: (text: string) => void, onSubmit: () => void, canAfford: boolean,
 *   serverNotice?: string|null }} props
 */
export default function DumpInput({ text, onTextChange, onSubmit, canAfford, serverNotice = null }) {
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
      <textarea
        ref={boxRef}
        aria-label="브레인덤프"
        placeholder={PLACEHOLDER}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        className={`dump-box px-frame${over ? ' is-over' : ''}`}
      />
      <div className="dump-foot">
        <div className="dump-hint">
          {notice ?? <p className="dump-note">{HINT}</p>}
          <span className={`dump-count font-dungeon${over ? ' is-over' : ''}`}>
            {count(length)}/{count(DUMP_TEXT_LIMIT)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => { if (!blocked) onSubmit() }}
          disabled={blocked}
          aria-label={`정리하기, AI ${DUMP_COST}점 사용`}
          className="px-btn px-btn-lg"
        >
          정리하기
          <span aria-hidden="true" className="inline-flex items-center gap-1 font-dungeon text-xs">
            <PixelIcon name="energy-sm" size={16} />
            {DUMP_COST}점
          </span>
        </button>
      </div>
    </>
  )
}
