import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { getCategory } from '../constants/categories'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'
import TabStrip from '../components/common/TabStrip'

// 카테고리 고정색 — index.css .cat-* 계열과 동일한 뮤트 휴
const CATEGORY_COLOR = {
  WORK: '#5B84AE',
  STUDY: '#7A6FC0',
  APPOINTMENT: '#C4708F',
  CHORE: '#D49E35',
  HEALTH: '#6E9E62',
  HOBBY: '#C07862',
  OTHER: '#8A8578',
}

const ROUTINE_PERIOD_TABS = [
  { id: '30d', label: '30일' },
  { id: 'all', label: '전체' },
]

function formatFocusTotal(minutes) {
  const m = Number(minutes) || 0
  if (m < 60) return `${m}분`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest > 0 ? `${h}시간 ${rest}분` : `${h}시간`
}

function formatLocalDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function buildEmptyHeatmap() {
  const m = {}
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const start = new Date(today)
  start.setDate(start.getDate() - (28 * 7 - 1))
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    m[formatLocalDateKey(d)] = 0
  }
  return m
}

function heatLevelClass(count) {
  if (count >= 3) return 'px-heat-3'
  if (count === 2) return 'px-heat-2'
  if (count === 1) return 'px-heat-1'
  return 'px-heat-0'
}

function filledCells(rate, total = 20) {
  if (rate == null || rate <= 0) return 0
  if (rate >= 1) return total
  return Math.max(1, Math.min(total - 1, Math.round(rate * total)))
}

function RoutineBar({ rate, enabled, label }) {
  const on = filledCells(rate, 20)
  return (
    <span
      role="img"
      aria-label={label}
      data-muted={enabled ? undefined : ''}
      className="px-cells"
    >
      {Array.from({ length: 20 }, (_, i) => (
        <i key={i} data-on={i < on ? '' : undefined} />
      ))}
    </span>
  )
}

