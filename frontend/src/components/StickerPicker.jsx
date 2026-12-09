import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { STICKER_SPRITES, spriteFor } from '../shop/registry'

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
      const items = Array.isArray(res.data?.items) ? res.data.items : []
      const owned = items
        .filter((item) => item.type === 'STICKER' && item.owned)
        .map((item) => ({ code: item.code, ...spriteFor(STICKER_SPRITES, item.code) }))
        .filter((sticker) => sticker.img)
      ownedCache = owned
      return owned
    })
    .catch(() => {
      ownedPromise = null
      return []
    })

  return ownedPromise
}

const POPOVER_WIDTH = 224 // w-56
const POPOVER_EST_HEIGHT = 214 // 플립 판단용 추정치 (두 줄 격자 + 떼기 버튼 + 패딩)
const VIEWPORT_MARGIN = 8

export default function StickerPicker({ current, onSelect, align = 'end' }) {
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
      // 캐시가 따뜻하면 로딩 플래시 없이 바로 반영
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

    // 아래 공간이 모자라고 위 공간이 충분하면 트리거 위로 플립
    const flipUp = rect.bottom + POPOVER_EST_HEIGHT > window.innerHeight - VIEWPORT_MARGIN
      && rect.top > POPOVER_EST_HEIGHT + VIEWPORT_MARGIN
    if (flipUp) {
      return { left, bottom: window.innerHeight - rect.top + 4 }
    }
    return { left, top: rect.bottom + 4 }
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
      className="fixed z-50 w-56"
      style={popoverPos}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="surface-refined border border-line p-3">
        {loading ? (
          <p className="py-3 text-center text-xs font-bold text-sub">불러오는 중...</p>
        ) : owned.length === 0 ? (
          <div className="py-2 text-center">
            <p className="text-xs font-bold text-dark">보유한 스티커가 없어요</p>
            <Link
              to="/shop"
              onClick={(event) => { event.stopPropagation(); setOpen(false) }}
              className="btn-refined btn-refined-text mt-2 !px-2 text-xs text-primary"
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
                  onClick={(event) => handleChoose(event, sticker.code)}
                  aria-pressed={current === sticker.code}
                  className={`btn-refined !h-11 !w-11 !p-0 ${
                    current === sticker.code ? 'btn-refined-selected' : ''
                  }`}
                >
                  <img
                    src={sticker.img}
                    alt={sticker.name}
                    className="h-6 w-6 object-contain"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </button>
              ))}
            </div>
            {current && (
              <button
                type="button"
                onClick={(event) => handleChoose(event, null)}
                className="btn-refined btn-refined-danger mt-3 w-full text-xs"
              >
                떼기
              </button>
            )}
            <div className="mt-2 text-center">
              <Link
                to="/shop"
                onClick={(event) => { event.stopPropagation(); setOpen(false) }}
                className="btn-refined btn-refined-text !px-2 text-[0.6875rem] text-sub hover:text-dark"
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
      <button
        ref={buttonRef}
        type="button"
        onClick={handleTriggerClick}
        aria-expanded={open}
        aria-label={currentSprite ? `부착된 스티커: ${currentSprite.name}` : '스티커 붙이기'}
        title={currentSprite ? currentSprite.name : '스티커 붙이기'}
        className={
          currentSprite
            ? 'btn-refined btn-refined-text !h-11 !w-11 !rounded-full !p-0 flex-shrink-0'
            : 'btn-refined !h-11 !w-11 !rounded-full !border-dashed !p-0 text-sub flex-shrink-0'
        }
      >
        {currentSprite ? (
          <img
            src={currentSprite.img}
            alt={currentSprite.name}
            className="h-4 w-4 object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
        ) : (
          <span className="text-[0.6875rem] leading-none font-black">+</span>
        )}
      </button>

      {popover && (inDialog ? popover : createPortal(popover, document.body))}
    </div>
  )
}
