import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { STICKER_SPRITES, spriteFor } from '../shop/registry'
import PixelMark from './common/PixelMark'

// 모듈 레벨 캐시 — 여러 StickerPicker 인스턴스가 /shop/catalog 결과를 공유.
// 최초 팝오버 오픈 시 fetch, 'dumpit:catalog-updated' 수신 시 무효화.
let ownedCache = null
let ownedPromise = null

function invalidateOwnedCache() {
  ownedCache = null
  ownedPromise = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('dumpit:catalog-updated', invalidateOwnedCache)
}

function fetchOwnedStickers() {
  if (ownedCache) return Promise.resolve(ownedCache)
  if (ownedPromise) return ownedPromise

  ownedPromise = api.get('/shop/catalog')
    .then((res) => {
      const byCode = new Map()
      const items = Array.isArray(res.data?.items) ? res.data.items : []
      for (const item of items) {
        if (item?.type !== 'STICKER' || !item?.owned) continue
        const sprite = spriteFor(STICKER_SPRITES, item.code)
        if (sprite?.img) byCode.set(item.code, { code: item.code, ...sprite })
      }
      // 업적 전용 스티커 포함 보유 스티커 코드 목록 (ShopService.CatalogResponse.ownedStickers)
      const ownedStickers = Array.isArray(res.data?.ownedStickers) ? res.data.ownedStickers : []
      for (const code of ownedStickers) {
        if (!code || byCode.has(code)) continue
        const sprite = STICKER_SPRITES[code]
        if (sprite?.img) byCode.set(code, { code, ...sprite })
      }
      const owned = Array.from(byCode.values())
      ownedCache = owned
      return owned
    })
    .catch(() => {
      ownedPromise = null
      return []
    })

  return ownedPromise
}

const POPOVER_WIDTH = 228
const POPOVER_EST_HEIGHT = 228 // 플립 판단용 추정치 (두 줄 격자 + 떼기 버튼 + 패딩)
const VIEWPORT_MARGIN = 8

export default function StickerPicker({ current, onSelect, align = 'end', variant = 'icon', label = '스티커' }) {
  const [open, setOpen] = useState(false)
  const [owned, setOwned] = useState(ownedCache || [])
  const [loading, setLoading] = useState(false)
  const [popoverPos, setPopoverPos] = useState(null)
  const [inDialog, setInDialog] = useState(false)
  const triggerRef = useRef(null)
  const buttonRef = useRef(null)
  const popoverRef = useRef(null)

  useEffect(() => {
    if (!open) return

    const handleClick = (event) => {
      if (triggerRef.current?.contains(event.target)) return
      if (popoverRef.current?.contains(event.target)) return
      setOpen(false)
    }

    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  useEffect(() => {
    if (!open || loading) return
    popoverRef.current?.querySelector('button, a[href]')?.focus()
  }, [open, loading])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  // 포털로 띄운 팝오버의 키 이벤트도 React 트리를 따라 여기로 온다.
  // preventDefault가 모달 <dialog>의 Esc 닫기(cancel)를 막아 팝오버만 닫힌다.
  const handleKeyDown = (event) => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }

  const loadOwned = useCallback(() => {
    if (ownedCache) {
      setOwned(ownedCache)
      return
    }
    setLoading(true)
    fetchOwnedStickers()
      .then(setOwned)
      .finally(() => setLoading(false))
  }, [])

  const computePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return null

    let left = align === 'start' ? rect.left : rect.right - POPOVER_WIDTH
    left = Math.min(left, window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN)
    left = Math.max(left, VIEWPORT_MARGIN)

    const flipUp = rect.bottom + POPOVER_EST_HEIGHT > window.innerHeight - VIEWPORT_MARGIN
      && rect.top > POPOVER_EST_HEIGHT + VIEWPORT_MARGIN
    if (flipUp) {
      return { left, bottom: window.innerHeight - rect.top + 6 }
    }
    return { left, top: rect.bottom + 6 }
  }

  const handleTriggerClick = (event) => {
    event.stopPropagation()
    if (open) {
      setOpen(false)
      return
    }
    setPopoverPos(computePosition())
    // 모달 <dialog>(showModal) 안에서 body로 띄우면 top layer 아래 inert라 눌리지 않고, dialog 끝에 붙이면 Tab 순서가
    // 저장 버튼 뒤로 밀린다 — 대화상자 안에서는 트리거 바로 뒤에 그린다(fixed라 보이는 자리는 같다)
    setInDialog(Boolean(triggerRef.current?.closest('dialog')))
    loadOwned()
    setOpen(true)
  }

  const handleChoose = (event, code) => {
    event.stopPropagation()
    close()
    onSelect(code)
  }

  const currentSprite = current ? spriteFor(STICKER_SPRITES, current) : null

  const popover = open && popoverPos ? (
    <div
      ref={popoverRef}
      role="presentation"
      className="fixed z-50"
      style={{ width: `${POPOVER_WIDTH}px`, ...popoverPos }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-pop p-3">
        {loading ? (
          <p className="py-3 text-center text-xs font-bold text-sub">불러오는 중...</p>
        ) : owned.length === 0 ? (
          <div className="py-2 text-center space-y-1.5">
            <p className="text-xs font-bold text-dark">보유한 스티커가 없어요</p>
            <Link
              to="/shop"
              onClick={(event) => { event.stopPropagation(); setOpen(false) }}
              className="px-tbtn !min-h-[36px] text-xs text-primary"
            >
              상점에서 스티커를 살 수 있어요
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              {owned.map((sticker) => (
                <button
                  key={sticker.code}
                  type="button"
                  title={sticker.name}
                  aria-label={sticker.name}
                  onClick={(event) => handleChoose(event, sticker.code)}
                  aria-pressed={current === sticker.code}
                  className="px-cell !h-11 !w-11 !min-h-0 !p-0"
                >
                  <img
                    src={sticker.img}
                    alt={sticker.name}
                    width={32}
                    height={32}
                    className="h-8 w-8 object-contain"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </button>
              ))}
            </div>
            {current && (
              <div className="mt-2.5 pt-2 border-t-2 border-dotted border-[color:var(--px-dot)] flex justify-center">
                <button
                  type="button"
                  onClick={(event) => handleChoose(event, null)}
                  className="px-tbtn px-tbtn-danger !min-h-[36px] text-xs"
                >
                  떼기
                </button>
              </div>
            )}
            <div className="mt-1.5 text-center">
              <Link
                to="/shop"
                onClick={(event) => { event.stopPropagation(); setOpen(false) }}
                className="px-tbtn !min-h-[36px] text-xs text-sub"
              >
                상점에서 더 보기
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null

  return (
    <div
      className="inline-block"
      role="presentation"
      ref={triggerRef}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      {variant === 'text' ? (
        <button
          ref={buttonRef}
          type="button"
          onClick={handleTriggerClick}
          aria-expanded={open}
          className="px-tbtn text-sm"
        >
          {label}
        </button>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          onClick={handleTriggerClick}
          aria-expanded={open}
          aria-label={currentSprite ? `부착된 스티커: ${currentSprite.name}` : '스티커 붙이기'}
          title={currentSprite ? currentSprite.name : '스티커 붙이기'}
          className="px-cat-btn px-hit flex-shrink-0"
        >
          {currentSprite ? (
            <img
              src={currentSprite.img}
              alt={currentSprite.name}
              width={16}
              height={16}
              className="h-4 w-4 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <PixelMark name="plus" size={12} className="text-sub" />
          )}
        </button>
      )}

      {popover && (inDialog ? popover : createPortal(popover, document.body))}
    </div>
  )
}