function CompletionHeatmap({ heatmap }) {
  const entries = useMemo(() => Object.entries(heatmap || {}), [heatmap])
  const total = useMemo(() => entries.reduce((sum, [, c]) => sum + (Number(c) || 0), 0), [entries])

  const todayKey = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return formatLocalDateKey(today)
  }, [])

  const monthLabels = useMemo(() => {
    const labels = []
    const colCount = Math.ceil(entries.length / 7)
    for (let col = 0; col < colCount; col++) {
      for (let row = 0; row < 7; row++) {
        const entry = entries[col * 7 + row]
        if (!entry) continue
        const parts = entry[0].split('-')
        if (Number(parts[2]) === 1) {
          labels.push({ col, label: `${Number(parts[1])}월` })
          break
        }
      }
    }
    return labels
  }, [entries])

  return (
    <section aria-label="완료 기록" className="min-w-0">
      <div

        className="flex items-baseline justify-between gap-2 min-h-[40px] mb-2" /* spacing-ok: 제목 띠 높이를 주 버튼 40에 맞춘다 */

      >
        <h2 className="font-galmuri text-lg font-bold text-dark">완료 기록</h2>
        <span className="inline-flex items-baseline whitespace-nowrap text-[0.8125rem] text-sub">
          <span>최근 28주 · </span>
          <span className="px-highlight font-dungeon text-base text-dark">{total}</span>
          <span>개</span>
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="w-max">
          {monthLabels.length > 0 && (
            <div aria-hidden="true" className="relative h-4 font-dungeon text-xs leading-none text-sub mb-1">
              {monthLabels.map(({ col, label }) => (
                <span
                  key={`${col}-${label}`}
                  style={{ left: `${col * 13}px` }}
                  className="absolute top-0 whitespace-nowrap"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          <div
            role="img"
            aria-label={`최근 28주 완료 기록, 총 ${total}개 완료`}
            className="px-heat-grid"
          >
            {entries.map(([dateStr, count]) => {
              const n = Number(count) || 0
              const isToday = dateStr === todayKey
              return (
                <i
                  key={dateStr}
                  title={`${dateStr} · ${n}개 완료`}
                  className={`${heatLevelClass(n)}${isToday ? ' px-heat-today' : ''}`}
                />
              )
            })}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-sub">
        {[
          ['없음', 'px-heat-0'],
          ['1개', 'px-heat-1'],
          ['2개', 'px-heat-2'],
          ['3개 이상', 'px-heat-3'],
        ].map(([label, cls]) => (
          <span key={label} className="inline-flex items-center gap-2">
            <i aria-hidden="true" className={`block h-3 w-3 ${cls}`} />
            {label}
          </span>
        ))}
        <span className="inline-flex items-center gap-2">
          <i aria-hidden="true" className="block h-3 w-3 px-heat-0 px-heat-today" />
          오늘
        </span>
      </div>
    </section>
  )
}

function CategoryBreakdown({ breakdown }) {
  const items = useMemo(() => {
    return Object.entries(breakdown || {})
      .filter(([cat, val]) => cat !== 'ROUTINE' && Number(val) > 0)
      .map(([cat, val]) => ({
        code: cat,
        label: getCategory(cat).label,
        value: Number(val),
        color: CATEGORY_COLOR[cat] || CATEGORY_COLOR.OTHER,
      }))
      .sort((a, b) => b.value - a.value)
  }, [breakdown])

  const total = useMemo(() => items.reduce((sum, item) => sum + item.value, 0), [items])

  return (
    <section aria-label="카테고리별 완료" className="min-w-0">
      <div

        className="flex items-baseline justify-between gap-2 min-h-[40px] mb-2" /* spacing-ok: 제목 띠 높이를 주 버튼 40에 맞춘다 */

      >
        <h2 className="font-galmuri text-lg font-bold text-dark">카테고리별 완료</h2>
        {total > 0 && (
          <span className="inline-flex items-baseline whitespace-nowrap text-[0.8125rem] text-sub">
            <span className="px-highlight font-dungeon text-base text-dark">{total}</span>
            <span>개</span>
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className="py-2 text-sm text-sub">할 일을 끝내면 여기에 카테고리별로 모여요.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`카테고리별 완료 — ${items.map((i) => `${i.label} ${i.value}개`).join(', ')}`}
            className="mt-2 flex h-4 gap-[2px]"
          >
            {items.map((item) => (
              <i
                key={item.code}
                style={{ flexGrow: item.value, backgroundColor: item.color }}
                className="block h-4 min-w-[4px]"
              />
            ))}
          </div>

          <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2">
            {items.map((item) => (
              <li key={item.code} className="flex items-center gap-2 text-[0.84375rem] min-w-0">
                <i
                  aria-hidden="true"
                  className="block h-3 w-3 flex-none"
                  style={{ backgroundColor: item.color }}
                />
                <span className="min-w-0 flex-1 truncate text-dark">{item.label}</span>
                <span className="font-dungeon text-[0.8125rem] text-dark">{item.value}</span>
                <span className="font-dungeon text-xs text-sub w-9 text-right">
                  {Math.round((item.value * 100) / total)}%
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-2 text-xs leading-5 text-sub">
            루틴으로 끝낸 일은 그 루틴의 카테고리로 들어가요.
          </p>
        </>
      )}
    </section>
  )
}

function StatsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <p className="sr-only">불러오는 중</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2">
            <div className="h-3.5 w-16 bg-line" />
            <div className="h-7 w-14 bg-line" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="px-dots" />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_394px] gap-8 items-start">
        <div className="space-y-2">
          <div className="h-5 w-28 bg-line" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 border-t-2 border-dotted border-[color:var(--px-dot)] py-4">
              <div className="h-6 w-6 flex-none bg-line" />
              <div className="h-4 flex-1 bg-line" />
              <div className="h-3 w-28 bg-line" />
            </div>
          ))}
        </div>
        <div className="space-y-6">
          <div className="h-5 w-24 bg-line" />
          <div className="h-28 w-full bg-chip" />
          <div className="h-5 w-28 bg-line" />
          <div className="h-4 w-full bg-chip" />
        </div>
      </div>
    </div>
  )
}

