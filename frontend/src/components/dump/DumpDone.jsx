import { Link } from 'react-router-dom'
import PixelMark from '../common/PixelMark'
import { doneMessage } from '../../utils/dumpFlow'

/**
 * 완료(시안 A5). 결과 자리를 바꾸고 자동으로 넘기지 않는다(설계 §6).
 * [할 일 보기]는 대시보드 목록의 "전부" 탭으로 연다 — 새 할 일 대부분은 오늘 마감이 아니다.
 */
export default function DumpDone({ done, onReset }) {
  return (
    <div className="dump-done">
      <span className="dump-dck" aria-hidden="true">
        <PixelMark name="check" size={48} />
      </span>
      <p className="dump-big font-galmuri font-bold">{doneMessage(done)}</p>
      <div className="dump-acts">
        <Link to="/dashboard?tab=all" className="dump-btn dump-act px-btn">할 일 보기</Link>
        <Link to="/ideas" className="dump-btn dump-act dump-act-sec px-btn">아이디어 보기</Link>
      </div>
      <button type="button" onClick={onReset} className="dump-tbtn px-hit font-galmuri">새로 쏟아내기</button>
    </div>
  )
}
