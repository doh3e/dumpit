import { LOGOS } from '../../assets/pixel/logo.generated'
import useDevicePixelRatio from '../../hooks/useDevicePixelRatio'
import { crispPx } from '../../utils/crispPx'

export default function PixelLogo({ variant = 'text', scale = 1, title = '덤핏', className }) {
  const dpr = useDevicePixelRatio()
  if (!Object.hasOwn(LOGOS, variant)) throw new Error(`PixelLogo: unknown variant "${variant}"`)
  if (!Number.isInteger(scale) || scale < 1) console.error('PixelLogo: scale must be a positive integer')
  const { w, h, layers } = LOGOS[variant]

  const a11y = title ? { role: 'img' } : { 'aria-hidden': 'true' }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${w} ${h}`}
      width={crispPx(w * scale, w, dpr)}
      height={crispPx(h * scale, h, dpr)}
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