export default function StatsPage() {
  const [stats, setStats] = useState(null)
  const [loadingStats, setLoadingStats] = useState(true)
  const [statsFailed, setStatsFailed] = useState(false)

  const [routinePeriod, setRoutinePeriod] = useState('30d')
  const [routineStats, setRoutineStats] = useState(null)
  const [routineLoading, setRoutineLoading] = useState(true)
  const [routineStatsFailed, setRoutineStatsFailed] = useState(false)
  const [routineReload, setRoutineReload] = useState(0)

  const [guard] = useState(createMutationGuard)
  const periodRef = useRef(routinePeriod)
  useEffect(() => { periodRef.current = routinePeriod }, [routinePeriod])

  const loadStats = useCallback(() => {
    setLoadingStats(true)
    setStatsFailed(false)
    return api.get('/me/stats')
      .then((res) => {
        setStats(res.data)
        setStatsFailed(false)
      })
      .catch(() => {
        setStatsFailed(true)
      })
      .finally(() => {
        setLoadingStats(false)
      })
  }, [])

  useEffect(() => {
    loadStats()
  }, [loadStats])

  // 루틴 기록 실패가 기본 통계 표시를 막지 않도록 분리해 요청한다.
  useEffect(() => {
    let cancelled = false
    setRoutineLoading(true)
    api.get('/me/routine-stats', { params: { period: routinePeriod } })
      .then((res) => {
        if (!cancelled) {
          setRoutineStats(res.data)
          setRoutineStatsFailed(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoutineStats(null)
          setRoutineStatsFailed(true)
        }
      })
      .finally(() => {
        if (!cancelled) setRoutineLoading(false)
      })
    return () => { cancelled = true }
  }, [routinePeriod, routineReload])

  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    const period = periodRef.current
    const live = () => !guard.isStale(token)
    return Promise.all([
      api.get('/me/stats', { silent: true })
        .then((r) => { if (live()) setStats(r.data) })
        .catch(() => {}),
      api.get('/me/routine-stats', { params: { period }, silent: true })
        .then((r) => {
          if (live() && periodRef.current === period) {
            setRoutineStats(r.data)
            setRoutineStatsFailed(false)
          }
        })
        .catch(() => {}),
    ])
  }, [guard])
  useLiveRefresh(refreshQuietly, { enabled: !loadingStats && !statsFailed })

  const sortedRoutines = useMemo(() => {
    const list = Array.isArray(routineStats?.routines) ? routineStats.routines : []
    return [...list].sort((a, b) => {
      const aHas = (a.counted ?? 0) > 0
      const bHas = (b.counted ?? 0) > 0
      if (aHas !== bHas) return aHas ? -1 : 1
      return (b.successRate ?? -1) - (a.successRate ?? -1)
    })
  }, [routineStats])

  const breadcrumb = (
    <nav

      aria-label="위치"

      className="flex items-center gap-1 min-h-[40px] mb-6" /* spacing-ok: 제목 띠 높이를 주 버튼 40에 맞춘다 */

    >
      <Link to="/mypage" className="px-tbtn !pl-0 text-sm">
        마이페이지
      </Link>
      <PixelMark name="chevron" size={12} className="-rotate-90 text-sub" />
      <span aria-current="page" className="ml-2 font-galmuri text-sm font-bold text-dark">
        통계
      </span>
    </nav>
  )

  if (loadingStats) {
    return (
      <div>
        <h1 className="sr-only">통계</h1>
        {breadcrumb}
        <StatsSkeleton />
      </div>
    )
  }

  if (statsFailed && !stats) {
    return (
      <div>
        <h1 className="sr-only">통계</h1>
        {breadcrumb}
        <div role="alert" className="py-12 text-center space-y-2">
          <p className="font-galmuri text-base font-bold text-dark">통계를 불러오지 못했어요.</p>
          <p className="text-sm text-sub">연결을 확인한 뒤 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={() => { loadStats(); setRoutineReload((n) => n + 1) }}
            className="px-tbtn mt-1"
          >
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  const statItems = [
    { label: '완료한 할 일', value: String(stats?.totalDone ?? 0) },
    { label: '브레인덤프', value: String(stats?.brainDumpCount ?? 0) },
    { label: '아이디어', value: String(stats?.ideaCount ?? 0) },
    {
      label: '뽀모도로 집중',
      value: `${stats?.pomodoroTotalSessions ?? 0}회`,
      sub: `누적 ${formatFocusTotal(stats?.pomodoroTotalMinutes)}`,
    },
    {
      label: '연속 달성',
      value: `${stats?.streak ?? 0}일`,
      sub: '오늘 기준',
    },
    {
      label: '보유 코인',
      value: String(stats?.coinBalance ?? 0),
      coin: true,
    },
  ]

  const heatmap = stats?.heatmap && Object.keys(stats.heatmap).length > 0
    ? stats.heatmap
    : buildEmptyHeatmap()

  const periodScopeLabel = routinePeriod === '30d' ? '최근 30일' : '전체 기간'
  const avgSuccessText = routineStats?.periodSuccessRate == null
    ? '–'
    : `${Math.round(routineStats.periodSuccessRate * 100)}%`

  return (
    <div>
      <h1 className="sr-only">통계</h1>
      {breadcrumb}

      {/* 상단 숫자 6개 점선 줄 — 색 타일·테마 문구·드래그 슬라이더 제거, 형광펜 강조 */}
      <section
        aria-label="숫자로 본 기록"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-6 lg:gap-y-0"
      >
        {statItems.map((item, idx) => (
          <div
            key={item.label}
            className={`min-w-0 pr-2 lg:px-4 ${
              idx === 0
                ? 'lg:pl-0'
                : 'lg:border-l-2 lg:border-dotted lg:border-[color:var(--px-dot)]'
            }`}
          >
            <p className="text-[0.8125rem] leading-[1.125rem] text-sub">{item.label}</p>
            <p className="mt-2 flex items-center gap-1 whitespace-nowrap">
              {item.coin && <PixelIcon name="coin" size={24} className="flex-none" />}
              <span
                className={`px-highlight font-dungeon text-[1.75rem] leading-[2.125rem] text-dark ${item.coin ? '' : '-ml-1.5'}`} /* spacing-ok: px-highlight 칠 안쪽 여백 보정 음수 margin, 글자 시작을 열 선에 맞춘다 */
              >
                {item.value}
              </span>
            </p>
            {item.sub && (
              <p className="mt-1 text-xs leading-[1.125rem] text-sub">{item.sub}</p>
            )}
          </div>
        ))}
      </section>

      <div aria-hidden="true" className="px-dots my-8" />

      {/* 2단 본문: 왼쪽 루틴 기록 | 오른쪽 완료 기록 + 카테고리별 완료 */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_394px] gap-8 items-start">
        {/* 왼쪽: 루틴 기록 */}
        <section aria-label="루틴 기록" className="min-w-0">
          <div

            className="flex items-center justify-between flex-wrap gap-2 min-h-[40px] mb-2" /* spacing-ok: 제목 띠 높이를 주 버튼 40에 맞춘다 */

          >
            <h2 className="font-galmuri text-lg font-bold text-dark">루틴 기록</h2>
            <div className="flex-none">
              <TabStrip
                tabs={ROUTINE_PERIOD_TABS}
                value={routinePeriod}
                onChange={setRoutinePeriod}
                label="기간"
              />
            </div>
          </div>

          {routineStatsFailed && !routineStats ? (
            <div role="status" className="flex flex-wrap items-center gap-2 py-2 text-sm text-sub">
              <span>루틴 기록을 불러오지 못했어요.</span>
              <button
                type="button"
                onClick={() => setRoutineReload((n) => n + 1)}
                className="px-tbtn"
              >
                다시 시도
              </button>
            </div>
          ) : routineLoading && !routineStats ? (
            <p className="py-2 text-sm text-sub">불러오는 중...</p>
          ) : sortedRoutines.length === 0 ? (
            <p className="py-2 text-sm text-sub">아직 루틴 기록이 없어요.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start mt-1 mb-2">
                <div className="pr-6">
                  <p className="text-[0.8125rem] text-sub whitespace-nowrap">총 완수 · 전체 누적</p>
                  <p className="mt-1">
                    <span
                      className="px-highlight -ml-1.5 font-dungeon text-2xl leading-[1.875rem] text-dark" /* spacing-ok: px-highlight 칠 안쪽 여백 보정 음수 margin, 글자 시작을 열 선에 맞춘다 */
                    >
                      {routineStats.totalCompleted}회
                    </span>
                  </p>
                </div>
                <div className="pl-6 border-l-2 border-dotted border-[color:var(--px-dot)]">
                  <p className="text-[0.8125rem] text-sub whitespace-nowrap">평균 성공률 · {periodScopeLabel}</p>
                  <p className="mt-1">
                    <span
                      className="px-highlight -ml-1.5 font-dungeon text-2xl leading-[1.875rem] text-dark" /* spacing-ok: px-highlight 칠 안쪽 여백 보정 음수 margin, 글자 시작을 열 선에 맞춘다 */
                    >
                      {avgSuccessText}
                    </span>
                  </p>
                </div>
              </div>

              <ul>
                {sortedRoutines.map((r) => {
                  const cat = getCategory(r.category ?? 'ROUTINE')
                  const percent = r.successRate == null ? null : Math.round(r.successRate * 100)
                  const barLabel = percent == null ? `${r.name} 성공률 없음` : `${r.name} 성공률 ${percent}%`
                  const countText = !r.counted ? '회차 없음' : `${r.counted}번 중 ${r.succeeded}번`

                  return (
                    <li
                      key={r.routineId}
                      aria-label={`${r.name} ${percent == null ? '성공률 없음' : `성공률 ${percent}%`}`}
                      className="grid grid-cols-[24px_minmax(0,1fr)_auto] sm:grid-cols-[24px_minmax(0,1fr)_138px_48px_96px] items-center gap-x-2 sm:gap-x-4 gap-y-2 border-t-2 border-dotted border-[color:var(--px-dot)] py-2"
                    >
                      <PixelIcon name={cat.icon} cat={cat.icon} size={24} className="flex-none" />
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className={`font-galmuri text-[0.9375rem] truncate ${r.enabled ? 'text-dark' : 'text-sub'}`}>
                          {r.name}
                        </span>
                        <span className="text-xs text-sub flex-none whitespace-nowrap">{cat.label}</span>
                        {!r.enabled && <span className="px-tag self-center">꺼짐</span>}
                      </div>
                      <div className="col-start-2 sm:col-start-auto flex items-center">
                        <RoutineBar rate={r.successRate} enabled={r.enabled} label={barLabel} />
                      </div>
                      <span className={`row-start-1 col-start-3 sm:row-start-auto sm:col-start-auto font-dungeon text-base text-right ${r.enabled ? 'text-dark' : 'text-sub'}`}>
                        {percent == null ? '–' : `${percent}%`}
                      </span>
                      <span className="col-start-3 sm:col-start-auto text-xs text-sub text-right whitespace-nowrap">
                        {countText}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        {/* 오른쪽: 완료 기록 + 카테고리별 완료 */}
        <div className="min-w-0">
          <CompletionHeatmap heatmap={heatmap} />
          <div aria-hidden="true" className="px-dots my-8" />
          <CategoryBreakdown breakdown={stats?.categoryBreakdown} />
        </div>
      </div>
    </div>
  )
}
