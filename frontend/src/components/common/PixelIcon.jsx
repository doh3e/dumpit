import { PIXEL_GRID, PIXEL_ICONS } from '../../assets/pixel/icons.generated'

// 색 상수는 앱(RN) 아이콘과 같은 값이어야 한다. 라이트·다크 구분 없음.
const GOLD = { line: '#7A4A0A', fill: '#F5C842' }
const WARN = { line: '#7A3A12', fill: '#F6D9A8' }

function layersOf(icon, cat) {
  switch (icon.kind) {
    case 'cat':
      return [
        { d: icon.line, color: `color-mix(in srgb, ${cat} 62%, #1A120C)` },
        { d: icon.fill, color: `color-mix(in srgb, ${cat} 42%, #FFFFFF)` },
      ]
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

export default function PixelIcon({ name, size = PIXEL_GRID, cat, title, className }) {
  if (!Object.hasOwn(PIXEL_ICONS, name)) throw new Error(`PixelIcon: unknown icon "${name}"`)
  const icon = PIXEL_ICONS[name]
  if (size % PIXEL_GRID !== 0) console.error(`PixelIcon: size must be a multiple of ${PIXEL_GRID}`)
  if (icon.kind === 'cat' && !cat) console.error(`PixelIcon: cat color required for "${name}"`)

  const a11y = title ? { role: 'img' } : { 'aria-hidden': 'true' }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${PIXEL_GRID} ${PIXEL_GRID}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
      {...a11y}
    >
      {title && <title>{title}</title>}
      {layersOf(icon, cat).filter((l) => l.d).map((l, i) => (
        <path key={i} d={l.d} fill={l.color} />
      ))}
    </svg>
  )
}
