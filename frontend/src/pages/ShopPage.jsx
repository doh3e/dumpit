import { useCallback, useEffect, useMemo, useState } from 'react'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useDarkTheme from '../hooks/useDarkTheme'
import useReducedMotion from '../hooks/useReducedMotion'
import RocketLaunch from '../components/RocketLaunch'
import PixelSprite from '../components/PixelSprite'
import Dialog from '../components/Dialog'
import TabStrip from '../components/common/TabStrip'
import PixelIcon from '../components/common/PixelIcon'
import { applySkinsTransient, applyCachedSkins } from '../shop/applySkins'
import {
  PLANET_SPRITES,
  CELEBRATION_SPRITES,
  STICKER_SPRITES,
  spriteFor,
} from '../shop/registry'

const LIVE_PREVIEW_SLOTS = ['BACKGROUND', 'CHROME', 'POMODORO']

const SHOP_TABS = [
  { id: 'BACKGROUND', label: '배경' },
  { id: 'CHROME', label: '메뉴' },
  { id: 'POMODORO', label: '뽀모도로' },
  { id: 'PLANET', label: '행성' },
  { id: 'CELEBRATION', label: '완료 축하' },
  { id: 'STICKER', label: '스티커' },
]

const SLOT_USAGE = {
  BACKGROUND: '화면 전체 색',
  CHROME: '사이드바와 머리줄 색',
  POMODORO: '사이드바 플레이어와 위젯 색',
  PLANET: '대시보드 궤도선 · 브레인덤프 처리 화면',
  CELEBRATION: '오늘 할 일을 다 끝냈을 때',
  STICKER: '할 일과 아이디어에 붙여요',
}

const SPRITE_MAP_BY_SLOT = {
  PLANET: PLANET_SPRITES,
  CELEBRATION: CELEBRATION_SPRITES,
}

function skinKeyOf(code) {
  if (!code || typeof code !== 'string') return undefined
  const parts = code.split('.')
  return parts.length > 1 ? parts[parts.length - 1] : undefined
}

function withObjectParticle(word) {
  if (!word) return ''
  const ch = word.charCodeAt(word.length - 1)
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    return (ch - 0xac00) % 28 !== 0 ? `${word}을` : `${word}를`
  }
  return `${word}을(를)`
}

/**
 * 64×64 작은 견본 (목록 행 · 구매 확인 창).
 * 배경·메뉴·뽀모도로는 32×32 도트 조합을 ×2(64px)로, 스프라이트는 정수배로 그린다.
 */
