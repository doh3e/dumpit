import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useAchievements from '../hooks/useAchievements'
import useLiveRefresh from '../hooks/useLiveRefresh'
import { PIXEL_ICONS } from '../assets/pixel/icons.generated'
import { PLANET_SPRITES, STICKER_SPRITES } from '../shop/registry'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'

function resolveAchievementIcon(iconName) {
  const key = typeof iconName === 'string' ? iconName.replace(/^[ai]-/, '') : ''
  if (key && Object.hasOwn(PIXEL_ICONS, key)) {
    return { name: key, cat: PIXEL_ICONS[key].kind === 'cat' ? key : undefined }
  }
  return { name: 'sparkle', cat: undefined }
}

function formatAchievedDate(value) {
  if (!value) return '달성'
  if (Array.isArray(value)) {
    const [, m, d] = value
    return m && d ? `${m}/${d} 달성` : '달성'
  }
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '달성'
  return `${d.getMonth() + 1}/${d.getDate()} 달성`
}

function filledCellCount(current, target, total = 20) {
  if (!target || target <= 0) return 0
  const ratio = Math.min(1, Math.max(0, (Number(current) || 0) / target))
  if (ratio <= 0) return 0
  if (ratio >= 1) return total
  return Math.max(1, Math.min(total - 1, Math.round(ratio * total)))
}

function ProgressCells({ current, target, label }) {
  const on = filledCellCount(current, target, 20)
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={Math.min(target, Math.max(0, Number(current) || 0))}
      className="px-cells"
    >
      {Array.from({ length: 20 }, (_, i) => (
        <i key={i} data-on={i < on ? '' : undefined} />
      ))}
    </span>
  )
}

