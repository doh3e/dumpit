import { useEffect, useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import api, { getApiErrorMessage } from '../services/api'
import { clearDraft } from '../services/brainDumpDraft'
import { clearPendingDump } from '../services/brainDumpPending'
import { clearResultDraft } from '../services/brainDumpResultDraft'
import { saveUserSettings } from '../services/userSettings'
import { iconProps } from '../assets/icons'
import Dialog from '../components/Dialog'
import { useAuth } from '../hooks/useAuth'
import useReducedMotion from '../hooks/useReducedMotion'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { getCategory } from '../constants/categories'

function useDragScroll() {
  const ref = useRef(null)
  const isDragging = useRef(false)
  const startX = useRef(0)
  const scrollLeft = useRef(0)

  const onPointerDown = useCallback((e) => {
    isDragging.current = true
    startX.current = e.clientX - ref.current.offsetLeft
    scrollLeft.current = ref.current.scrollLeft
    ref.current.style.cursor = 'grabbing'
    ref.current.setPointerCapture(e.pointerId)
  }, [])

  const onPointerMove = useCallback((e) => {
    if (!isDragging.current) return
    e.preventDefault()
    const x = e.clientX - ref.current.offsetLeft
    ref.current.scrollLeft = scrollLeft.current - (x - startX.current)
  }, [])

  const onPointerUp = useCallback(() => {
    isDragging.current = false
    if (ref.current) ref.current.style.cursor = 'grab'
  }, [])

  return { ref, onPointerDown, onPointerMove, onPointerUp }
}

const CATEGORY_LABEL = {
  WORK: '업무', STUDY: '학습', APPOINTMENT: '약속',
  CHORE: '집안일', ROUTINE: '루틴', HEALTH: '건강',
  HOBBY: '취미', OTHER: '기타',
}

// 카테고리 파이 색 — index.css .cat-* 계열과 동일한 뮤트 휴 (차트 전용 하드코딩)
const CATEGORY_COLOR = {
  WORK: '#5B84AE', STUDY: '#7A6FC0', APPOINTMENT: '#C4708F',
  CHORE: '#D49E35', ROUTINE: '#9A6FB8', HEALTH: '#6E9E62',
  HOBBY: '#C07862', OTHER: '#8A8578',
}

// 누적 집중 분 → "N분" / "H시간 M분" (검증 통과한 뽀모도로 세션만 서버가 누적)
const formatFocusTotal = (minutes) => {
  const m = Number(minutes) || 0
  if (m < 60) return `${m}분`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest > 0 ? `${h}시간 ${rest}분` : `${h}시간`
}

const STAT_CARDS = (stats) => [
  { theme: '수거한 생각', label: '완료한 태스크', value: stats.totalDone, bg: 'bg-primary', text: 'text-on-accent' },
  { theme: '집중 관제', label: '뽀모도로 집중', value: `${stats.pomodoroTotalSessions ?? 0}회`, sub: `누적 ${formatFocusTotal(stats.pomodoroTotalMinutes)}`, bg: 'bg-primary', text: 'text-on-accent' },
  { theme: '궤도 유지', label: '연속 완료', value: `${stats.streak}일`, bg: 'bg-chip', text: 'text-dark', sub: '오늘 기준' },
  { theme: '자원', label: '보유 코인', value: stats.coinBalance, bg: 'bg-card', text: 'text-dark', icon: iconProps('coin', 24) },
  { label: '브레인덤프', value: stats.brainDumpCount, bg: 'bg-card', text: 'text-dark' },
  { label: '저장한 아이디어', value: stats.ideaCount, bg: 'bg-card', text: 'text-dark' },
]

const heatmapColorClass = (count) => {
  if (count >= 3) return 'star-log-3'
  if (count === 2) return 'star-log-2'
  if (count === 1) return 'star-log-1'
  return 'star-log-0'
}

const heatmapBgClass = heatmapColorClass

function formatLocalDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function HeatmapGrid({ heatmap }) {
  const scrollRef = useRef(null)
  const entries = Object.entries(heatmap)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayKey = formatLocalDateKey(today)

  const weeks = []
  for (let i = 0; i < entries.length; i += 7) {
    weeks.push(entries.slice(i, i + 7))
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = el.scrollWidth
  }, [heatmap])

  return (
    <div
      ref={scrollRef}
      role="img"
      aria-label={`최근 28주 완료 기록, 총 ${entries.reduce((s, [, c]) => s + c, 0)}개 완료`}
      className="overflow-x-auto"
    >
      <div className="flex gap-1 justify-center">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-1">
            {Array.from({ length: 7 }).map((_, di) => {
              const entry = week[di]
              if (!entry) return <div key={di} className="w-3 h-3" />
              const [dateStr, count] = entry
              const isToday = dateStr === todayKey
              return (
                <div
                  key={di}
                  title={`${dateStr} · ${count}개 완료`}
                  className={`w-3 h-3 rounded-sm ${isToday ? `border-2 border-edge ${heatmapBgClass(count)}` : `border ${heatmapColorClass(count)}`}`}
                />
              )
            })}
          </div>
        ))}
      </div>
      <div className="flex justify-between mt-1">
        <span className="text-[0.625rem] text-sub">{entries[0]?.[0]?.slice(5)}</span>
        <span className="text-[0.625rem] text-sub">오늘</span>
      </div>
    </div>
  )
}

