import { CAT_DUOTONE, PIXEL_GRID, PIXEL_ICONS } from '../../assets/pixel/icons.generated'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import { crispPx } from '../../utils/crispPx'

// 색 상수는 앱(RN) 아이콘과 같은 값이어야 한다. 라이트·다크 구분 없음.
const GOLD = { line: '#7A4A0A', fill: '#F5C842' }
const WARN = { line: '#7A3A12', fill: '#F6D9A8' }

function catColors(name, cat) {
  if (Object.hasOwn(CAT_DUOTONE, cat)) return CAT_DUOTONE[cat]
  console.error(`PixelIcon: category key required for "${name}" (got ${JSON.stringify(cat)})`)
  return CAT_DUOTONE[name]
}

function layersOf(icon, name, cat, tone) {
  if (tone === 'mono') {
    if (icon.kind === 'art') console.error(`PixelIcon: tone "mono" is not supported for art icon "${name}"`)
    else return [{ d: icon.line, color: 'currentColor' }]
  }
  switch (icon.kind) {
    case 'cat': {
      const duo = catColors(name, cat)
      return [{ d: icon.line, color: duo.line }, { d: icon.fill, color: duo.fill }]
    }
    case 'gold':
      return [{ d: icon.line, color: GOLD.line }, { d: icon.fill, color: GOLD.fill }]
    case 'warn':
      return [{ d: icon.line, color: WARN.line }, { d: icon.fill, color: WARN.fill }]
    case 'mono':
      return [{ d: icon.line, color: 'currentColor' }, { d: icon.fill, color: 'currentColor' }]
    case 'art':
      return icon.layers
    default:
      throw new Error(`PixelIcon: unknown kind "${icon.kind}"`)
  }
}

export default function PixelIcon({ name, size, cat, tone, title, className }) {
  const dpr = useDevicePixelRatio()
  if (!Object.hasOwn(PIXEL_ICONS, name)) throw new Error(`PixelIcon: unknown icon "${name}"`)
  const icon = PIXEL_ICONS[name]
  // 칸 수의 정수배가 아니면 칸이 번진다. energy-sm(16칸)처럼 칸 수가 다른 아이콘은 그 칸 수가 기준이다.
  const grid = icon.grid ?? PIXEL_GRID
  const nominal = size ?? grid
  if (nominal % grid !== 0) console.error(`PixelIcon: size must be a multiple of ${grid}`)
  const px = crispPx(nominal, grid, dpr)

  const a11y = title ? { role: 'img' } : { 'aria-hidden': 'true' }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${grid} ${grid}`}
      width={px}
      height={px}
      shapeRendering="crispEdges"
      className={className}
      {...a11y}
    >
      {title && <title>{title}</title>}
      {layersOf(icon, name, cat, tone).filter((l) => l.d).map((l, i) => (
        <path key={i} d={l.d} fill={l.color} />
      ))}
    </svg>
  )
}