function SmallItemPreview({ item, theme }) {
  const skin = skinKeyOf(item.code)

  if (item.slot === 'BACKGROUND') {
    return (
      <div
        className="shop-scope shop-scope-bg relative h-16 w-16 flex-none overflow-hidden"
        data-theme={theme}
        data-skin-bg={skin}
      >
        <svg viewBox="0 0 32 32" width={64} height={64} shapeRendering="crispEdges" aria-hidden="true" className="block h-16 w-16">
          <rect x="4" y="4" width="24" height="13" fill="var(--card)" />
          <rect x="4" y="3" width="24" height="1" fill="var(--line)" />
          <rect x="4" y="17" width="24" height="1" fill="var(--line)" />
          <rect x="3" y="4" width="1" height="13" fill="var(--line)" />
          <rect x="28" y="4" width="1" height="13" fill="var(--line)" />
          <rect x="6" y="6" width="7" height="7" fill="var(--accent-fill)" />
          <rect x="8" y="9" width="3" height="1" fill="var(--on-accent)" />
          <rect x="16" y="6" width="10" height="2" fill="var(--accent-text)" />
          <rect x="16" y="10" width="7" height="2" fill="var(--fg)" />
          <rect x="2" y="22" width="28" height="7" fill="var(--chip)" />
          <rect x="3" y="23" width="11" height="5" fill="var(--accent-soft)" />
          <rect x="5" y="25" width="7" height="1" fill="var(--on-accent-soft)" />
          <rect x="17" y="25" width="4" height="1" fill="var(--fg)" />
          <rect x="23" y="25" width="4" height="1" fill="var(--fg)" />
        </svg>
      </div>
    )
  }

  if (item.slot === 'CHROME') {
    return (
      <div
        className="shop-scope relative h-16 w-16 flex-none overflow-hidden bg-accent"
        data-theme={theme}
        data-skin-chrome={skin}
      >
        <div className="shop-scope-chrome absolute inset-x-0 top-0 h-3" />
        <div className="shop-scope-chrome absolute bottom-0 left-0 top-3 w-[18px]" />
        <svg viewBox="0 0 32 32" width={64} height={64} shapeRendering="crispEdges" aria-hidden="true" className="relative block h-16 w-16">
          <rect x="0" y="6" width="32" height="1" fill="var(--px-line)" />
          <rect x="9" y="7" width="1" height="25" fill="var(--chrome-line)" />
          <rect x="2" y="2" width="6" height="2" fill="#CF3B21" />
          <rect x="1" y="10" width="7" height="3" fill="var(--accent-soft)" />
          <rect x="2" y="16" width="5" height="1" fill="var(--fg)" />
          <rect x="2" y="20" width="5" height="1" fill="var(--fg)" />
          <rect x="14" y="12" width="14" height="8" fill="var(--card)" />
          <rect x="16" y="15" width="9" height="2" fill="var(--fg)" />
        </svg>
      </div>
    )
  }

  if (item.slot === 'POMODORO') {
    return (
      <div
        className="shop-scope relative h-16 w-16 flex-none overflow-hidden bg-accent"
        data-theme={theme}
        data-skin-pomodoro={skin}
      >
        <svg viewBox="0 0 32 32" width={64} height={64} shapeRendering="crispEdges" aria-hidden="true" className="block h-16 w-16">
          <rect x="3" y="4" width="10" height="10" fill="var(--pomo-focus)" />
          <rect x="6" y="6" width="1" height="6" fill="var(--on-pomo-focus)" />
          <rect x="7" y="7" width="1" height="4" fill="var(--on-pomo-focus)" />
          <rect x="8" y="8" width="1" height="2" fill="var(--on-pomo-focus)" />
          <rect x="16" y="8" width="13" height="2" fill="var(--line)" />
          <rect x="16" y="8" width="8" height="2" fill="var(--pomo-focus)" />
          <rect x="3" y="19" width="26" height="9" fill="var(--pomo-break)" />
          <rect x="6" y="23" width="12" height="2" fill="var(--pomo-break-line)" />
          <rect x="21" y="22" width="5" height="4" fill="var(--pomo-break-line)" />
        </svg>
      </div>
    )
  }

  const map = item.type === 'STICKER' ? STICKER_SPRITES : SPRITE_MAP_BY_SLOT[item.slot]
  const sprite = spriteFor(map || {}, item.code)
  if (!sprite) return <div className="h-16 w-16 flex-none bg-accent" />

  const spriteSizeClass = item.slot === 'PLANET'
    ? 'h-16 w-16'
    : item.code === 'celeb.bonfire'
      ? 'h-12 w-12'
      : 'h-12 w-12'

  return (
    <div className="flex h-16 w-16 flex-none items-center justify-center bg-accent">
      <PixelSprite sprite={sprite} className={`${spriteSizeClass} object-contain`} />
    </div>
  )
}

/**
 * 96×64 작은 대시보드 그림 (×4 = 384×256).
 * 현재 장착 상태 위에 선택한 상품 하나만 바꿔 입혀서 보여준다.
 */
