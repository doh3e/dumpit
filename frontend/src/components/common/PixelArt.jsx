import { PIXEL_ART } from '../../assets/pixel/icons.generated'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import { crispPx } from '../../utils/crispPx'

export default function PixelArt({ name, scale = 1, title, className }) {
  const dpr = useDevicePixelRatio()
  if (!Object.hasOwn(PIXEL_ART, name)) throw new Error(`PixelArt: unknown art "${name}"`)
  if (!Number.isInteger(scale) || scale < 1) console.error('PixelArt: scale must be a positive integer')
  const { grid, layers } = PIXEL_ART[name]
  const px = crispPx(grid * scale, grid, dpr)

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
      {layers.map((layer, i) => (
        <path key={i} d={layer.d} fill={layer.color} />
      ))}
    </svg>
  )
}
