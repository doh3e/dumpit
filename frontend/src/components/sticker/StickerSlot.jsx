import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchOwnedStickers, getCachedOwnedStickers, stickerSprite } from './stickerCatalog'

const PIXELATED = { imageRendering: 'pixelated' }

// 시안 sticker-slot-i2.html의 #slot과 같은 17칸 도트를 2배(34)로 그린다
function SlotRing() {
  return (
    <svg width="34" height="34" viewBox="0 0 17 17" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M1 7h1v1h-1zM2 5h1v1h-1zM4 3h1v1h-1zM6 2h1v1h-1zM8 1h1v1h-1zM10 2h1v1h-1zM12 3h1v1h-1zM14 5h1v1h-1zM15 7h1v1h-1zM15 9h1v1h-1zM14 11h1v1h-1zM12 13h1v1h-1zM10 14h1v1h-1zM8 15h1v1h-1zM6 14h1v1h-1zM4 13h1v1h-1zM2 11h1v1h-1zM1 9h1v1h-1z"
      />
      <path fill="currentColor" d="M6 8h5v1h-5zM8 6h1v5h-1z" />
    </svg>
  )
}

function StickerImg({ src }) {
  return <img src={src} alt="" width={32} height={32} className="h-8 w-8 object-contain" style={PIXELATED} />
}

export function StickerSlot({ current, open, onToggle, disabled = false, trayId, ref }) {
  const sprite = stickerSprite(current)
  const label = sprite ? `부착된 스티커: ${sprite.name}` : '스티커 붙이기'

  // 모달 <dialog> 안에서는 Esc가 창 전체를 닫는다 — 열린 목록만 닫게 기본 동작을 막는다
  const handleKeyDown = (event) => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    onToggle()
  }

  // 함정: 고른 직후 포커스를 슬롯으로 돌리는 순간 저장 중이라 막힌다 — 네이티브 disabled는 포커스를 body로 떨군다.
  // 그래서 aria-disabled로 막고 누름만 무시한다
  return (
    <button
      ref={ref}
      type="button"
      onClick={disabled ? undefined : onToggle}
      onKeyDown={handleKeyDown}
      aria-disabled={disabled || undefined}
      aria-expanded={open}
      aria-controls={trayId}
      aria-label={label}
      title={label}
      className="px-sticker-slot"
    >
      {sprite ? <StickerImg src={sprite.img} /> : <SlotRing />}
    </button>
  )
}

function useOwnedStickers() {
  const [owned, setOwned] = useState(getCachedOwnedStickers)
  useEffect(() => {
    let active = true
    fetchOwnedStickers().then((list) => { if (active) setOwned(list) })
    return () => { active = false }
  }, [])
  return owned
}

export function StickerTray({ id, current, onSelect, disabled = false, onClose }) {
  const owned = useOwnedStickers()
  const titleId = `${id}-title`

  const handleKeyDown = (event) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onClose?.()
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- 안쪽 단추·링크에서 올라온 Esc만 받아 목록을 닫는다
    <div id={id} role="group" aria-labelledby={titleId} onKeyDown={handleKeyDown} className="px-sticker-tray">
      <div className="px-sticker-tray-head">
        <span id={titleId} className="px-sticker-tray-title">스티커</span>
        <span className="flex-1" />
        {current && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            disabled={disabled}
            aria-label="스티커 떼기"
            className="px-tbtn px-tbtn-danger"
          >
            떼기
          </button>
        )}
        {owned?.length > 0 && (
          <Link to="/shop" className="px-tbtn">상점에서 더 보기</Link>
        )}
      </div>

      {owned == null ? (
        <p className="text-xs font-bold text-dark">불러오는 중...</p>
      ) : owned.length === 0 ? (
        <div>
          <p className="text-xs font-bold text-dark">보유한 스티커가 없어요</p>
          <Link to="/shop" className="px-tbtn px-tbtn-start">상점에서 스티커를 살 수 있어요</Link>
        </div>
      ) : (
        <div className="px-sticker-grid">
          {owned.map((sticker) => (
            <button
              key={sticker.code}
              type="button"
              onClick={() => onSelect(sticker.code)}
              disabled={disabled}
              aria-pressed={current === sticker.code}
              aria-label={`스티커 ${sticker.name}`}
              title={`스티커 ${sticker.name}`}
              className="px-cell"
            >
              <StickerImg src={sticker.img} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