function MiniDashboardPreview({ bgSkin, chromeSkin, pomoSkin, theme, label }) {
  const scopeAttrs = {
    'data-theme': theme,
    ...(bgSkin ? { 'data-skin-bg': bgSkin } : {}),
    ...(chromeSkin ? { 'data-skin-chrome': chromeSkin } : {}),
    ...(pomoSkin ? { 'data-skin-pomodoro': pomoSkin } : {}),
  }

  return (
    <div
      className="shop-scope shop-scope-bg relative w-full aspect-[3/2] overflow-hidden"
      role="img"
      aria-label={label}
      {...scopeAttrs}
    >
      {/* 크롬(머리줄·사이드바) 영역 — 컨셉 메뉴 장식 타일 적용 */}
      <div className="shop-scope-chrome absolute left-0 top-0 h-[12.5%] w-full" />
      <div className="shop-scope-chrome absolute left-0 top-[14.0625%] bottom-0 w-[22.9167%]" />

      <svg
        viewBox="0 0 96 64"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="relative block h-full w-full"
      >
        {/* 머리줄 경계 · 로고 · 자원 */}
        <rect x="0" y="8" width="96" height="1" fill="var(--px-line)" />
        <rect x="3" y="2" width="13" height="4" fill="#CF3B21" />
        <rect x="4" y="3" width="11" height="2" fill="#FEEAA7" />
        <rect x="73" y="3" width="2" height="3" fill="#F5C842" />
        <rect x="76" y="4" width="5" height="1" fill="var(--fg)" />
        <rect x="84" y="3" width="3" height="3" fill="#F5C842" />
        <rect x="88" y="4" width="4" height="1" fill="var(--fg)" />

        {/* 사이드바 메뉴 + 뽀모도로 플레이어 */}
        <rect x="22" y="9" width="1" height="55" fill="var(--chrome-line)" />
        <rect x="2" y="12" width="18" height="5" fill="var(--accent-soft)" />
        <rect x="4" y="14" width="10" height="1" fill="var(--on-accent-soft)" />
        <rect x="4" y="20" width="11" height="1" fill="var(--fg)" />
        <rect x="4" y="24" width="8" height="1" fill="var(--fg)" />
        <rect x="4" y="28" width="10" height="1" fill="var(--fg)" />
        <rect x="4" y="32" width="7" height="1" fill="var(--fg)" />
        <rect x="2" y="36" width="18" height="1" fill="var(--px-dot)" />

        {/* 사이드바 뽀모도로: 집중(--pomo-focus) + 휴식(--pomo-break / --pomo-break-line) */}
        <rect x="3" y="39" width="9" height="1" fill="var(--fg)" />
        <rect x="3" y="42" width="16" height="1" fill="var(--line)" />
        <rect x="3" y="42" width="7" height="1" fill="var(--pomo-focus)" />
        <rect x="9" y="41" width="2" height="3" fill="var(--pomo-focus)" />
        <rect x="3" y="48" width="3" height="3" fill="var(--sub)" />
        <rect x="8" y="46" width="7" height="7" fill="var(--pomo-focus)" />
        <rect x="10" y="47" width="1" height="5" fill="var(--on-pomo-focus)" />
        <rect x="11" y="48" width="1" height="3" fill="var(--on-pomo-focus)" />
        <rect x="12" y="49" width="1" height="1" fill="var(--on-pomo-focus)" />
        <rect x="17" y="48" width="3" height="3" fill="var(--fg)" />
        <rect x="2" y="55" width="18" height="5" fill="var(--pomo-break)" />
        <rect x="4" y="57" width="10" height="1" fill="var(--pomo-break-line)" />

        {/* 하루 제목(형광펜) */}
        <rect x="27" y="12" width="34" height="3" fill="var(--accent-soft)" />
        <rect x="28" y="11" width="31" height="2" fill="var(--fg)" />

        {/* 히어로 상자 (유일한 테두리 상자) */}
        <rect x="28" y="18" width="62" height="14" fill="var(--card)" />
        <rect x="28" y="17" width="62" height="1" fill="var(--px-line)" />
        <rect x="28" y="32" width="62" height="1" fill="var(--px-line)" />
        <rect x="27" y="18" width="1" height="14" fill="var(--px-line)" />
        <rect x="90" y="18" width="1" height="14" fill="var(--px-line)" />
        <rect x="31" y="20" width="10" height="1" fill="var(--accent-text)" />
        <rect x="31" y="23" width="32" height="2" fill="var(--fg)" />
        <rect x="31" y="27" width="12" height="1" fill="var(--fg)" />
        <rect x="31" y="29" width="22" height="1" fill="var(--sub)" />
        <rect x="80" y="20" width="7" height="7" fill="var(--card)" />
        <rect x="80" y="19" width="7" height="1" fill="var(--accent-fill)" />
        <rect x="80" y="27" width="7" height="1" fill="var(--accent-fill)" />
        <rect x="79" y="20" width="1" height="7" fill="var(--accent-fill)" />
        <rect x="87" y="20" width="1" height="7" fill="var(--accent-fill)" />
        <rect x="79" y="29" width="9" height="1" fill="var(--accent-text)" />

        {/* 궤도선 */}
        <rect x="28" y="40" width="62" height="1" fill="var(--sub)" />
        <rect x="28" y="40" width="26" height="1" fill="var(--accent-fill)" />
        <rect x="38" y="39" width="3" height="3" fill="var(--accent-fill)" />
        <rect x="53" y="35" width="4" height="1" fill="var(--accent-text)" />
        <rect x="53" y="38" width="3" height="4" fill="#3E9C98" />
        <rect x="52" y="39" width="5" height="2" fill="#3E9C98" />
        <rect x="55" y="39" width="1" height="2" fill="#2A6D6E" />
        <rect x="66" y="39" width="3" height="3" fill="var(--px-line)" />
        <rect x="67" y="40" width="1" height="1" fill="var(--bg)" />
        <rect x="78" y="39" width="3" height="3" fill="var(--px-line)" />
        <rect x="79" y="40" width="1" height="1" fill="var(--bg)" />
        <rect x="88" y="39" width="3" height="3" fill="var(--px-line)" />
        <rect x="89" y="40" width="1" height="1" fill="var(--bg)" />

        {/* 해야 할 일 머리줄 + 채움 버튼 */}
        <rect x="27" y="45" width="17" height="2" fill="var(--fg)" />
        <rect x="46" y="46" width="2" height="1" fill="var(--sub)" />
        <rect x="75" y="44" width="16" height="5" fill="var(--accent-fill)" />
        <rect x="78" y="46" width="10" height="1" fill="var(--on-accent)" />

        {/* 탭 띠 */}
        <rect x="27" y="51" width="64" height="5" fill="var(--chip)" />
        <rect x="28" y="52" width="9" height="3" fill="var(--accent-soft)" />
        <rect x="30" y="53" width="5" height="1" fill="var(--on-accent-soft)" />
        <rect x="40" y="53" width="5" height="1" fill="var(--fg)" />
        <rect x="48" y="53" width="7" height="1" fill="var(--fg)" />
        <rect x="58" y="53" width="7" height="1" fill="var(--fg)" />

        {/* 할 일 행 */}
        <rect x="28" y="58" width="3" height="3" fill="var(--px-line)" />
        <rect x="29" y="59" width="1" height="1" fill="var(--card)" />
        <rect x="33" y="58" width="24" height="1" fill="var(--fg)" />
        <rect x="33" y="60" width="15" height="1" fill="var(--sub)" />
        <rect x="78" y="59" width="8" height="1" fill="var(--fg)" />
        <rect x="87" y="58" width="3" height="3" fill="#F5C842" />
      </svg>
    </div>
  )
}

