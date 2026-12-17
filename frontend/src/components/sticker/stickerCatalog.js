import api from '../../services/api'
import { STICKER_SPRITES, spriteFor } from '../../shop/registry'

// 여러 화면이 /shop/catalog 결과를 공유한다. 상점 구매·업적 보상이 'dumpit:catalog-updated'를 보내면 비운다
let ownedCache = null
let ownedPromise = null

export function invalidateOwnedCache() {
  ownedCache = null
  ownedPromise = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('dumpit:catalog-updated', invalidateOwnedCache)
}

export function getCachedOwnedStickers() {
  return ownedCache
}

export function fetchOwnedStickers() {
  if (ownedCache) return Promise.resolve(ownedCache)
  if (ownedPromise) return ownedPromise

  // 응답 전에 무효화되면(구매·업적 보상) 옛 응답이 캐시를 다시 채우지 않게 지금 요청일 때만 쓴다
  const request = api.get('/shop/catalog')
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
      if (ownedPromise === request) ownedCache = owned
      return owned
    })
    .catch(() => {
      if (ownedPromise === request) ownedPromise = null
      return []
    })

  ownedPromise = request
  return request
}

export function stickerSprite(code) {
  return code ? STICKER_SPRITES[code] ?? null : null
}