function PieChart({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  if (total === 0) return null

  let cumAngle = -Math.PI / 2
  const slices = data.map((d) => {
    const angle = (d.value / total) * 2 * Math.PI
    const start = cumAngle
    cumAngle += angle
    return { ...d, start, angle }
  })

  const arc = (cx, cy, r, start, angle) => {
    if (angle >= 2 * Math.PI - 0.001) {
      return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r} Z`
    }
    const x1 = cx + r * Math.cos(start)
    const y1 = cy + r * Math.sin(start)
    const x2 = cx + r * Math.cos(start + angle)
    const y2 = cy + r * Math.sin(start + angle)
    const large = angle > Math.PI ? 1 : 0
    return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`
  }

  return (
    <div className="flex items-center justify-center gap-4 flex-wrap">
      <svg viewBox="0 0 100 100" className="w-32 h-32 flex-shrink-0">
        {slices.map((s) => (
          <path key={s.label} d={arc(50, 50, 45, s.start, s.angle)} fill={s.color} stroke="var(--card)" strokeWidth="1" />
        ))}
      </svg>
      <div className="flex flex-col gap-1.5">
        {slices.map((s) => (
          <div key={s.label} className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: s.color }} />
            <span className="text-xs font-bold text-dark">{s.label}</span>
            <span className="text-xs font-black text-sub">{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function formatDeadline(value) {
  if (!value) return ''
  const d = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0)
    : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function MyPage() {
  const { refreshCoins, user } = useAuth()
  const [profile, setProfile] = useState(null)
  const [stats, setStats] = useState(null)
  const [overdue, setOverdue] = useState([])
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [editingBio, setEditingBio] = useState(false)
  const [bioInput, setBioInput] = useState('')
  const [savingBio, setSavingBio] = useState(false)
  const [aiMemory, setAiMemory] = useState('')
  const [editingAiMemory, setEditingAiMemory] = useState(false)
  const [aiMemoryInput, setAiMemoryInput] = useState('')
  const [savingAiMemory, setSavingAiMemory] = useState(false)
  const [completingTask, setCompletingTask] = useState(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const [showWithdrawModal, setShowWithdrawModal] = useState(false)
  const [routinePeriod, setRoutinePeriod] = useState('30d')
  const [routineStats, setRoutineStats] = useState(null)
  const [routineStatsFailed, setRoutineStatsFailed] = useState(false)
  const [routineReload, setRoutineReload] = useState(0)
  const [guard] = useState(createMutationGuard)
  const periodRef = useRef(routinePeriod)
  useEffect(() => { periodRef.current = routinePeriod }, [routinePeriod])
  const bioRef = useRef(null)
  const aiMemoryRef = useRef(null)
  const sliderDrag = useDragScroll()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    Promise.all([
      api.get('/me/profile'),
      api.get('/me/stats'),
      api.get('/tasks/overdue'),
      api.get('/me/settings'),
    ]).then(([p, s, o, st]) => {
      setProfile(p.data)
      setBioInput(p.data.bio || '')
      setStats(s.data)
      setOverdue(o.data)
      setAiMemory(st.data.aiMemory || '')
      setAiMemoryInput(st.data.aiMemory || '')
    }).catch(() => {}).finally(() => setLoadingProfile(false))
  }, [])

  // 루틴 통계 실패가 프로필·기존 통계 표시를 막지 않도록 초기 로딩과 분리한다.
  useEffect(() => {
    let cancelled = false
    api.get('/me/routine-stats', { params: { period: routinePeriod } })
      .then((res) => { if (!cancelled) { setRoutineStats(res.data); setRoutineStatsFailed(false) } })
      .catch(() => { if (!cancelled) { setRoutineStats(null); setRoutineStatsFailed(true) } })
    return () => { cancelled = true }
  }, [routinePeriod, routineReload])

  // 통계·기한 초과·루틴 기록만 갱신한다. 프로필·AI 메모리와 그 편집 입력(bioInput 등)은 건드리지 않는다.
  // 각 요청은 따로 실패해도 나머지를 반영하고, 실패하면 있던 값을 둔다. 루틴 기록은 응답이 올 때의 기간과 같을 때만 반영한다.
  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    const period = periodRef.current
    const live = () => !guard.isStale(token)
    return Promise.all([
      api.get('/me/stats', { silent: true }).then((r) => { if (live()) setStats(r.data) }).catch(() => {}),
      api.get('/tasks/overdue', { silent: true }).then((r) => { if (live()) setOverdue(r.data) }).catch(() => {}),
      api.get('/me/routine-stats', { params: { period }, silent: true })
        .then((r) => {
          if (live() && periodRef.current === period) { setRoutineStats(r.data); setRoutineStatsFailed(false) }
        })
        .catch(() => {}),
    ])
  }, [guard])
  useLiveRefresh(refreshQuietly, { enabled: !loadingProfile })

  useEffect(() => {
    if (editingBio && bioRef.current) bioRef.current.focus()
  }, [editingBio])

  useEffect(() => {
    if (editingAiMemory && aiMemoryRef.current) aiMemoryRef.current.focus()
  }, [editingAiMemory])

  const handleSaveBio = async () => {
    setSavingBio(true)
    try {
      const res = await api.patch('/me/profile', { bio: bioInput })
      setProfile(res.data)
      setEditingBio(false)
    } catch (err) {
      alert(getApiErrorMessage(err, '저장에 실패했어요.'))
    } finally {
      setSavingBio(false)
    }
  }

  const handleSaveAiMemory = async () => {
    setSavingAiMemory(true)
    try {
      const next = await saveUserSettings({ aiMemory: aiMemoryInput.trim() })
      setAiMemory(next.aiMemory || '')
      setAiMemoryInput(next.aiMemory || '')
      setEditingAiMemory(false)
    } catch (err) {
      alert(getApiErrorMessage(err, '저장에 실패했어요.'))
    } finally {
      setSavingAiMemory(false)
    }
  }

  const handleCompleteOverdue = async (taskId) => {
    setCompletingTask(taskId)
    guard.bump()
    try {
      try {
        await api.patch(`/tasks/${taskId}`, { status: 'DONE' })
      } finally {
        guard.bump()
      }
      setOverdue((prev) => prev.filter((t) => t.taskId !== taskId))
      const res = await api.get('/me/stats')
      setStats(res.data)
      refreshCoins()
    } catch (err) {
      alert(getApiErrorMessage(err, '완료 처리에 실패했어요.'))
    } finally {
      setCompletingTask(null)
    }
  }

  const handleWithdraw = async () => {
    setWithdrawing(true)
    try {
      await api.delete('/me/account')
      if (user?.email) {
        try {
          clearPendingDump(user.email)
          clearDraft(user.email)
          clearResultDraft(user.email)
        } catch {
          window.alert('탈퇴했지만 이 기기의 원문 초안을 지우지 못했어요.')
        }
      }
      window.location.href = '/'
    } catch (err) {
      alert(getApiErrorMessage(err, '회원 탈퇴 처리에 실패했어요. 잠시 후 다시 시도해주세요.'))
      setWithdrawing(false)
    }
  }

  if (loadingProfile) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="font-bold text-sub">불러오는 중...</p>
      </div>
    )
  }

  const pieData = stats
    ? Object.entries(stats.categoryBreakdown || {})
        .filter(([, v]) => v > 0)
        .map(([cat, value]) => ({
          label: CATEGORY_LABEL[cat] || cat,
          value,
          color: CATEGORY_COLOR[cat] || '#8A8578',
        }))
    : []

  const statCards = stats ? STAT_CARDS(stats) : []

  const heatmap = stats?.heatmap ?? (() => {
    const m = {}
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const start = new Date(today)
    start.setDate(start.getDate() - (28 * 7 - 1))
    for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      m[formatLocalDateKey(d)] = 0
    }
    return m
  })()

  return (
    <div className="mx-auto max-w-2xl space-y-6">

      <h1 className="page-refined-heading">마이페이지</h1>

      <div className="surface-refined flex items-start gap-4 p-5">
        {profile?.picture ? (
          <img
            src={profile.picture}
            alt="프로필"
            className="w-16 h-16 rounded-full border border-line flex-shrink-0 object-cover"
          />
        ) : (
          <div className="w-16 h-16 rounded-full border border-line bg-accent flex items-center justify-center flex-shrink-0">
            <span className="text-2xl font-black text-dark">{(profile?.nickname || '?')[0]}</span>
          </div>
        )}

        <div className="flex-1 min-w-0">
          <p className="font-black text-dark text-lg leading-tight truncate">{profile?.nickname || '이름 없음'}</p>
          <p className="text-xs font-semibold text-sub truncate">{profile?.email}</p>

          {editingBio ? (
            <div className="mt-2 space-y-2">
              <textarea
                ref={bioRef}
                aria-label="자기소개를 입력하세요"
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="자기소개를 입력하세요"
                className="input-refined w-full resize-none text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleSaveBio} disabled={savingBio}
                  className="btn-refined btn-refined-primary flex-1 px-3 text-xs sm:flex-none">
                  {savingBio ? '저장 중...' : '저장'}
                </button>
                <button type="button" onClick={() => { setEditingBio(false); setBioInput(profile?.bio || '') }}
                  className="btn-refined flex-1 px-3 text-xs sm:flex-none">
                  취소
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex items-start gap-2">
              <p className="text-sm font-semibold text-sub flex-1 min-w-0 break-words">
                {profile?.bio || <span className="text-sub">자기소개가 없어요</span>}
              </p>
              <button type="button" onClick={() => setEditingBio(true)}
                className="btn-refined btn-refined-text flex-shrink-0 !px-2 text-[0.625rem] text-sub">
                수정
              </button>
            </div>
          )}
        </div>
      </div>

      {/* AI 메모리 — 5종 AI 분석 프롬프트에 <user_context>로 주입되는 유저 상시 컨텍스트 */}
      <div className="surface-refined space-y-2 p-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 font-galmuri font-bold text-sm text-dark">AI 메모리 <span className="text-sub font-sans font-bold">· AI가 기억할 내용</span></p>
          {!editingAiMemory && (
            <button type="button" onClick={() => setEditingAiMemory(true)}
              className="btn-refined btn-refined-text flex-shrink-0 !px-2 text-[0.625rem] text-sub">
              수정
            </button>
          )}
        </div>
        <p className="text-[0.6875rem] font-semibold text-sub leading-relaxed">
          우선순위 기준, 자주 쓰는 용어, 생활 패턴을 적어두면 AI가 할 일과 아이디어를 분석할 때 참고해요.
        </p>
        {editingAiMemory ? (
          <div className="space-y-2">
            <textarea
              ref={aiMemoryRef}
              aria-label="AI 메모리"
              value={aiMemoryInput}
              onChange={(e) => setAiMemoryInput(e.target.value)}
              maxLength={500}
              rows={4}
              placeholder={'예) 운동 관련 일이 나에게 제일 중요해요.\n예) "펌"은 회사 프로젝트를 뜻해요.'}
              className="input-refined w-full resize-none text-sm"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleSaveAiMemory} disabled={savingAiMemory}
                className="btn-refined btn-refined-primary flex-1 px-3 text-xs sm:flex-none">
                {savingAiMemory ? '저장 중...' : '저장'}
              </button>
              <button type="button" onClick={() => { setEditingAiMemory(false); setAiMemoryInput(aiMemory) }}
                className="btn-refined flex-1 px-3 text-xs sm:flex-none">
                취소
              </button>
              <span className="ml-auto text-[0.625rem] font-bold text-sub">{aiMemoryInput.length}/500</span>
            </div>
          </div>
        ) : (
          <p className="text-sm font-semibold text-sub break-words whitespace-pre-wrap">
            {aiMemory || '저장된 AI 메모리가 없어요'}
          </p>
        )}
      </div>

      {/* Stats horizontal slider */}
      {statCards.length > 0 && (
        <div>
          <p className="label-retro mx-1 mb-2">통계</p>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- 통계 카드의 group 의미를 유지하면서 포인터 드래그와 좌우 화살표 스크롤을 함께 제공한다. */}
          <div tabIndex={0}
            ref={sliderDrag.ref}
            onPointerDown={sliderDrag.onPointerDown}
            onPointerMove={sliderDrag.onPointerMove}
            onPointerUp={sliderDrag.onPointerUp}
            onPointerLeave={sliderDrag.onPointerUp}
            role="group"
            aria-label="통계 카드, 좌우 화살표로 이동"
            onKeyDown={(e) => {
              const behavior = reducedMotion ? 'auto' : 'smooth'
              if (e.key === 'ArrowRight') { e.preventDefault(); e.currentTarget.scrollBy({ left: 140, behavior }) }
              if (e.key === 'ArrowLeft') { e.preventDefault(); e.currentTarget.scrollBy({ left: -140, behavior }) }
            }}
            className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none select-none cursor-grab"
            style={{ scrollBehavior: reducedMotion ? 'auto' : 'smooth' }}
          >
            {statCards.map(({ theme, label, value, bg, text, sub, icon }) => (
              <div
                key={label}
                className={`snap-start flex-shrink-0 w-32 h-32 rounded-2xl shadow-retro ${bg} flex flex-col items-center justify-center gap-1 p-3 transition-transform duration-150 active:scale-95`}
                style={{ border: '1.5px solid var(--edge)' }}
              >
                {icon && <img {...icon} alt="" className="w-6 h-6 object-contain mb-0.5" />}
                <p className={`font-dungeon text-3xl leading-none ${text}`}>{value}</p>
                {theme && (
                  <p className={`font-dungeon text-[0.625rem] text-center leading-tight ${text}`}>{theme}</p>
                )}
                <p className={`text-[0.625rem] font-black text-center leading-tight ${text} opacity-70`}>{label}</p>
                {sub && <p className={`text-[0.625rem] font-semibold ${text} opacity-50`}>{sub}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 별빛 로그 — 완료량을 별 밝기로 */}
      {stats && (
        <div className="surface-refined space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="font-galmuri font-bold text-sm text-dark">별빛 로그 <span className="text-sub font-sans font-bold">· 완료 기록</span></p>
            <span className="text-[0.625rem] font-bold text-sub">최근 28주</span>
          </div>
          <HeatmapGrid heatmap={heatmap} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
            {[
              ['없음', 0],
              ['1개 완료', 1],
              ['2개 완료', 2],
              ['3개 이상 완료', 3],
            ].map(([label, count]) => (
              <div key={label} className="flex items-center gap-1.5">
                <div className={`w-3 h-3 rounded-sm border ${heatmapColorClass(count)}`} />
                <span className="text-[0.625rem] text-sub">{label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="surface-refined space-y-3 p-4">
        <p className="font-galmuri font-bold text-sm text-dark">완료 태스크 카테고리 별 분포</p>
        {pieData.length === 0 ? (
          <p className="text-xs font-semibold text-sub py-4 text-center">
            태스크를 완료하면 여기서 카테고리 분포를 볼 수 있어요.
          </p>
        ) : (
          <PieChart data={pieData} />
        )}
      </div>

      <div className="surface-refined space-y-3 p-4">
        <div className="flex items-center justify-between">
          <p className="font-galmuri font-bold text-sm text-dark">루틴 기록</p>
          <div className="flex gap-1.5">
            {[['30d', '30일'], ['all', '전체']].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={routinePeriod === value}
                onClick={() => setRoutinePeriod(value)}
                className={`btn-refined text-xs ${routinePeriod === value ? 'btn-refined-selected' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {routineStatsFailed && !routineStats ? (
          <div role="status" className="py-4 text-center">
            <p className="text-xs font-semibold text-sub">루틴 기록을 불러오지 못했어요.</p>
            <button
              type="button"
              onClick={() => setRoutineReload((n) => n + 1)}
              className="btn-refined btn-refined-text mt-1 text-xs"
            >
              다시 시도
            </button>
          </div>
        ) : !routineStats || routineStats.routines.length === 0 ? (
          <p className="text-xs font-semibold text-sub py-4 text-center">아직 루틴 기록이 없어요.</p>
        ) : (
          <>
            <p className="text-xs font-bold text-sub">
              총 완수 {routineStats.totalCompleted}회 · 평균 성공률 {routineStats.periodSuccessRate == null ? '–' : `${Math.round(routineStats.periodSuccessRate * 100)}%`}
            </p>
            <ul className="space-y-2">
              {routineStats.routines.map((r) => {
                const percent = r.successRate == null ? null : Math.round(r.successRate * 100)
                return (
                  <li key={r.routineId} className={`space-y-1 ${r.enabled ? '' : 'opacity-60'}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="min-w-0 truncate text-xs font-bold text-dark">
                        {r.name} <span className="text-sub font-semibold">· {getCategory(r.category ?? 'ROUTINE').label}</span>
                      </p>
                      <p className="shrink-0 text-xs font-bold text-dark">
                        {percent == null ? '–' : `${percent}%`}
                        {percent != null && <span className="text-sub font-semibold"> {r.succeeded}/{r.counted}</span>}
                      </p>
                    </div>
                    <div
                      role="img"
                      aria-label={percent == null ? `${r.name} 성공률 없음` : `${r.name} 성공률 ${percent}%`}
                      className="h-2 w-full overflow-hidden rounded-full bg-chip"
                    >
                      <div className="h-full bg-primary" style={{ width: `${percent ?? 0}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>

      {overdue.length > 0 && (
        <div className="surface-refined space-y-3 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-black text-dark">기한 초과 태스크</p>
            <span className="text-[0.625rem] font-black rounded-full px-2 py-0.5 chip-retro text-danger">
              완료 시 5코인
            </span>
          </div>
          <div className="space-y-2">
            {overdue.map((task) => (
              <div key={task.taskId}
                className="flex items-center gap-3 rounded-lg border-2 tone-overdue p-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-extrabold text-dark truncate">{task.title}</p>
                  <p className="text-[0.6875rem] font-semibold text-primary">마감 {formatDeadline(task.deadline)}</p>
                </div>
                <button
                  onClick={() => handleCompleteOverdue(task.taskId)}
                  disabled={completingTask === task.taskId}
                  className="btn-refined btn-refined-primary flex-shrink-0 px-3 text-xs"
                >
                  {completingTask === task.taskId ? '...' : '완료'}
                </button>
              </div>
            ))}
          </div>
          <Link to="/dashboard" className="block text-center text-xs font-black text-sub hover:text-primary pt-1">
            대시보드에서 더 보기 →
          </Link>
        </div>
      )}

      {overdue.length === 0 && stats && (
        <div className="surface-refined p-6 text-center">
          <p className="font-black text-dark">기한 초과 태스크가 없어요</p>
          <p className="mt-1 text-xs font-semibold text-sub">훌륭해요! 모든 일정을 잘 지키고 있어요.</p>
        </div>
      )}

      <div className="flex justify-end border-t border-line pt-4">
        <button
          type="button"
          onClick={() => setShowWithdrawModal(true)}
          className="btn-refined btn-refined-danger text-[0.6875rem]"
        >
          회원 탈퇴
        </button>
      </div>

      {showWithdrawModal && (
        <Dialog
          onClose={() => !withdrawing && setShowWithdrawModal(false)}
          title="회원 탈퇴"
          closeOnBackdrop={!withdrawing}
          className="w-full max-w-md p-5"
          variant="refined"
        >
          {/* 파괴적 액션 — 테마 카피 없이 조용하고 명확하게 (스펙 7.5) */}
          <h2 className="font-galmuri text-xl font-bold text-dark">회원 탈퇴</h2>
          <div className="mt-4 rounded-lg border-2 tone-danger px-4 py-3">
            <p className="text-sm font-black" style={{ color: 'var(--danger-text)' }}>탈퇴 전 확인해주세요.</p>
            <p className="mt-2 text-xs font-semibold leading-relaxed text-sub">
              탈퇴하면 바로 서비스를 이용할 수 없고, 작성한 할 일·루틴·아이디어·브레인덤프도 볼 수 없게 됩니다.
            </p>
            <p className="mt-2 text-xs font-semibold leading-relaxed text-sub">
              30일 안에 같은 구글 계정으로 다시 로그인하면 되돌릴 수 있어요. 30일이 지나면 계정과 기록이 완전히 삭제되고, 그때부터는 복구할 수 없습니다.
            </p>
          </div>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => setShowWithdrawModal(false)}
              disabled={withdrawing}
              className="btn-refined flex-1 text-sm"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleWithdraw}
              disabled={withdrawing}
              className="btn-refined btn-refined-danger flex-1 text-sm"
            >
              {withdrawing ? '처리 중...' : '탈퇴'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