function BigItemPreview({ item, equipments, theme }) {
  const eqBg = skinKeyOf(equipments?.BACKGROUND)
  const eqChrome = skinKeyOf(equipments?.CHROME)
  const eqPomo = skinKeyOf(equipments?.POMODORO)
  const itemSkin = skinKeyOf(item.code)

  if (item.slot === 'BACKGROUND') {
    return (
      <MiniDashboardPreview
        bgSkin={itemSkin}
        chromeSkin={eqChrome}
        pomoSkin={eqPomo}
        theme={theme}
        label={`${item.name} 배경 견본`}
      />
    )
  }

  if (item.slot === 'CHROME') {
    return (
      <MiniDashboardPreview
        bgSkin={eqBg}
        chromeSkin={itemSkin}
        pomoSkin={eqPomo}
        theme={theme}
        label={`${item.name} 메뉴 견본`}
      />
    )
  }

  if (item.slot === 'POMODORO') {
    return (
      <MiniDashboardPreview
        bgSkin={eqBg}
        chromeSkin={eqChrome}
        pomoSkin={itemSkin}
        theme={theme}
        label={`${item.name} 뽀모도로 견본`}
      />
    )
  }

  if (item.slot === 'PLANET') {
    const sprite = spriteFor(PLANET_SPRITES, item.code)
    return (
      <div
        className="relative flex w-full aspect-[3/2] flex-col items-center justify-between bg-accent px-5 pt-5 pb-4"
        role="img"
        aria-label={`${item.name} 행성 견본`}
      >
        <div className="flex flex-1 items-center justify-center">
          <PixelSprite sprite={sprite} className="h-32 w-32 object-contain" />
        </div>
        {/* 실제 크기(32px) 궤도선 미리보기 */}
        <div className="relative w-full pt-8 pb-1">
          <div className="relative h-8 w-full">
            <span className="font-dungeon text-xs text-sub absolute left-0 top-0">9시</span>
            <span className="font-galmuri text-xs font-bold text-primary absolute left-[56%] -translate-x-1/2 -top-4">지금</span>
            <span className="font-dungeon text-xs text-sub absolute right-0 top-0">22시</span>
            <div className="absolute inset-x-0 top-6 border-t-2 border-dotted border-sub" />
            <div className="absolute left-0 top-6 w-[56%] border-t-2 border-primary" />
            <span className="absolute left-[22%] top-[19px] h-3 w-3 -translate-x-1/2 bg-primary" />
            <span className="absolute left-[56%] top-[9px] -translate-x-1/2">
              <PixelSprite sprite={sprite} className="h-8 w-8 object-contain" />
            </span>
            <span className="absolute left-[80%] top-[19px] h-3 w-3 -translate-x-1/2 bg-card shadow-[inset_0_0_0_2px_var(--px-line)]" />
          </div>
        </div>
      </div>
    )
  }

  if (item.slot === 'CELEBRATION') {
    const sprite = spriteFor(CELEBRATION_SPRITES, item.code)
    return (
      <div
        className="relative flex w-full aspect-[3/2] items-center justify-center bg-accent"
        role="img"
        aria-label={`${item.name} 완료 축하 견본`}
      >
        <span aria-hidden="true" className="absolute left-[22%] top-[24%] h-3 w-1 bg-[color:var(--starlight)]" />
        <span aria-hidden="true" className="absolute left-[22%] top-[24%] h-1 w-3 -translate-x-1 translate-y-1 bg-[color:var(--starlight)]" />
        <span aria-hidden="true" className="absolute right-[22%] top-[30%] h-3 w-1 bg-[color:var(--starlight)]" />
        <span aria-hidden="true" className="absolute right-[22%] top-[30%] h-1 w-3 translate-x-1 translate-y-1 bg-[color:var(--starlight)]" />
        <PixelSprite sprite={sprite} className="h-32 w-32 object-contain" />
      </div>
    )
  }

  // STICKER: 64px 큰 그림 + 16px 실제 크기로 붙은 할 일 한 줄
  const sprite = spriteFor(STICKER_SPRITES, item.code)
  return (
    <div
      className="flex w-full aspect-[3/2] flex-col items-center justify-between bg-accent px-5 py-6"
      role="img"
      aria-label={`${item.name} 스티커 견본`}
    >
      <div className="flex flex-1 items-center justify-center">
        <PixelSprite sprite={sprite} className="h-16 w-16 object-contain" />
      </div>
      <div className="flex w-full items-center gap-2.5 border-y-2 border-dotted border-[color:var(--px-dot)] py-2.5">
        <span aria-hidden="true" className="h-4 w-4 flex-none bg-card px-frame" />
        <span className="min-w-0 flex-1 truncate font-galmuri text-sm text-dark">발표 자료 초안 정리하기</span>
        <PixelSprite sprite={sprite} className="h-4 w-4 flex-none object-contain" />
      </div>
    </div>
  )
}

