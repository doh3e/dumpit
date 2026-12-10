import { Fragment, useEffect, useId, useRef } from 'react'
import PixelMark from '../common/PixelMark'
import { citedSegments, highlightColor, isDimmed } from '../../utils/dumpItems'

const RESCUE_LABEL_CHARS = 20

const categoryOf = (item) => (item.task ?? item.idea).category

// 문장 앞 20자. 코드 포인트로 세어 이모지를 가르지 않는다.
const rescueLabel = (sentence) => `'${Array.from(sentence.trim()).slice(0, RESCUE_LABEL_CHARS).join('')}' 항목으로`

// 판 안에서 강조 문장 위에 남길 여백
const SCROLL_GAP = 24

/**
 * 결과 화면 왼쪽 "적은 글"(시안 A3). 위치는 저장 원문 기준 UTF-16 [start, end)라 String.slice로 그대로 자른다.
 * 문장 사이 글(공백·줄바꿈)은 그대로 둔다. activeKey는 칠할 항목(가리키기 포함), selectedKey는 펼친 항목이다.
 * @param {{ text: string, segments: object[], items: object[], activeKey: string|null, selectedKey?: string|null,
 *   dark: boolean, onRescue: (segment: object) => void }} props
 */
export default function DumpOriginal({ text, segments, items, activeKey, selectedKey = null, dark, onRescue }) {
  const labelId = useId()
  const columnRef = useRef(null)

  // 고른 항목의 첫 근거가 판(높이 제한·스크롤) 밖이면 판 안에서만 내린다. 창은 움직이지 않는다.
  useEffect(() => {
    const column = columnRef.current
    const mark = column?.querySelector('.dump-hl')
    if (!selectedKey || !mark || column.scrollHeight <= column.clientHeight) return
    const top = mark.getBoundingClientRect().top - column.getBoundingClientRect().top + column.scrollTop
    const bottom = top + mark.getBoundingClientRect().height
    if (top < column.scrollTop || bottom > column.scrollTop + column.clientHeight) {
      column.scrollTop = Math.max(0, top - SCROLL_GAP)
    }
  }, [selectedKey])
  const active = items.find((item) => item.key === activeKey) ?? null
  const marked = new Set(active?.sourceSegments ?? [])
  const color = active ? highlightColor(categoryOf(active), dark) : null
  const cited = citedSegments(items)
  const ordered = [...segments].sort((a, b) => a.start - b.start)

  let cursor = 0
  const parts = []
  for (const segment of ordered) {
    if (segment.start < cursor) continue
    const sentence = text.slice(segment.start, segment.end)
    let body = sentence
    if (marked.has(segment.n)) {
      body = <span className="dump-hl" style={{ '--c': color }}>{sentence}</span>
    } else if (isDimmed(segment, cited)) {
      body = (
        <>
          <span className="dump-nz">{sentence}</span>
          <button
            type="button"
            onClick={() => onRescue(segment)}
            aria-label={rescueLabel(sentence)}
            className="dump-rescue font-galmuri"
          >
            <PixelMark name="plus" size={12} />
            항목으로
          </button>
        </>
      )
    }
    parts.push(
      <Fragment key={segment.n}>
        {text.slice(cursor, segment.start)}
        {body}
      </Fragment>,
    )
    cursor = segment.end
  }

  return (
    <section ref={columnRef} className="dump-ocol">
      <p id={labelId} className="dump-lbl font-galmuri font-bold">
        적은 글<span className="dump-lsub"> — 고른 항목의 근거를 칠해요</span>
      </p>
      <div role="group" aria-labelledby={labelId} className="dump-orig px-frame">
        {parts}
        {text.slice(cursor)}
      </div>
      <p className="dump-note dump-ohint">흐린 문장은 잡담으로 뺀 문장이에요.</p>
    </section>
  )
}