export default function AchievementsPage() {
  const { user, refreshCoins } = useAuth()
  const { showToast } = useToast()
  const { achievements, items, achTotal, achDoneCount, achievementsLoading, achievementsFailed, loadAchievements } = useAchievements()
  const [equippingCode, setEquippingCode] = useState(null)
  const [localEquippedPlanet, setLocalEquippedPlanet] = useState(undefined)
  useEffect(() => {
    setLocalEquippedPlanet(undefined)
  }, [user?.equipments?.PLANET])

  const refresh = useCallback(() => loadAchievements({ silent: true }), [loadAchievements])
  useLiveRefresh(refresh, { enabled: !achievementsLoading })

  const equippedPlanet = localEquippedPlanet !== undefined
    ? localEquippedPlanet
    : (user?.equipments?.PLANET ?? null)

  const handleTogglePlanetEquip = async (item) => {
    const rewardCode = item?.rewardItemCode ?? item?.rewardCode
    if (!rewardCode || equippingCode) return
    const isEquipped = equippedPlanet === rewardCode
    setEquippingCode(rewardCode)
    try {
      if (isEquipped) {
        await api.delete('/shop/equip/PLANET')
        setLocalEquippedPlanet(null)
        showToast('기본 행성으로 되돌렸어요.', 'success')
      } else {
        await api.put('/shop/equip', { code: rewardCode })
        setLocalEquippedPlanet(rewardCode)
        showToast('행성을 장착했어요.', 'success')
      }
      await refreshCoins()
      window.dispatchEvent(new CustomEvent('dumpit:catalog-updated'))
    } catch {
      showToast('장착을 바꾸지 못했어요.', 'error')
    } finally {
      setEquippingCode(null)
    }
  }

  const inProgressAchievements = items.filter((a) => !a.achieved)
  const achievedAchievements = items.filter((a) => a.achieved)

  return (
    <div className="space-y-6">
      <nav aria-label="위치" className="flex items-center gap-2">
        <Link to="/mypage" className="px-tbtn px-tbtn-start text-sm">마이페이지</Link>
        <PixelMark name="chevron" size={12} className="-rotate-90 text-sub" />
        <span aria-current="page" className="font-galmuri text-sm font-bold text-dark">업적</span>
      </nav>
      <section aria-label="업적" className="min-w-0">
        <div className="flex items-baseline gap-2 min-h-[40px] mb-1" /* spacing-ok: 제목 띠 40, MyPage와 같은 높이 */>
          <h1 className="font-galmuri text-lg font-bold text-dark">업적</h1>
          {achievements && (
            <span className="font-dungeon text-[0.9375rem] text-sub">
              {achDoneCount} / {achTotal}
            </span>
          )}
        </div>
        <p className="text-[0.8125rem] leading-5 text-sub mb-2">
          업적을 이루면 상점에서 살 수 없는 꾸미기를 하나씩 받아요.
        </p>

        {achievementsLoading ? (
          <div aria-busy="true" className="py-4 space-y-2">
            <p className="text-sm text-sub">업적을 불러오는 중...</p>
          </div>
        ) : achievementsFailed && !achievements ? (
          <div role="status" className="flex flex-wrap items-center gap-2 py-4 text-sm text-sub">
            <span>업적을 불러오지 못했어요.</span>
            <button
              type="button"
              onClick={() => loadAchievements()}
              className="px-tbtn"
            >
              다시 시도
            </button>
          </div>
        ) : (
          <div>
            {inProgressAchievements.length > 0 && (
              <div>
                <p className="flex items-baseline gap-2 pt-2 pb-1 font-galmuri text-sm font-bold text-sub">
                  <span>진행 중</span>
                  <span className="font-dungeon text-[0.8125rem] font-normal">{inProgressAchievements.length}</span>
                </p>
                <ul className="divide-y-0">
                  {inProgressAchievements.map((item, idx) => {
                    const ico = resolveAchievementIcon(item.icon)
                    return (
                      <li
                        key={item.code}
                        className={`grid grid-cols-[24px_minmax(0,1fr)_32px] sm:grid-cols-[24px_minmax(0,1fr)_auto_32px] items-center gap-x-4 gap-y-2 min-h-14 sm:min-h-12 py-2 ${
                          idx > 0 ? 'border-t-2 border-dotted border-[color:var(--px-dot)]' : ''
                        }`}
                      >
                        <PixelIcon name={ico.name} cat={ico.cat} size={24} className="flex-none" />
                        <p className="min-w-0 font-galmuri text-[0.9375rem] text-dark truncate">
                          {item.title}
                        </p>
                        <div className="col-start-2 sm:col-start-auto flex items-center gap-2 sm:justify-end">
                          <ProgressCells
                            current={item.current}
                            target={item.target}
                            label={`${item.title} 진행도`}
                          />
                          <span className="font-dungeon text-[0.8125rem] text-dark whitespace-nowrap min-w-[64px] sm:text-right">
                            {item.current ?? 0} / {item.target}{item.unit || ''}
                          </span>
                        </div>
                        <span
                          role="img"
                          aria-label="꾸미기 — 아직 받지 않음"
                          className="row-start-1 col-start-3 sm:row-start-auto sm:col-start-auto grid h-8 w-8 flex-none place-items-center border-2 border-dotted border-[color:var(--px-dot)] font-dungeon text-sm text-sub"
                        >
                          ?
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {achievedAchievements.length > 0 && (
              <div className={inProgressAchievements.length > 0 ? 'mt-2' : ''}>
                <p className="flex items-baseline gap-2 pt-2 pb-1 font-galmuri text-sm font-bold text-sub">
                  <span>이룬 업적</span>
                  <span className="font-dungeon text-[0.8125rem] font-normal">{achievedAchievements.length}</span>
                </p>
                <ul>
                  {achievedAchievements.map((item, idx) => {
                    const ico = resolveAchievementIcon(item.icon)
                    const rewardCode = item.rewardItemCode ?? item.rewardCode
                    const rewardName = item.rewardItemName ?? item.rewardName
                    const isPlanet = item.rewardSlot === 'PLANET' || rewardCode?.startsWith('planet.')
                    const rewardSprite = rewardCode
                      ? (PLANET_SPRITES[rewardCode] || STICKER_SPRITES[rewardCode])
                      : null
                    const rewardAlt = rewardName || rewardSprite?.name || '전용 꾸미기'
                    const isEquipped = isPlanet && equippedPlanet === rewardCode
                    const isBusy = equippingCode === rewardCode

                    return (
                      <li
                        key={item.code}
                        className={`grid grid-cols-[24px_minmax(0,1fr)_32px] sm:grid-cols-[24px_minmax(0,1fr)_auto_32px] items-center gap-x-4 gap-y-1 min-h-14 sm:min-h-12 py-2 ${
                          idx > 0 ? 'border-t-2 border-dotted border-[color:var(--px-dot)]' : ''
                        }`}
                      >
                        <PixelIcon name={ico.name} cat={ico.cat} size={24} className="flex-none" />
                        <div className="min-w-0">
                          <p className="font-galmuri text-[0.9375rem] text-dark truncate">{item.title}</p>
                          {rewardName && (
                            <p className="text-xs text-sub truncate">{rewardName}</p>
                          )}
                        </div>
                        <div className="col-start-2 sm:col-start-auto flex flex-wrap items-center gap-2 sm:justify-end">
                          <span className="font-dungeon text-[0.8125rem] text-sub whitespace-nowrap">
                            {formatAchievedDate(item.achievedAt)}
                          </span>
                          {isPlanet && rewardCode && (
                            <button
                              type="button"
                              onClick={() => handleTogglePlanetEquip(item)}
                              aria-busy={isBusy}
                              disabled={Boolean(equippingCode)}
                              aria-pressed={isEquipped}
                              className={`px-tbtn px-tbtn-inline ${isEquipped ? 'font-bold text-primary' : ''}`}
                            >
                              {isEquipped ? '장착 중' : '장착'}
                            </button>
                          )}
                        </div>
                        <span className="col-start-3 row-start-1 row-span-2 sm:col-auto sm:row-auto grid h-8 w-8 flex-none place-items-center bg-chip">
                          {rewardSprite?.img ? (
                            <img
                              src={rewardSprite.img}
                              alt={rewardAlt}
                              title={rewardAlt}
                              width={32}
                              height={32}
                              className="h-8 w-8 object-contain"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          ) : (
                            <PixelIcon name="sparkle" size={24} title={rewardAlt} />
                          )}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
      <Link to="/shop" className="px-tbtn px-tbtn-start">상점으로</Link>
    </div>
  )
}