function ShopRow({ item, theme, coinBalance, selected, tryingOn, onSelect }) {
  const shortfall = !item.owned && coinBalance < item.price ? item.price - coinBalance : 0

  return (
    <button
      type="button"
      onClick={() => onSelect(item.code)}
      aria-pressed={selected}
      className={`flex w-full items-center gap-3.5 border-b-2 border-dotted border-[color:var(--px-dot)] px-2.5 py-3 text-left transition-colors ${
        selected ? 'bg-primary-soft text-on-primary-soft' : 'hover:bg-chip'
      }`}
    >
      <SmallItemPreview item={item} theme={theme} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`min-w-0 break-words font-galmuri text-sm font-bold leading-snug ${
              selected ? 'text-on-primary-soft' : 'text-dark'
            }`}
          >
            {item.name}
          </span>
          {item.type !== 'STICKER' && item.tier === 'CONCEPT' && (
            <span className="px-tag">컨셉</span>
          )}
          {tryingOn && <span className="px-tag px-tag-inv">입혀 보는 중</span>}
          {item.equipped && <span className="px-tag px-tag-soft">장착 중</span>}
          {item.owned && !item.equipped && <span className="px-tag">보유</span>}
        </div>
        {item.description && (
          <p className={`mt-1 min-w-0 break-words text-xs leading-snug ${selected ? 'text-dark' : 'text-sub'}`}>
            {item.description}
          </p>
        )}
      </div>

      {!item.owned && (
        <div className="flex flex-none flex-col items-end gap-0.5">
          <span className={`inline-flex items-center gap-1 font-dungeon text-sm ${shortfall > 0 ? 'text-sub' : 'text-dark'}`}>
            <PixelIcon name="coin" size={24} />
            {item.price}
          </span>
          {shortfall > 0 && (
            <span className="text-xs text-sub whitespace-nowrap">{shortfall} 모자라요</span>
          )}
        </div>
      )}
    </button>
  )
}

