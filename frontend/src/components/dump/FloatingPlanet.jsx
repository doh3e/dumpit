import PixelSprite from '../PixelSprite'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import useReducedMotion from '../../hooks/useReducedMotion'
import { crispPx } from '../../utils/crispPx'

// 시안 planet_stage(): 64px 행성은 112×72 무대의 (24, 6)에 있고 별은 행성 바깥이다.
// 배율 반올림으로 행성이 커지면(dpr 1.25 → 76.8px) 무대 오른쪽·아래와 오른쪽 별이 함께 밀려 행성을 담는다.
const PLANET_LEFT = 24
const PLANET_TOP = 6

function starsFor(size) {
  const right = PLANET_LEFT + size
  return [
    { cls: 'dump-st-1', left: 6, top: 18, color: 'var(--starlight)' },
    { cls: 'dump-st-2', left: right + 12, top: 8, color: 'var(--px-dot)' },
    { cls: 'dump-st-3', left: right + 6, top: PLANET_TOP + size - 14, color: 'var(--starlight)' },
  ]
}

// state 'run'만 움직인다(끝남·오류·환불은 'rest'). 움직임 줄이기면 'run'이어도 정적이다.
// sprite는 부르는 쪽이 spriteFor(PLANET_SPRITES, user?.equipments?.PLANET)로 골라 넘긴다.
export default function FloatingPlanet({ state, sprite }) {
  const dpr = useDevicePixelRatio()
  const reduced = useReducedMotion()
  const size = crispPx(64, 32, dpr)
  const moving = state === 'run' && !reduced
  return (
    <div
      className={`dump-pstage${moving ? ' is-run' : ''}`}
      style={{ width: PLANET_LEFT + size + 24, height: PLANET_TOP + size + 2 }}
      aria-hidden="true"
    >
      <span className="dump-pl" style={{ left: PLANET_LEFT, top: PLANET_TOP, width: size, height: size }}>
        <PixelSprite sprite={sprite} style={{ width: size, height: size }} />
      </span>
      {starsFor(size).map((s) => (
        <i key={s.cls} className={`dump-st ${s.cls}`} style={{ left: s.left, top: s.top, background: s.color }} />
      ))}
    </div>
  )
}
