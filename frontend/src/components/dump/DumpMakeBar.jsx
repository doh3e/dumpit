import PixelIcon from '../common/PixelIcon'

/**
 * 만들기 줄(시안 A3·A4): 페이지 아래에 붙는 띠. N은 고른 항목 수(둘 다는 1), 0이면 막는다.
 * @param {{ counts: { tasks: number, ideas: number, selected: number }, busy: boolean, error: string|null,
 *   onMake: () => void }} props
 */
export default function DumpMakeBar({ counts, busy, error, onMake }) {
  const blocked = busy || counts.selected === 0
  return (
    <div className="dump-mkbar">
      <div className="dump-mkbar-in">
        {error && <p role="alert" className="dump-note is-warn dump-mkerr">{error}</p>}
        <span className="dump-sum font-dungeon">{`할 일 ${counts.tasks} · 아이디어 ${counts.ideas}`}</span>
        <button type="button" onClick={onMake} disabled={blocked} className="px-btn px-btn-lg">
          {`만들기 (${counts.selected})`}
          <PixelIcon name="play" size={24} />
        </button>
      </div>
    </div>
  )
}