function PurchaseConfirmModal({ item, theme, coinBalance, submitting, error, onConfirm, onCancel }) {
  if (!item) return null
  const remaining = coinBalance - item.price
  const usage = SLOT_USAGE[item.type === 'STICKER' ? 'STICKER' : item.slot]

  return (
    <Dialog
      showClose={false}
      title="상품 구매"
      onClose={() => !submitting && onCancel()}
      closeOnBackdrop={!submitting}
      className="w-full max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3.5">
          <SmallItemPreview item={item} theme={theme} />
          <div className="min-w-0 flex-1">
            <h3 className="break-words font-galmuri text-base font-bold text-dark">{item.name}</h3>
            {usage && <p className="mt-0.5 text-xs text-sub">{usage}</p>}
          </div>
        </div>

        <dl className="border-y-2 border-dotted border-[color:var(--px-dot)] py-3 space-y-1.5 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-sub">내 코인</dt>
            <dd className="font-dungeon text-dark">{coinBalance}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-sub">가격</dt>
            <dd className="font-dungeon text-dark">−{item.price}</dd>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-line font-bold">
            <dt className="text-dark">구매 후</dt>
            <dd className="font-dungeon text-dark">{remaining}</dd>
          </div>
        </dl>

        <p className="text-xs text-sub">
          {item.type === 'THEME'
            ? '사면 바로 장착돼요.'
            : '할 일·아이디어에서 붙일 수 있어요.'}
        </p>

        {error && (
          <p role="alert" className="px-field-err">{error}</p>
        )}

        <div className="px-dlg-foot">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-btn-sec flex-1"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="px-btn flex-1"
          >
            {submitting ? '구매 중...' : '구매하기'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

export default function ShopPage() {
  const { user, refreshCoins } = useAuth()
  const toast = useToast()
  const [catalog, setCatalog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busyCode, setBusyCode] = useState(null)
  const [confirmItem, setConfirmItem] = useState(null)
  const [confirmSubmitting, setConfirmSubmitting] = useState(false)
  const [confirmError, setConfirmError] = useState(null)
  const [previewCode, setPreviewCode] = useState(null)
  const [previews, setPreviews] = useState({})
  const [activeTab, setActiveTab] = useState(SHOP_TABS[0].id)
  const [selectedByTab, setSelectedByTab] = useState({})
  const theme = useDarkTheme() ? 'dark' : 'light'
  const reducedMotion = useReducedMotion()

  const showToast = useCallback((message, type = 'error') => {
    if (toast?.showToast) toast.showToast(message, type)
    else notifyToast(message, type)
  }, [toast])

  const fetchCatalog = useCallback(() => {
    return api.get('/shop/catalog')
      .then((res) => {
        setCatalog(res.data)
        setLoadFailed(false)
      })
      .catch(() => {
        setLoadFailed(true)
      })
  }, [])

  useEffect(() => {
    setLoading(true)
    fetchCatalog().finally(() => setLoading(false))
  }, [fetchCatalog])

  // 미리보기 합성 적용. user 의존이 핵심 — refreshCoins/창 포커스 재검증이
  // applySkins(실제)로 dataset을 덮어써도 setUser 리렌더 후 여기가 미리보기를 재적용한다.
  useEffect(() => {
    if (!user) return
    applySkinsTransient({ ...(user.equipments || {}), ...previews })
  }, [user, previews])

  // 상점 이탈(언마운트) 시 실제 장착 상태로 원복
  useEffect(() => () => applyCachedSkins(), [])

  const afterAction = async () => {
    await fetchCatalog()
    refreshCoins()
    window.dispatchEvent(new CustomEvent('dumpit:catalog-updated'))
  }

  const clearSlotPreview = (slot) => {
    setPreviews((prev) => {
      if (!(slot in prev)) return prev
      const next = { ...prev }
      delete next[slot]
      return next
    })
  }

  const handleConfirmPurchase = async () => {
    if (!confirmItem || confirmItem.owned) return
    setConfirmSubmitting(true)
    setConfirmError(null)
    const purchased = confirmItem
    try {
      await api.post('/shop/purchase', { code: purchased.code })
      setConfirmItem(null)
      clearSlotPreview(purchased.slot)
      await afterAction()
      const msg = purchased.type === 'THEME'
        ? `${withObjectParticle(purchased.name)} 샀어요. 바로 장착했어요.`
        : `${withObjectParticle(purchased.name)} 샀어요.`
      showToast(msg, 'success')
    } catch (err) {
      setConfirmError(getApiErrorMessage(err, '구매하지 못했어요.'))
    } finally {
      setConfirmSubmitting(false)
    }
  }

  const handleEquip = async (item) => {
    setBusyCode(item.code)
    try {
      await api.put('/shop/equip', { code: item.code })
      await afterAction()
      clearSlotPreview(item.slot)
    } catch {
      showToast('장착을 바꾸지 못했어요.', 'error')
    } finally {
      setBusyCode(null)
    }
  }

  const handleUnequip = async (item) => {
    setBusyCode(item.code)
    try {
      await api.delete(`/shop/equip/${item.slot}`)
      await afterAction()
      clearSlotPreview(item.slot)
    } catch {
      showToast('장착을 바꾸지 못했어요.', 'error')
    } finally {
      setBusyCode(null)
    }
  }

  const handlePlayCelebration = (item) => {
    if (previewCode) return
    setPreviewCode(item.code)
  }

  const handleLivePreviewToggle = (item) => {
    setPreviews((prev) => {
      const next = { ...prev }
      if (next[item.slot] === item.code) delete next[item.slot]
      else next[item.slot] = item.code
      return next
    })
  }

  const items = useMemo(
    () => (catalog?.items || []).filter(
      (item) => !item.achievementOnly
        && !STICKER_SPRITES[item.code]?.achievementOnly
        && !PLANET_SPRITES[item.code]?.achievementOnly,
    ),
    [catalog],
  )
  const coinBalance = catalog?.coinBalance ?? 0

  const groups = useMemo(() => {
    const inTab = items.filter((item) => (activeTab === 'STICKER' ? item.type === 'STICKER' : item.slot === activeTab))
    const byPriceThenName = (a, b) => (a.price - b.price) || a.name.localeCompare(b.name, 'ko')
    const owned = inTab
      .filter((item) => item.owned)
      .sort((a, b) => Number(b.equipped) - Number(a.equipped) || byPriceThenName(a, b))
    const unowned = inTab
      .filter((item) => !item.owned)
      .sort(byPriceThenName)
    const groups = owned.length && unowned.length
      ? [{ label: '보유', list: owned }, { label: '구매 가능', list: unowned }]
      : inTab.length ? [{ label: null, list: [...owned, ...unowned] }] : []
    const rewards = (catalog?.earnedRewards ?? [])
      .filter((reward) => reward.slot === activeTab)
      .map((reward) => ({
        ...reward,
        type: reward.slot === 'STICKER' ? 'STICKER' : 'THEME',
        owned: true,
        description: `‘${reward.achievementTitle}’ 업적으로 획득`,
      }))
    if (rewards.length) groups.push({ label: '업적으로 획득', list: rewards })
    return groups
  }, [items, activeTab, catalog])

  const selectedCode = selectedByTab[activeTab]
  const selectedItem = groups.flatMap(group => group.list).find(item => item.code === selectedCode)
    ?? groups[0]?.list[0]

  const selectItem = (code) => {
    setSelectedByTab((prev) => ({ ...prev, [activeTab]: code }))
  }

  const equippedMap = useMemo(() => {
    const map = { ...(user?.equipments || {}) }
    const owned = [...items, ...(catalog?.earnedRewards ?? [])]
    owned.forEach((it) => {
      if (it.equipped && it.slot) map[it.slot] = it.code
    })
    return map
  }, [items, catalog, user?.equipments])

  if (loading) {
    return (
      <div className="py-16 text-center text-sm font-bold text-sub">
        불러오는 중...
      </div>
    )
  }

  if (loadFailed && !catalog) {
    return (
      <div role="status" className="py-16 text-center space-y-2">
        <p className="font-galmuri font-bold text-dark">상점을 불러오지 못했어요.</p>
        <p className="text-xs text-sub">연결을 확인한 뒤 다시 시도해 주세요.</p>
        <button
          type="button"
          onClick={() => { setLoading(true); fetchCatalog().finally(() => setLoading(false)) }}
          className="px-tbtn"
        >
          다시 시도
        </button>
      </div>
    )
  }

  const selectedBusy = selectedItem && busyCode === selectedItem.code
  const selectedShortfall = selectedItem && !selectedItem.owned && coinBalance < selectedItem.price
    ? selectedItem.price - coinBalance
    : 0
  const selectedTryingOn = Boolean(selectedItem && previews[selectedItem.slot] === selectedItem.code)
  const tryOnNames = Object.values(previews)
    .map((code) => items.find((i) => i.code === code)?.name)
    .filter(Boolean)
    .join(', ')

  return (
    <div className="space-y-5">
      <h1 className="sr-only">상점</h1>

      <div className="flex items-baseline gap-2">
        <span className="font-galmuri text-base font-bold text-dark" aria-hidden="true">상점</span>
      </div>

      <TabStrip
        tabs={SHOP_TABS}
        value={activeTab}
        onChange={setActiveTab}
        label="상점 분류"
      />

      {activeTab === 'CELEBRATION' && (
        <div className="space-y-0.5 text-xs">
          {reducedMotion ? (
            <>
              <p className="font-bold text-warn">
                지금 이 기기에는 &apos;애니메이션 줄이기&apos;가 켜져 있어 움직임 없이 표시돼요.
              </p>
              <p className="text-sub">
                Windows: 설정 &gt; 접근성 &gt; 시각 효과 &gt; 애니메이션 효과 · macOS: 시스템 설정 &gt; 손쉬운 사용 &gt; 디스플레이 &gt; 동작 줄이기 · 모바일: 접근성 &gt; 모션
              </p>
            </>
          ) : (
            <p className="text-sub">
              완료 축하 애니메이션은 기기의 모션 설정을 따라요. &apos;애니메이션 줄이기&apos;가 켜진 기기에서는 움직임 없이 표시돼요.
            </p>
          )}
        </div>
      )}

      {groups.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-galmuri font-bold text-dark">이 탭에는 상품이 없어요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_384px] gap-6 items-start">
          {/* 왼쪽: 점선 진열 목록 */}
          <div className="min-w-0 space-y-6">
            {groups.map(({ label, list }) => (
              <section key={label ?? 'all'} aria-label={label ?? undefined}>
                {label && (
                  <div className="mb-1 flex items-baseline gap-2">
                    <h2 className="font-galmuri text-sm font-bold text-dark">{label}</h2>
                    <span className="font-dungeon text-xs text-sub">{list.length}</span>
                  </div>
                )}
                <div className="border-t-2 border-dotted border-[color:var(--px-dot)]">
                  {list.map((item) => (
                    <ShopRow
                      key={item.code}
                      item={item}
                      theme={theme}
                      coinBalance={coinBalance}
                      selected={selectedItem?.code === item.code}
                      tryingOn={previews[item.slot] === item.code}
                      onSelect={selectItem}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* 오른쪽: 유일한 테두리 상자(.px-frame, 384px) — 견본 + 조작 집약 */}
          {selectedItem && (
            <aside
              aria-label="상품 견본"
              className="px-frame bg-card w-full lg:sticky lg:top-24 min-w-0 overflow-hidden"
            >
              <BigItemPreview
                item={selectedItem}
                equipments={equippedMap}
                theme={theme}
              />

              <div className="p-5 space-y-3.5">
                {selectedItem.slot === 'BACKGROUND' && (
                  <p className="text-xs text-sub">
                    뽀모도로 스킨이 없으면 뽀모도로도 이 색을 따라가요.
                  </p>
                )}

                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="break-words font-galmuri text-base font-bold text-dark">
                      {selectedItem.name}
                    </h2>
                    {selectedItem.type !== 'STICKER' && selectedItem.tier === 'CONCEPT' && (
                      <span className="px-tag">컨셉</span>
                    )}
                    {selectedTryingOn && <span className="px-tag px-tag-inv">입혀 보는 중</span>}
                    {selectedItem.equipped && <span className="px-tag px-tag-soft">장착 중</span>}
                    {selectedItem.owned && !selectedItem.equipped && <span className="px-tag">보유</span>}
                  </div>
                  <p className="text-xs text-sub">
                    {SLOT_USAGE[selectedItem.type === 'STICKER' ? 'STICKER' : selectedItem.slot]}
                  </p>
                  {selectedItem.description && (
                    <p className="pt-1 break-words text-sm leading-relaxed text-dark">
                      {selectedItem.description}
                    </p>
                  )}
                </div>

                {!selectedItem.owned && (
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t-2 border-dotted border-[color:var(--px-dot)]">
                    <span className="inline-flex items-center gap-1 font-dungeon text-base text-dark">
                      <PixelIcon name="coin" size={24} />
                      {selectedItem.price}
                    </span>
                    {selectedShortfall > 0 && (
                      <span className="text-xs font-bold text-danger">
                        {selectedShortfall}코인이 모자라요.
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    {LIVE_PREVIEW_SLOTS.includes(selectedItem.slot) && !selectedItem.equipped && (
                      <button
                        type="button"
                        onClick={() => handleLivePreviewToggle(selectedItem)}
                        className="px-tbtn text-sm"
                      >
                        {selectedTryingOn ? '입혀 보기 끄기' : '화면에 입혀 보기'}
                      </button>
                    )}
                    {selectedItem.slot === 'CELEBRATION' && (
                      <button
                        type="button"
                        onClick={() => handlePlayCelebration(selectedItem)}
                        disabled={Boolean(previewCode)}
                        className="px-tbtn text-sm"
                      >
                        재생
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 ml-auto">
                    {!selectedItem.owned && (
                      selectedShortfall > 0 ? (
                        <button type="button" disabled className="px-btn-sec">
                          코인 부족
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null)
                            setConfirmItem(selectedItem)
                          }}
                          className="px-btn"
                        >
                          구매
                        </button>
                      )
                    )}

                    {selectedItem.owned && selectedItem.type === 'THEME' && !selectedItem.equipped && (
                      <button
                        type="button"
                        onClick={() => handleEquip(selectedItem)}
                        disabled={Boolean(busyCode)}
                        className="px-btn"
                      >
                        {selectedBusy ? '바꾸는 중...' : '장착하기'}
                      </button>
                    )}

                    {selectedItem.owned && selectedItem.type === 'THEME' && selectedItem.equipped && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleUnequip(selectedItem)}
                          disabled={Boolean(busyCode)}
                          className="px-tbtn text-sm"
                        >
                          {selectedBusy ? '바꾸는 중...' : '기본으로'}
                        </button>
                        <span className="px-tag px-tag-soft">장착 중</span>
                      </>
                    )}

                    {selectedItem.owned && selectedItem.type === 'STICKER' && (
                      <span className="text-xs text-sub">할 일·아이디어에서 붙일 수 있어요.</span>
                    )}
                  </div>
                </div>
              </div>
            </aside>
          )}
        </div>
      )}

      <p className="border-t-2 border-dotted border-[color:var(--px-dot)] pt-4 text-center text-xs text-sub">
        픽셀 아트: peony (CC-BY 4.0) · stealthix
        <br />
        <a
          href={`${import.meta.env.BASE_URL}licenses/pixel-icons.txt`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          아이콘: HackerNoon·Streamline(CC BY 4.0)
        </a>
      </p>

      {/* 입혀 보기 하단 띠 — 중복 '구매' 버튼 없이 '원래대로'만 */}
      {Object.keys(previews).length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2">
          <div className="px-pop flex items-center gap-3 px-4 py-2">
            <p className="min-w-0 flex-1 truncate text-xs font-bold text-dark">
              입혀 보는 중 · {tryOnNames} · 아직 장착되지 않았어요
            </p>
            <button
              type="button"
              onClick={() => setPreviews({})}
              className="px-tbtn !min-h-[36px] flex-none text-xs"
            >
              원래대로
            </button>
          </div>
        </div>
      )}

      <PurchaseConfirmModal
        item={confirmItem}
        theme={theme}
        coinBalance={coinBalance}
        submitting={confirmSubmitting}
        error={confirmError}
        onConfirm={handleConfirmPurchase}
        onCancel={() => {
          if (confirmSubmitting) return
          setConfirmItem(null)
          setConfirmError(null)
        }}
      />

      {previewCode && (
        <RocketLaunch codeOverride={previewCode} onDone={() => setPreviewCode(null)} />
      )}
    </div>
  )
}
