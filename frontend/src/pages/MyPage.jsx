import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { saveUserSettings } from '../services/userSettings'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { getCategory } from '../constants/categories'
import useAchievements from '../hooks/useAchievements'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'
import { PixelCheckbox } from '../components/common/PixelCheckbox'

const OVERDUE_COIN = 5
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function formatOverdueDeadline(value) {
  if (!value) return ''
  const d = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0)
    : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]}) ${hh}:${mm}`
}

function MyPageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <p className="sr-only">불러오는 중</p>
      <div className="px-frame bg-card p-6 flex items-center gap-4">
        <div className="h-16 w-16 flex-none bg-line" />
        <div className="flex-1 space-y-2.5">
          <div className="h-5 w-36 bg-line" />
          <div className="h-3.5 w-52 bg-line" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_394px] gap-10 items-start">
        <div className="space-y-3">
          <div className="h-5 w-28 bg-line" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3.5 border-t-2 border-dotted border-[color:var(--px-dot)] py-3.5">
              <div className="h-6 w-6 flex-none bg-line" />
              <div className="h-4 flex-1 bg-line" />
              <div className="h-3 w-28 bg-line" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <div className="h-5 w-28 bg-line" />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 border-t-2 border-dotted border-[color:var(--px-dot)] py-3.5">
              <div className="h-6 w-6 flex-none bg-line" />
              <div className="h-4 flex-1 bg-line" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function MyPage() {
  const { refreshCoins } = useAuth()
  const toast = useToast()

  const [profile, setProfile] = useState(null)
  const [overdue, setOverdue] = useState([])
  const [aiMemory, setAiMemory] = useState('')
  const [loadingPage, setLoadingPage] = useState(true)
  const [pageFailed, setPageFailed] = useState(false)

  const { achievements, achTotal, achDoneCount, achievementsFailed, loadAchievements } = useAchievements()

  const [editingBio, setEditingBio] = useState(false)
  const [bioInput, setBioInput] = useState('')
  const [savingBio, setSavingBio] = useState(false)

  const [editingAiMemory, setEditingAiMemory] = useState(false)
  const [aiMemoryInput, setAiMemoryInput] = useState('')
  const [savingAiMemory, setSavingAiMemory] = useState(false)

  const [completingTask, setCompletingTask] = useState(null)
  const [guard] = useState(createMutationGuard)

  const bioRef = useRef(null)
  const aiMemoryRef = useRef(null)
  const showToastRef = useRef(notifyToast)

  showToastRef.current = toast?.showToast ?? notifyToast

  const showToast = useCallback((message, type = 'error') => {
    showToastRef.current(message, type)
  }, [])

  const loadCore = useCallback(() => {
    setLoadingPage(true)
    setPageFailed(false)
    return Promise.all([
      api.get('/me/profile'),
      api.get('/tasks/overdue'),
      api.get('/me/settings'),
    ])
      .then(([p, o, st]) => {
        setProfile(p.data)
        setBioInput(p.data?.bio || '')
        setOverdue(Array.isArray(o.data) ? o.data : [])
        const mem = st.data?.aiMemory || ''
        setAiMemory(mem)
        setAiMemoryInput(mem)
        setPageFailed(false)
      })
      .catch(() => {
        setPageFailed(true)
      })
      .finally(() => {
        setLoadingPage(false)
      })
  }, [])

  useEffect(() => { loadCore() }, [loadCore])

  // 기한 지난 할 일과 업적만 조용히 갱신한다. 프로필·AI 메모리 편집 입력은 건드리지 않는다.
  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    const live = () => !guard.isStale(token)
    return Promise.all([
      api.get('/tasks/overdue', { silent: true })
        .then((r) => { if (live()) setOverdue(Array.isArray(r.data) ? r.data : []) })
        .catch(() => {}),
      loadAchievements({ silent: true, live }),
    ])
  }, [loadAchievements, guard])
  useLiveRefresh(refreshQuietly, { enabled: !loadingPage && !pageFailed })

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
      setBioInput(res.data?.bio || '')
      setEditingBio(false)
      showToast('자기소개를 저장했어요.', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, '저장에 실패했어요.'), 'error')
    } finally {
      setSavingBio(false)
    }
  }

  const handleSaveAiMemory = async () => {
    setSavingAiMemory(true)
    try {
      const next = await saveUserSettings({ aiMemory: aiMemoryInput.trim() })
      const mem = next?.aiMemory || ''
      setAiMemory(mem)
      setAiMemoryInput(mem)
      setEditingAiMemory(false)
      showToast('AI 메모리를 저장했어요.', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, '저장에 실패했어요.'), 'error')
    } finally {
      setSavingAiMemory(false)
    }
  }

  const handleCompleteOverdue = async (task) => {
    setCompletingTask(task.taskId)
    guard.bump()
    try {
      try {
        await api.patch(`/tasks/${task.taskId}`, { status: 'DONE' })
      } finally {
        guard.bump()
      }
      setOverdue((prev) => prev.filter((t) => t.taskId !== task.taskId))
      refreshCoins()
      showToast(`‘${task.title}’ 끝냈어요 +${OVERDUE_COIN}`, 'success')
      void loadAchievements({ silent: true })
    } catch (err) {
      showToast(getApiErrorMessage(err, '완료 처리에 실패했어요.'), 'error')
    } finally {
      setCompletingTask(null)
    }
  }

  if (loadingPage) {
    return (
      <div>
        <h1 className="sr-only">마이페이지</h1>
        <MyPageSkeleton />
      </div>
    )
  }

  if (pageFailed && !profile) {
    return (
      <div role="alert" className="py-24 text-center space-y-2">
        <h1 className="sr-only">마이페이지</h1>
        <p className="font-galmuri text-base font-bold text-dark">마이페이지를 불러오지 못했어요.</p>
        <p className="text-sm text-sub">연결을 확인한 뒤 다시 시도해 주세요.</p>
        <button
          type="button"
          onClick={() => { loadCore(); loadAchievements() }}
          className="px-tbtn mt-1"
        >
          다시 시도
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-8 md:space-y-10">
      <h1 className="sr-only">마이페이지</h1>

      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,38%)] lg:gap-12">
        <section aria-label="AI 메모리" className="min-w-0">
          <div className="flex items-center justify-between gap-2 min-h-[40px] mb-1">
            <h2 className="font-galmuri text-lg font-bold text-dark">AI 메모리</h2>
            {!editingAiMemory && (
              <button
                type="button"
                onClick={() => { setAiMemoryInput(aiMemory); setEditingAiMemory(true) }}
                className="px-tbtn flex-none !pr-0"
              >
                수정
              </button>
            )}
          </div>
          <p className="text-[0.8125rem] leading-relaxed text-sub mb-2">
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
                className="px-field px-field-on-bg px-field-area resize-none"
              />
              <div className="flex items-center gap-2">
                <span className="font-dungeon text-xs text-sub">{aiMemoryInput.length} / 500</span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => { setEditingAiMemory(false); setAiMemoryInput(aiMemory) }}
                  disabled={savingAiMemory}
                  className="px-tbtn"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleSaveAiMemory}
                  disabled={savingAiMemory}
                  className="px-btn"
                >
                  {savingAiMemory ? '저장 중...' : '저장'}
                </button>
              </div>
            </div>
          ) : (
            <p className={`max-h-36 overflow-auto text-sm leading-relaxed break-words whitespace-pre-wrap ${aiMemory ? 'text-dark' : 'text-sub'}`}>
              {aiMemory || '저장된 AI 메모리가 없어요'}
            </p>
          )}
        </section>
        <nav aria-label="내 기록" className="min-w-0">
          <Link
            to="/mypage/stats"
            aria-label="통계 — 완료 기록, 카테고리별 완료, 루틴 기록"
            className="group grid grid-cols-[minmax(0,1fr)_24px] grid-rows-[auto_auto] items-center gap-x-2 py-1.5 text-dark hover:bg-chip/40 focus-visible:outline-2"
          >
            <span className="font-galmuri text-lg font-bold leading-snug text-dark">통계</span>
            <span className="row-start-2 text-[0.8125rem] leading-5 text-sub">
              완료 기록 · 카테고리별 완료 · 루틴 기록
            </span>
            <span className="col-start-2 row-span-2 grid place-items-center text-sub group-hover:text-dark">
              <PixelMark name="chevron" size={12} className="-rotate-90" />
            </span>
          </Link>
          <div aria-hidden="true" className="px-dots my-4" />
          <Link
            to="/mypage/achievements"
            className="group flex items-center justify-between gap-2 py-1.5 text-dark hover:bg-chip/40 focus-visible:outline-2"
          >
            <span className="font-galmuri text-lg font-bold">업적</span>
            {achievements && <span className="ml-auto font-dungeon text-sm text-sub">{achDoneCount} / {achTotal}</span>}
            <span className="grid w-6 place-items-center text-sub group-hover:text-dark">
              <PixelMark name="chevron" size={12} className="-rotate-90" />
            </span>
          </Link>
          {achievementsFailed && (
            <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-sub">
              <span>업적을 불러오지 못했어요.</span>
              <button type="button" onClick={() => loadAchievements()} className="px-tbtn">다시 시도</button>
            </div>
          )}
        </nav>
      </div>

      {/* 화면의 유일한 테두리 상자(.px-frame) — 프로필 */}
      <section
        aria-label="프로필"
        className="px-frame bg-card p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[minmax(0,330px)_minmax(0,1fr)] gap-5 md:gap-7 items-center"
      >
        <div className="flex items-center gap-4 min-w-0">
          {profile?.picture ? (
            <img
              src={profile.picture}
              alt="프로필"
              className="px-frame h-16 w-16 flex-none bg-chip object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="px-frame grid h-16 w-16 flex-none place-items-center bg-chip font-galmuri text-[1.75rem] font-bold text-dark"
            >
              {(profile?.nickname || '?')[0]}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-galmuri text-[1.375rem] font-bold leading-snug text-dark truncate">
              {profile?.nickname || '이름 없음'}
            </p>
            <p className="text-[0.8125rem] leading-5 text-sub truncate">{profile?.email}</p>
          </div>
        </div>

        <div className="min-w-0 md:self-stretch md:border-l-2 md:border-dotted md:border-[color:var(--px-dot)] md:pl-7 flex items-center">
          {editingBio ? (
            <div className="w-full space-y-2">
              <textarea
                ref={bioRef}
                aria-label="자기소개"
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="자기소개를 입력하세요"
                className="px-field px-field-area resize-none"
              />
              <div className="flex items-center gap-2">
                <span className="font-dungeon text-xs text-sub">{bioInput.length} / 500</span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => { setEditingBio(false); setBioInput(profile?.bio || '') }}
                  disabled={savingBio}
                  className="px-tbtn"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleSaveBio}
                  disabled={savingBio}
                  className="px-btn"
                >
                  {savingBio ? '저장 중...' : '저장'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex w-full items-start gap-4 min-w-0">
              <p className={`flex-1 min-w-0 self-center text-sm leading-relaxed break-words whitespace-pre-wrap ${profile?.bio ? 'text-dark' : 'text-sub'}`}>
                {profile?.bio || '자기소개가 없어요'}
              </p>
              <button
                type="button"
                onClick={() => { setBioInput(profile?.bio || ''); setEditingBio(true) }}
                className="px-tbtn flex-none !pr-0"
              >
                수정
              </button>
            </div>
          )}
        </div>
      </section>

      <section aria-label="기한 지난 할 일" className="min-w-0">
        <div className="flex items-baseline gap-2 min-h-[40px] mb-1">
          <h2 className="font-galmuri text-lg font-bold text-dark">기한 지난 할 일</h2>
          <span className="font-dungeon text-[0.9375rem] text-sub">{overdue.length}</span>
        </div>

        {overdue.length === 0 ? (
          <p className="py-1.5 text-sm text-sub">기한 지난 할 일이 없어요.</p>
        ) : (
          <ul>
            {overdue.map((task, idx) => {
              const cat = getCategory(task.category)
              const meta = [cat.label]
              if (task.estimatedMinutes) meta.push(`${task.estimatedMinutes}분 소요`)
              const dueText = formatOverdueDeadline(task.deadline)

              return (
                <li
                  key={task.taskId}
                  className={`grid grid-cols-[20px_24px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-2.5 ${
                    idx > 0 ? 'border-t-2 border-dotted border-[color:var(--px-dot)]' : ''
                  }`}
                >
                  <PixelCheckbox
                    checked={false}
                    disabled={completingTask === task.taskId}
                    label={`${task.title} 완료`}
                    onChange={() => handleCompleteOverdue(task)}
                  />
                  <PixelIcon name={cat.icon} cat={cat.icon} size={24} className="flex-none" />
                  <div className="min-w-0">
                    <p className="font-galmuri text-[0.9375rem] leading-snug text-dark truncate">
                      {task.title}
                    </p>
                    <p className="text-xs leading-[1.125rem] text-sub truncate">
                      {meta.join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-col items-end">
                    {dueText && (
                      <span className="font-dungeon text-xs leading-5 text-warn whitespace-nowrap">
                        {dueText}
                      </span>
                    )}
                    <span
                      role="img"
                      aria-label={`완료하면 코인 ${OVERDUE_COIN}개`}
                      className="inline-flex items-center gap-0.5 font-dungeon text-xs text-dark"
                    >
                      <PixelIcon name="coin" size={24} />
                      +{OVERDUE_COIN}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
