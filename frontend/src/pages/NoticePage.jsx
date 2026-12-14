import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import MarkdownRenderer from '../components/MarkdownRenderer'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'

function parseDate(value) {
  if (!value) return null
  const date = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0, value[5] || 0)
    : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDay(value) {
  const date = parseDate(value)
  if (!date) return '-'
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}.${mm}.${dd}`
}

// updatedAt은 생성 시에도 자동 세팅되므로 1분 이상 차이날 때만 실제 수정으로 본다
function editedDate(notice) {
  const created = parseDate(notice.createdAt)
  const updated = parseDate(notice.updatedAt)
  if (!created || !updated) return null
  return updated.getTime() - created.getTime() >= 60_000 ? updated : null
}

const PAGE_WINDOW = 5

function NoticeListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
      <section aria-label="공지 목록">
        <div className="mb-3 flex min-h-[40px] items-center justify-between gap-2">
          <h2 className="font-galmuri text-[1.125rem] font-bold text-dark">공지사항</h2>
          <p role="status" className="font-dungeon text-xs text-sub">불러오는 중</p>
        </div>
        <div aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className={`flex items-center justify-between gap-3 py-3.5 ${i > 0 ? 'px-dots' : ''}`}>
              <span className="block h-4 w-3/4 bg-chip" />
              <span className="block h-3.5 w-14 shrink-0 bg-chip" />
            </div>
          ))}
        </div>
      </section>
      <div aria-hidden="true" className="px-frame bg-card p-6 space-y-4">
        <span className="block h-3.5 w-28 bg-chip" />
        <span className="block h-5 w-3/4 bg-chip" />
        <div className="px-dots" />
        <div className="space-y-2.5">
          <span className="block h-4 w-full bg-chip" />
          <span className="block h-4 w-5/6 bg-chip" />
          <span className="block h-4 w-2/3 bg-chip" />
        </div>
      </div>
    </div>
  )
}

function NoticeRow({ notice, isPinned, selected, onSelect, showDivider }) {
  return (
    <div className={showDivider ? 'px-dots' : ''}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={`flex min-h-[44px] w-full min-w-0 items-start justify-between gap-3 px-3 py-3 text-left transition-colors ${
          selected
            ? 'bg-primary-soft text-on-primary-soft font-bold'
            : 'text-dark hover:bg-chip'
        }`}
      >
        <span className="min-w-0 flex-1 break-words whitespace-normal font-galmuri text-sm leading-snug">
          {notice.title}
        </span>
        <span className="flex shrink-0 items-center gap-2 pt-0.5">
          {isPinned && (
            <span className="px-tag font-dungeon">고정</span>
          )}
          <time className={`font-dungeon text-xs ${selected ? 'text-on-primary-soft' : 'text-sub'}`}>
            {formatDay(notice.publishAt)}
          </time>
        </span>
      </button>
    </div>
  )
}

export default function NoticePage() {
  const [pinned, setPinned] = useState([])
  const [notices, setNotices] = useState([])
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [selectedId, setSelectedId] = useState(null)

  const loadPage = useCallback((targetPage) => {
    setLoading(true)
    setLoadFailed(false)
    return api
      .get('/notices', { params: { page: targetPage } })
      .then((res) => {
        const data = res.data || {}
        const nextPinned = Array.isArray(data.pinned) ? data.pinned : []
        const nextNotices = Array.isArray(data.notices) ? data.notices : []
        setPinned(nextPinned)
        setNotices(nextNotices)
        setTotalPages(Number.isInteger(data.totalPages) ? data.totalPages : 0)
        setSelectedId((prev) => {
          const all = [...nextPinned, ...nextNotices]
          if (prev != null && all.some((item) => item.noticeId === prev)) return prev
          const preferred = targetPage > 0 ? (nextNotices[0] || nextPinned[0]) : (nextPinned[0] || nextNotices[0])
          return preferred?.noticeId ?? null
        })
      })
      .catch(() => {
        setLoadFailed(true)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadFailed(false)
    api
      .get('/notices', { params: { page } })
      .then((res) => {
        if (!active) return
        const data = res.data || {}
        const nextPinned = Array.isArray(data.pinned) ? data.pinned : []
        const nextNotices = Array.isArray(data.notices) ? data.notices : []
        setPinned(nextPinned)
        setNotices(nextNotices)
        setTotalPages(Number.isInteger(data.totalPages) ? data.totalPages : 0)
        setSelectedId((prev) => {
          const all = [...nextPinned, ...nextNotices]
          if (prev != null && all.some((item) => item.noticeId === prev)) return prev
          const preferred = page > 0 ? (nextNotices[0] || nextPinned[0]) : (nextPinned[0] || nextNotices[0])
          return preferred?.noticeId ?? null
        })
      })
      .catch(() => {
        if (!active) return
        setLoadFailed(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page])

  const goPage = (next) => {
    setPage(next)
    setSelectedId(null)
  }

  const allNotices = useMemo(
    () => [
      ...pinned.map((notice) => ({ notice, isPinned: true })),
      ...notices.map((notice) => ({ notice, isPinned: false })),
    ],
    [pinned, notices],
  )

  const selectedEntry = useMemo(
    () => allNotices.find((item) => item.notice.noticeId === selectedId) || allNotices[0] || null,
    [allNotices, selectedId],
  )

  const windowStart = Math.max(0, Math.min(page - Math.floor(PAGE_WINDOW / 2), totalPages - PAGE_WINDOW))
  const pageNumbers = Array.from({ length: Math.min(PAGE_WINDOW, totalPages) }, (_, i) => windowStart + i)
  const isEmpty = allNotices.length === 0

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="sr-only">공지사항</h1>

      {loading ? (
        <NoticeListSkeleton />
      ) : loadFailed ? (
        <div>
          <div className="mb-3 flex min-h-[40px] items-center">
            <h2 className="font-galmuri text-[1.125rem] font-bold text-dark">공지사항</h2>
          </div>
          <div role="alert" className="px-dots py-14 text-center">
            <p className="font-galmuri text-base font-bold text-dark">공지를 불러오지 못했어요.</p>
            <p className="mt-1.5 text-sm text-sub">연결을 확인한 뒤 다시 시도해 주세요.</p>
            <button
              type="button"
              onClick={() => loadPage(page)}
              className="px-tbtn mt-3"
            >
              다시 시도
            </button>
          </div>
        </div>
      ) : isEmpty ? (
        <div>
          <div className="mb-3 flex min-h-[40px] items-center">
            <h2 className="font-galmuri text-[1.125rem] font-bold text-dark">공지사항</h2>
          </div>
          <div role="status" className="px-dots py-14 text-center">
            <PixelIcon name="megaphone" size={48} className="mx-auto mb-3" />
            <p className="font-galmuri text-base font-bold text-dark">아직 공지가 없어요.</p>
            <p className="mt-1.5 text-sm text-sub">업데이트와 운영 안내를 모아볼 수 있어요.</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
          <section aria-label="공지 목록" className="min-w-0">
            <div className="mb-3 flex min-h-[40px] items-center">
              <h2 className="font-galmuri text-[1.125rem] font-bold text-dark">공지사항</h2>
            </div>

            <div className="px-dots">
              {allNotices.map(({ notice, isPinned }, index) => (
                <NoticeRow
                  key={notice.noticeId}
                  notice={notice}
                  isPinned={isPinned}
                  selected={selectedEntry?.notice.noticeId === notice.noticeId}
                  onSelect={() => setSelectedId(notice.noticeId)}
                  showDivider={index > 0}
                />
              ))}
              {notices.length === 0 && (
                <p className="px-dots px-3 py-6 text-center text-xs text-sub">
                  이 페이지에는 일반 공지가 없어요.
                </p>
              )}
            </div>

            {totalPages > 1 && (
              <nav aria-label="공지 페이지" className="mt-4 flex flex-wrap items-center justify-center gap-1">
                <button
                  type="button"
                  aria-label="이전 페이지"
                  onClick={() => goPage(page - 1)}
                  disabled={page === 0}
                  className="inline-flex h-11 min-w-[44px] items-center justify-center font-dungeon text-sm text-dark hover:bg-chip disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <PixelMark name="chevron" size={12} className="rotate-90" />
                </button>
                {pageNumbers.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => goPage(n)}
                    aria-current={n === page ? 'page' : undefined}
                    className={`inline-flex h-11 min-w-[44px] items-center justify-center px-2 font-dungeon text-sm ${
                      n === page
                        ? 'bg-primary-soft text-on-primary-soft font-bold'
                        : 'text-dark hover:bg-chip'
                    }`}
                  >
                    {n + 1}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="다음 페이지"
                  onClick={() => goPage(page + 1)}
                  disabled={page >= totalPages - 1}
                  className="inline-flex h-11 min-w-[44px] items-center justify-center font-dungeon text-sm text-dark hover:bg-chip disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <PixelMark name="chevron" size={12} className="-rotate-90" />
                </button>
              </nav>
            )}
          </section>

          {selectedEntry && (() => {
            const { notice, isPinned } = selectedEntry
            const edited = editedDate(notice)
            return (
              <article aria-label="공지 읽기" className="px-frame min-w-0 bg-card p-6">
                <p className="flex flex-wrap items-center gap-2 text-xs text-sub">
                  {isPinned && (
                    <>
                      <span className="px-tag font-dungeon">고정</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <time className="font-dungeon">{formatDay(notice.publishAt)} 등록</time>
                  {edited && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-dungeon">{formatDay(edited)} 수정</span>
                    </>
                  )}
                </p>
                <h3 className="mt-2 break-words font-galmuri text-lg font-bold leading-snug text-dark">
                  {notice.title}
                </h3>
                <div className="px-dots my-4" aria-hidden="true" />
                <MarkdownRenderer content={notice.content} />
              </article>
            )
          })()}
        </div>
      )}
    </div>
  )
}
