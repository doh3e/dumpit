/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchOwnedStickers, getCachedOwnedStickers } from './stickerCatalog'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: { get: mocks.get } }
})

function catalogOf(...codes) {
  return { data: { items: codes.map((code) => ({ type: 'STICKER', owned: true, code })) } }
}

beforeEach(() => {
  mocks.get.mockReset()
  window.dispatchEvent(new Event('dumpit:catalog-updated'))
})

describe('stickerCatalog', () => {
  it('응답 전에 무효화되면 옛 응답이 캐시를 다시 채우지 않는다', async () => {
    let resolveStale
    mocks.get
      .mockReturnValueOnce(new Promise((resolve) => { resolveStale = resolve }))
      .mockResolvedValueOnce(catalogOf('sticker.star', 'sticker.heart'))

    const stale = fetchOwnedStickers()
    window.dispatchEvent(new Event('dumpit:catalog-updated'))
    resolveStale(catalogOf('sticker.star'))
    expect((await stale).map((s) => s.code)).toEqual(['sticker.star'])
    expect(getCachedOwnedStickers()).toBeNull()

    const fresh = await fetchOwnedStickers()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect(fresh.map((s) => s.code)).toEqual(['sticker.star', 'sticker.heart'])
    expect(getCachedOwnedStickers()).toBe(fresh)
  })

  it('무효화 뒤 새 요청이 진행 중이면 옛 요청의 실패가 새 요청을 지우지 않는다', async () => {
    let rejectStale
    let resolveFresh
    mocks.get
      .mockReturnValueOnce(new Promise((_, reject) => { rejectStale = reject }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveFresh = resolve }))

    const stale = fetchOwnedStickers()
    window.dispatchEvent(new Event('dumpit:catalog-updated'))
    const fresh = fetchOwnedStickers()
    rejectStale(new Error('offline'))
    expect(await stale).toEqual([])

    expect(fetchOwnedStickers()).toBe(fresh)
    resolveFresh(catalogOf('sticker.star'))
    expect((await fresh).map((s) => s.code)).toEqual(['sticker.star'])
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('같은 요청이 진행 중이면 다시 부르지 않고 결과를 캐시한다', async () => {
    mocks.get.mockResolvedValue(catalogOf('sticker.star'))
    const first = fetchOwnedStickers()
    expect(fetchOwnedStickers()).toBe(first)
    const owned = await first
    expect(getCachedOwnedStickers()).toBe(owned)
    await fetchOwnedStickers()
    expect(mocks.get).toHaveBeenCalledTimes(1)
  })
})
