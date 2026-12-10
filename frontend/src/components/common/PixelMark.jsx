import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import { crispPx } from '../../utils/crispPx'

const GRID = 12
const PATHS = {
  check: 'M1 5h2v2h-2zM2 6h2v2h-2zM3 7h2v2h-2zM4 8h2v2h-2zM5 7h2v2h-2zM6 6h2v2h-2zM7 5h2v2h-2zM8 4h2v2h-2zM9 3h2v2h-2zM10 2h2v2h-2z',
  chevron: 'M2 4h2v1h-2zM3 5h2v1h-2zM4 6h2v1h-2zM5 7h2v1h-2zM6 6h2v1h-2zM7 5h2v1h-2zM8 4h2v1h-2z',
  plus: 'M5 2h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
  close: 'M2 2h2v2h-2zM3 3h2v2h-2zM4 4h2v2h-2zM5 5h2v2h-2zM6 6h2v2h-2zM7 7h2v2h-2zM8 8h2v2h-2zM8 2h2v2h-2zM7 3h2v2h-2zM6 4h2v2h-2zM5 5h2v2h-2zM4 6h2v2h-2zM3 7h2v2h-2zM2 8h2v2h-2z',
}

export default function PixelMark({ name, size = 12, className }) {
  const dpr = useDevicePixelRatio()
  if (!Object.hasOwn(PATHS, name)) throw new Error(`PixelMark: unknown mark "${name}"`)
  if (size % GRID !== 0) console.error('PixelMark: size must be a multiple of 12')
  const px = crispPx(size, GRID, dpr)
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${GRID} ${GRID}`}
      width={px}
      height={px}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      <path d={PATHS[name]} fill="currentColor" />
    </svg>
  )
}
