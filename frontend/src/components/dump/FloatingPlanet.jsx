import PixelSprite from '../PixelSprite'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import useReducedMotion from '../../hooks/useReducedMotion'
import { crispPx } from '../../utils/crispPx'

// 별 자리(행성 바깥 정수 px)는 .dump-pstage CSS와 시안 planet_stage()를 따른다.
const STARS = [
  { cls: 'dump-st-1', left: 6, top: 18, color: 'var(--starlight)' },
  { cls: 'dump-st-2', left: 100, top: 8, color: 'var(--px-dot)' },
  { cls: 'dump-st-3', left: 94, top: 56, color: 'var(--starlight)' },
]

// state 'run'만 움직인다(끝남·오류·환불은 'rest'). 움직임 줄이기면 'run'이어도 정적이다.
// sprite는 부르는 쪽이 spriteFor(PLANET_SPRITES, user?.equipments?.PLANET)로 골라 넘긴다.
export default function FloatingPlanet({ state, sprite }) {
  const dpr = useDevicePixelRatio()
  const reduced = useReducedMotion()
  const size = crispPx(64, 32, dpr)
  const moving = state === 'run' && !reduced
  return (
    <div className={`dump-pstage${moving ? ' is-run' : ''}`} aria-hidden="true">
      <span className="dump-pl" style={{ width: size, height: size }}>
        <PixelSprite sprite={sprite} style={{ width: size, height: size }} />
      </span>
      {STARS.map((s) => (
        <i key={s.cls} className={`dump-st ${s.cls}`} style={{ left: s.left, top: s.top, background: s.color }} />
      ))}
    </div>
  )
}
