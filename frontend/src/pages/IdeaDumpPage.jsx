import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { getApiErrorMessage } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import useDraftGuard from '../hooks/useDraftGuard'
import useAiUsage, { dispatchAiUsed } from '../hooks/useAiUsage'
import { TASK_CATEGORIES, getCategory } from '../constants/categories'
import MarkdownEditor, { MarkdownView } from '../components/MarkdownEditor'
import { StickerSlot, StickerTray } from '../components/sticker/StickerSlot'
import Dialog from '../components/Dialog'
import ConfirmDialog from '../components/common/ConfirmDialog'
import { DraftRestoredStrip } from '../components/common/PixelControls'
import { PixelCheckbox } from '../components/common/PixelCheckbox'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'
import { parseDate } from '../utils/dates'
import { STICKER_SPRITES } from '../shop/registry'

function formatDate(value) {
  const date = parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function firstLineSnippet(content) {
  if (!content) return ''
  const line = content
    .split('\n')
    .map((l) => l.replace(/^[#>*\-\s]+/, '').trim())
    .find(Boolean)
  return line || ''
}

function buildTreeRows(ideas, query, expandedIds) {
  const keyword = query.trim().toLowerCase()
  const byParent = new Map()
  const byId = new Map()

  ideas.forEach((idea) => {
    byId.set(idea.ideaId, idea)
    const key = idea.parentIdeaId || 'root'
    if (!byParent.has(key)) byParent.set(key, [])
    byParent.get(key).push(idea)
  })

  const matches = (idea) => {
    if (!keyword) return true
    return idea.title?.toLowerCase().includes(keyword) || idea.content?.toLowerCase().includes(keyword)
  }

  const hasMatchingDescendant = (idea) => {
    if (matches(idea)) return true
    return (byParent.get(idea.ideaId) || []).some(hasMatchingDescendant)
  }

  const rows = []
  const visit = (idea, depth) => {
    if (!hasMatchingDescendant(idea)) return
    const children = byParent.get(idea.ideaId) || []
    const isExpanded = Boolean(keyword) || expandedIds.has(idea.ideaId)
    rows.push({ idea, depth, childCount: children.length, isExpanded })
    if (isExpanded) children.forEach((child) => visit(child, depth + 1))
  }

  ;(byParent.get('root') || []).forEach((idea) => visit(idea, 0))
  ideas
    .filter((idea) => idea.parentIdeaId && !byId.has(idea.parentIdeaId))
    .forEach((idea) => visit(idea, 0))

  return rows
}

function getDescendantIds(ideas, rootId) {
  const excluded = new Set([rootId])
  let added = true
  while (added) {
    added = false
    for (const idea of ideas) {
      if (idea.parentIdeaId && excluded.has(idea.parentIdeaId) && !excluded.has(idea.ideaId)) {
        excluded.add(idea.ideaId)
        added = true
      }
    }
  }
  return excluded
}

/**
 * 상위 아이디어 선택 목록 정렬 — 최상위 아이디어를 먼저 묶고, 각 묶음 안에서 제목 오름차순.
 * 부모가 목록에 없는 고아는 buildTreeRows가 루트로 승격시키는 것과 같은 기준으로 최상위로 본다.
 */
function sortParentCandidates(candidates, all) {
  const ids = new Set(all.map((idea) => idea.ideaId))
  const isTopLevel = (idea) => !idea.parentIdeaId || !ids.has(idea.parentIdeaId)
  return [...candidates].sort(
    (a, b) =>
      Number(isTopLevel(b)) - Number(isTopLevel(a)) ||
      (a.title || '').localeCompare(b.title || '', 'ko')
  )
}

function StickerBadge({ stickerCode }) {
  const sprite = stickerCode ? STICKER_SPRITES[stickerCode] : null
  if (!sprite) return null
  return (
    <img
      src={sprite.img}
      alt={sprite.name}
      title={sprite.name}
      width={16}
      height={16}
      className="h-4 w-4 flex-shrink-0 object-contain"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

function IdeaFormModal({
  editingIdea,
  initialParentId = '',
  initialCategory = 'OTHER',
  ideas,
  accountKey,
  onClose,
  onSaved,
  showToast,
}) {
  const titleId = useId()
  const parentId = useId()
  const titleRef = useRef(null)

  const initialForm = useMemo(() => (
    editingIdea
      ? {
          title: editingIdea.title || '',
          content: editingIdea.content || '',
          category: editingIdea.category || 'OTHER',
          pinned: Boolean(editingIdea.pinned),
          parentIdeaId: editingIdea.parentIdeaId ? String(editingIdea.parentIdeaId) : '',
        }
      : {
          title: '',
          content: '',
          category: initialCategory || 'OTHER',
          pinned: false,
          parentIdeaId: initialParentId ? String(initialParentId) : '',
        }
  ), [editingIdea, initialCategory, initialParentId])

  const [keepCategory, setKeepCategory] = useState(Boolean(editingIdea))
  const [form, setForm] = useState(initialForm)
  const [titleError, setTitleError] = useState(null)
  const [saving, setSaving] = useState(false)

  const dirty = useMemo(() => {
    if (!editingIdea) {
      return Boolean(form.title.trim() || form.content.trim())
    }
    return JSON.stringify(form) !== JSON.stringify(initialForm)
  }, [editingIdea, form, initialForm])

  const handleRestore = useCallback((draft) => {
    if (!draft || typeof draft !== 'object') return
    setKeepCategory(true)
    setForm((prev) => ({ ...prev, ...draft }))
  }, [])

  const handleDiscard = useCallback(() => {
    setKeepCategory(Boolean(editingIdea))
    setForm(initialForm)
    setTitleError(null)
  }, [initialForm, editingIdea])

  const draftGuard = useDraftGuard({
    accountKey,
    formKey: editingIdea ? `idea:edit:${editingIdea.ideaId}` : 'idea:new',
    values: form,
    dirty,
    onRestore: handleRestore,
    onDiscard: handleDiscard,
    onClose,
  })

  const selectableParents = useMemo(() => {
    const excluded = editingIdea ? getDescendantIds(ideas, editingIdea.ideaId) : new Set()
    return sortParentCandidates(
      ideas.filter((idea) => !excluded.has(idea.ideaId)),
      ideas,
    )
  }, [ideas, editingIdea])

  const submitForm = async () => {
    if (saving) return
    if (!form.title.trim()) {
      setTitleError('제목을 적어 주세요.')
      return
    }
    setTitleError(null)
    setSaving(true)
    try {
      const parentVal = form.parentIdeaId ? Number(form.parentIdeaId) || form.parentIdeaId : null
      let res
      if (editingIdea) {
        res = await api.patch(`/ideas/${editingIdea.ideaId}`, {
          title: form.title.trim(),
          content: form.content.trim(),
          category: form.category,
          pinned: form.pinned,
          parentIdeaId: parentVal,
        })
      } else {
        res = await api.post('/ideas', {
          title: form.title.trim(),
          content: form.content.trim(),
          category: form.category,
          pinned: form.pinned,
          parentIdeaId: parentVal,
        })
      }
      draftGuard.clearSavedDraft()
      onSaved(res.data?.ideaId ?? editingIdea?.ideaId ?? null, parentVal)
    } catch (err) {
      showToast(
        getApiErrorMessage(err, editingIdea ? '아이디어를 수정하지 못했어요.' : '아이디어를 저장하지 못했어요.'),
        'error',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleTitleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
      e.preventDefault()
      submitForm()
    }
  }

  const selectedCategoryLabel = getCategory(form.category).label

  return (
    <>
      <Dialog
        title={editingIdea ? '아이디어 수정' : '새 아이디어'}
        onClose={draftGuard.requestClose}
        closeOnBackdrop={!saving}
        initialFocusRef={titleRef}
        className="w-full max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitForm()
          }}
          noValidate
          className="space-y-4"
        >
          {draftGuard.restored && <DraftRestoredStrip onDiscard={draftGuard.discardDraft} />}

          <div>
            <label htmlFor={titleId} className="block text-xs font-bold text-sub mb-1">제목</label>
            <input
              id={titleId}
              ref={titleRef}
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, title: e.target.value }))
                if (titleError) setTitleError(null)
              }}
              onKeyDown={handleTitleKeyDown}
              placeholder="아이디어 제목"
              maxLength={200}
              aria-invalid={titleError ? 'true' : undefined}
              className="px-field"
            />
            {titleError && <p role="alert" className="px-field-err">{titleError}</p>}
          </div>

          <MarkdownEditor
            value={form.content}
            onChange={(content) => setForm((prev) => ({ ...prev, content }))}
            maxLength={5000}
            rows={9}
            placeholder="세부 메모를 적어 두세요."
            defaultMode={editingIdea?.content ? 'preview' : 'write'}
            ariaLabel="내용"
          />

          <div className="px-dots pt-3 space-y-3">
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-sub">카테고리</span>
                <span className="text-xs font-bold text-dark">{selectedCategoryLabel}</span>
              </div>
              <div role="group" aria-label="카테고리" className="px-cats">
                {TASK_CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => {
                      setKeepCategory(true)
                      setForm((prev) => ({ ...prev, category: c.value }))
                    }}
                    aria-label={c.label}
                    title={c.label}
                    aria-pressed={form.category === c.value}
                    className="px-cat-btn px-hit"
                  >
                    <PixelIcon name={c.icon} cat={c.icon} size={24} />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <div className="min-w-0">
                <label htmlFor={parentId} className="block text-xs font-bold text-sub mb-1">상위 아이디어</label>
                <select
                  id={parentId}
                  value={form.parentIdeaId}
                  onChange={(e) => {
                    const parentIdeaId = e.target.value
                    const parent = selectableParents.find((idea) => String(idea.ideaId) === parentIdeaId)
                    setForm((prev) => ({
                      ...prev,
                      parentIdeaId,
                      category: keepCategory ? prev.category : parent?.category || 'OTHER',
                    }))
                  }}
                  className="px-field"
                >
                  <option value="">상위 아이디어 없음</option>
                  {selectableParents.map((idea) => (
                    <option key={idea.ideaId} value={String(idea.ideaId)}>{idea.title}</option>
                  ))}
                </select>
              </div>

              <div className="inline-flex min-h-[40px] items-center gap-2.5 pb-0.5">
                <PixelCheckbox
                  checked={form.pinned}
                  label="상단 고정"
                  onChange={(checked) => setForm((prev) => ({ ...prev, pinned: checked }))}
                />
                <span className="text-sm text-dark whitespace-nowrap">상단 고정</span>
              </div>
            </div>
          </div>

          <div className="px-dlg-foot">
            <span className="flex-1" />
            <button
              type="submit"
              disabled={!form.title.trim() || saving}
              className="px-btn"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        </form>
      </Dialog>

      {draftGuard.confirmingClose && <ConfirmDialog {...draftGuard.guardDialogProps} />}
    </>
  )
}

export default function IdeaDumpPage() {
  const auth = useAuth()
  const toast = useToast()
  const aiUsage = useAiUsage()
  const [ideas, setIdeas] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [expandedIds, setExpandedIds] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [convertingId, setConvertingId] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const deleteReasonId = useId()
  const busy = deleting || convertingId != null
  const [modalMode, setModalMode] = useState(null) // null | { type: 'new', parentIdeaId?, category? } | { type: 'edit', idea }
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [guard] = useState(createMutationGuard)
  const stickerTrayId = useId()
  const stickerSlotRef = useRef(null)
  const [stickerOpen, setStickerOpen] = useState(false)
  const [stickerSaving, setStickerSaving] = useState(false)
  // 고른 아이디어가 바뀌면(목록·상위·하위 선택, 삭제 뒤 재조회) 열린 스티커 목록을 닫는다
  const [stickerIdeaId, setStickerIdeaId] = useState(selectedId)
  if (stickerIdeaId !== selectedId) {
    setStickerIdeaId(selectedId)
    setStickerOpen(false)
  }

  const closeStickerTray = () => {
    setStickerOpen(false)
    stickerSlotRef.current?.focus()
  }

  const showToast = useCallback((message, type = 'error') => {
    if (toast?.showToast) toast.showToast(message, type)
    else notifyToast(message, type)
  }, [toast])

  const selectedIdea = useMemo(
    () => ideas.find((idea) => idea.ideaId === selectedId) || null,
    [ideas, selectedId],
  )

  const parentIdea = useMemo(
    () => (selectedIdea?.parentIdeaId ? ideas.find((idea) => idea.ideaId === selectedIdea.parentIdeaId) || null : null),
    [ideas, selectedIdea],
  )

  const rows = useMemo(() => buildTreeRows(ideas, query, expandedIds), [ideas, query, expandedIds])

  const childCounts = useMemo(() => {
    const counts = new Map()
    ideas.forEach((idea) => {
      if (!idea.parentIdeaId) return
      counts.set(idea.parentIdeaId, (counts.get(idea.parentIdeaId) || 0) + 1)
    })
    return counts
  }, [ideas])

  const selectedChildren = useMemo(
    () => ideas.filter((idea) => idea.parentIdeaId === selectedId),
    [ideas, selectedId],
  )

  const toggleExpanded = (ideaId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(ideaId)) next.delete(ideaId)
      else next.add(ideaId)
      return next
    })
  }

  const fetchIdeas = useCallback((preferId = undefined) => {
    return api.get('/ideas')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : []
        setIdeas(list)
        setLoadFailed(false)
        setSelectedId((current) => {
          if (preferId !== undefined) {
            if (preferId && list.some((it) => it.ideaId === preferId)) return preferId
            return list[0]?.ideaId || null
          }
          if (current && list.some((it) => it.ideaId === current)) return current
          return list[0]?.ideaId || null
        })
      })
      .catch(() => {
        setLoadFailed(true)
      })
      .finally(() => setLoading(false))
  }, [])

  const retryLoad = () => {
    setLoading(true)
    fetchIdeas()
  }

  useEffect(() => { fetchIdeas() }, [fetchIdeas])

  // 편집 모달이 열려 있어도 모달 내부 폼 상태는 독립적이므로 목록 자동 갱신이 안전하다.
  const refreshQuietly = useCallback(() => {
    const token = guard.begin()
    return api.get('/ideas', { silent: true })
      .then((res) => {
        if (guard.isStale(token) || !Array.isArray(res.data)) return
        setIdeas(res.data)
        setSelectedId((current) => (
          current && res.data.some((idea) => idea.ideaId === current) ? current : res.data[0]?.ideaId || null
        ))
      })
      .catch(() => {})
  }, [guard])
  useLiveRefresh(refreshQuietly)

  const convertToTask = async () => {
    if (!selectedIdea || selectedIdea.convertedTaskId || busy || !hasEnoughAi) return
    setConvertingId(selectedIdea.ideaId)
    guard.bump()
    try {
      await api.post(`/ideas/${selectedIdea.ideaId}/convert-to-task`)
      dispatchAiUsed()
      await fetchIdeas()
      showToast('태스크로 전환했어요.', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, '태스크로 전환하지 못했어요.'), 'error')
    } finally {
      guard.bump()
      setConvertingId(null)
    }
  }

  // 저장이 끝날 때까지 슬롯·목록을 막는다 — 연달아 고르면 PUT 응답이 순서 없이 와 옛 스티커가 남을 수 있다
  const handleStickerSelect = async (idea, code) => {
    if (stickerSaving) return
    setStickerSaving(true)
    guard.bump()
    try {
      const res = await api.put(`/ideas/${idea.ideaId}/sticker`, { code })
      // 목록 재조회 대신 제자리 갱신 — updatedAt이 바뀌지 않으므로 순서도 그대로 유지된다.
      setIdeas((prev) =>
        prev.map((it) => (it.ideaId === idea.ideaId ? { ...it, stickerCode: res.data.stickerCode } : it)),
      )
    } catch (err) {
      showToast(getApiErrorMessage(err, '스티커를 변경하지 못했어요.'), 'error')
    } finally {
      guard.bump()
      setStickerSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!selectedIdea || busy) return
    setDeleting(true)
    guard.bump()
    try {
      await api.delete(`/ideas/${selectedIdea.ideaId}`)
      setConfirmingDelete(false)
      await fetchIdeas(null)
    } catch (err) {
      setConfirmingDelete(false)
      showToast(getApiErrorMessage(err, '아이디어를 삭제하지 못했어요.'), 'error')
    } finally {
      guard.bump()
      setDeleting(false)
    }
  }

  const selectedChildCount = selectedIdea ? (childCounts.get(selectedIdea.ideaId) || 0) : 0
  const converting = convertingId != null && convertingId === selectedId
  const hasEnoughAi = aiUsage?.hasEnough ? aiUsage.hasEnough(1) : true

  return (
    <div className="space-y-5">
      <h1 className="sr-only">아이디어</h1>

      {/* 머리줄: 아이디어 N + [브레인덤프] + [+ 새 아이디어] */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-galmuri text-base font-bold text-dark">아이디어</h2>
          <span className="font-dungeon text-base text-sub">{ideas.length}</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/brain-dump"
            aria-label="브레인덤프 — 여러 개를 한꺼번에 적기"
            className="px-tbtn inline-flex items-center gap-1.5 text-sm"
          >
            <PixelIcon name="dump" size={24} />
            <span>브레인덤프</span>
          </Link>
          <button
            type="button"
            onClick={() => setModalMode({ type: 'new' })}
            className="px-btn"
          >
            + 새 아이디어
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm font-bold text-sub">불러오는 중...</div>
      ) : loadFailed && ideas.length === 0 ? (
        <div role="status" className="py-16 text-center space-y-2">
          <p className="font-galmuri font-bold text-dark">아이디어를 불러오지 못했어요.</p>
          <button type="button" onClick={retryLoad} className="px-tbtn">
            다시 시도
          </button>
        </div>
      ) : ideas.length === 0 ? (
        <div className="py-16 text-center space-y-1.5">
          <p className="font-galmuri font-bold text-dark">아이디어가 아직 없어요.</p>
          <p className="text-sm text-sub">브레인덤프에서 정리한 아이디어도 여기에 모여요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(18rem,0.9fr)_minmax(0,1.15fr)] gap-6 items-start">
          {/* 왼쪽: 검색 + 점선 트리 목록 */}
          <section aria-label="아이디어 목록" className="space-y-3 min-w-0">
            <input
              aria-label="검색"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="검색"
              className="px-field px-field-on-bg"
            />

            {rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-sub">검색 결과가 없어요.</p>
            ) : (
              <div className="border-t-2 border-dotted border-[color:var(--px-dot)]">
                {rows.map(({ idea, depth, childCount, isExpanded }) => {
                  const category = getCategory(idea.category)
                  const isSelected = selectedId === idea.ideaId
                  const snippet = firstLineSnippet(idea.content)
                  const meta = [
                    category.label,
                    childCount > 0 ? `하위 ${childCount}` : null,
                    snippet || null,
                  ].filter(Boolean).join(' · ')

                  return (
                    <div
                      key={idea.ideaId}
                      className={`flex items-start gap-1.5 border-b-2 border-dotted border-[color:var(--px-dot)] py-2.5 pr-2 transition-colors ${
                        isSelected
                          ? 'bg-primary-soft text-on-primary-soft'
                          : depth === 0 ? 'bg-card hover:bg-chip' : 'hover:bg-chip'
                      }`}
                      style={{ paddingLeft: 8 + Math.min(depth, 3) * 24 }}
                    >
                      {depth > 0 && (
                        <span
                          aria-hidden="true"
                          className="mt-2.5 mr-0.5 inline-block h-4 w-3 flex-none border-l-2 border-b-2 border-current"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          toggleExpanded(idea.ideaId)
                        }}
                        disabled={childCount === 0}
                        aria-expanded={childCount > 0 ? isExpanded : undefined}
                        aria-label={isExpanded ? '하위 아이디어 접기' : '하위 아이디어 펼치기'}
                        className="px-hit mt-1 inline-flex h-6 w-6 flex-none items-center justify-center bg-transparent p-0 text-current disabled:invisible"
                      >
                        <PixelMark
                          name="chevron"
                          size={12}
                          className={isExpanded ? '' : '-rotate-90'}
                        />
                      </button>

                      <button
                        type="button"
                        aria-current={isSelected || undefined}
                        onClick={() => setSelectedId(idea.ideaId)}
                        className="min-h-[44px] min-w-0 flex-1 flex items-start gap-2.5 py-0.5 text-left"
                      >
                        <span className="mt-0.5 flex-none">
                          <PixelIcon name={category.icon} cat={category.icon} size={24} />
                        </span>
                        <span className="min-w-0 flex-1 block">
                          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                            {depth > 0 && <span className="sr-only">하위 {depth}단계</span>}
                            <span
                              className={`max-w-full line-clamp-2 break-keep [overflow-wrap:anywhere] font-galmuri text-sm ${
                                isSelected ? 'font-bold text-on-primary-soft' : depth === 0 ? 'font-bold text-dark' : 'text-dark'
                              }`}
                            >
                              {idea.title}
                            </span>
                            <StickerBadge stickerCode={idea.stickerCode} />
                            {idea.pinned && <span className="px-tag">고정</span>}
                            {idea.convertedTaskId && <span className="px-tag">태스크 전환됨</span>}
                          </span>
                          <span
                            className={`mt-0.5 block truncate text-xs ${
                              isSelected ? 'text-on-primary-soft' : 'text-sub'
                            }`}
                          >
                            {meta}
                          </span>
                        </span>
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* 오른쪽: 화면의 유일한 테두리 상자(.px-frame) — 읽기 전용 상세 */}
          <section aria-label="아이디어 상세" className="px-frame bg-card p-5 sm:p-6 min-h-[24rem] min-w-0">
            {!selectedIdea ? (
              <div className="flex min-h-[18rem] items-center justify-center text-center">
                <p className="text-sm text-sub">목록에서 아이디어를 골라 보세요.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 상단 메타 + 편집 버튼 */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dotted border-[color:var(--px-dot)]">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-sub">
                    <span className="inline-flex items-center gap-1 font-bold text-dark">
                      <PixelIcon name={getCategory(selectedIdea.category).icon} cat={getCategory(selectedIdea.category).icon} size={24} />
                      {getCategory(selectedIdea.category).label}
                    </span>
                    {selectedIdea.pinned && <span className="px-tag">고정</span>}
                    {selectedIdea.updatedAt && (
                      <span>수정 {formatDate(selectedIdea.updatedAt)}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalMode({ type: 'edit', idea: selectedIdea })}
                    className="px-tbtn text-sm"
                  >
                    편집
                  </button>
                </div>

                {/* 제목 + 스티커 슬롯, 바로 아래(8) 펼침 목록 — 태스크 수정 창과 같은 간격 */}
                <div>
                  <div className="flex items-center gap-4">
                    <h3 className="flex-1 min-w-0 break-words font-galmuri text-lg font-bold text-dark leading-snug">
                      {selectedIdea.title}
                    </h3>
                    <StickerSlot
                      ref={stickerSlotRef}
                      trayId={stickerTrayId}
                      current={selectedIdea.stickerCode}
                      open={stickerOpen}
                      onToggle={() => setStickerOpen((open) => !open)}
                      disabled={stickerSaving}
                    />
                  </div>
                  {stickerOpen && (
                    <div className="mt-2">
                      <StickerTray
                        id={stickerTrayId}
                        current={selectedIdea.stickerCode}
                        disabled={busy || stickerSaving}
                        onSelect={(code) => {
                          handleStickerSelect(selectedIdea, code)
                          closeStickerTray()
                        }}
                        onClose={closeStickerTray}
                      />
                    </div>
                  )}
                </div>

                {/* 상위 아이디어 링크 */}
                {parentIdea && (
                  <div className="flex items-center gap-1.5 text-xs text-sub">
                    <span>상위</span>
                    <button
                      type="button"
                      onClick={() => setSelectedId(parentIdea.ideaId)}
                      className="px-tbtn"
                    >
                      {parentIdea.title}
                    </button>
                  </div>
                )}

                {/* 마크다운 본문 */}
                <div className="min-h-[6rem] py-1">
                  {selectedIdea.content?.trim() ? (
                    <MarkdownView>{selectedIdea.content}</MarkdownView>
                  ) : (
                    <p className="text-sm text-sub">내용이 없어요.</p>
                  )}
                </div>

                {/* 하위 아이디어 */}
                <div className="px-dots pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <h4 className="font-galmuri text-sm font-bold text-dark">하위 아이디어</h4>
                      <span className="font-dungeon text-xs text-sub">{selectedChildren.length}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode({
                        type: 'new',
                        parentIdeaId: selectedIdea.ideaId,
                        category: selectedIdea.category || 'OTHER',
                      })}
                      className="px-tbtn"
                    >
                      + 하위 아이디어
                    </button>
                  </div>

                  {selectedChildren.length === 0 ? (
                    <p className="text-xs text-sub">연결된 하위 아이디어가 없어요.</p>
                  ) : (
                    <div className="border-t-2 border-dotted border-[color:var(--px-dot)]">
                      {selectedChildren.map((child) => {
                        const childCat = getCategory(child.category)
                        return (
                          <button
                            key={child.ideaId}
                            type="button"
                            onClick={() => setSelectedId(child.ideaId)}
                            className="flex min-h-[44px] w-full items-center gap-2.5 border-b-2 border-dotted border-[color:var(--px-dot)] px-1 py-2 text-left hover:bg-chip"
                          >
                            <PixelIcon name={childCat.icon} cat={childCat.icon} size={24} />
                            <span className="min-w-0 flex-1 line-clamp-2 break-keep [overflow-wrap:anywhere] font-galmuri text-sm font-bold text-dark">
                              {child.title}
                            </span>
                            {child.convertedTaskId && <span className="px-tag">태스크 전환됨</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* 하단 단일 동작 줄 (결정 1) */}
                <div className="px-dots pt-4 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {selectedIdea.convertedTaskId ? (
                      <span className="px-tag px-tag-soft">✓ 태스크 전환됨</span>
                    ) : (
                      <button
                        type="button"
                        onClick={convertToTask}
                        disabled={busy || !hasEnoughAi}
                        aria-busy={converting}
                        aria-label={converting ? undefined : '태스크로 전환, AI 1점 사용'}
                        className="px-btn-sec inline-flex items-center gap-2"
                      >
                        {converting ? (
                          <>
                            <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
                            전환 중
                          </>
                        ) : (
                          <>
                            태스크로 전환
                            <span aria-hidden="true" className="inline-flex items-center font-dungeon text-xs">
                              <PixelIcon name="energy-sm" size={16} />
                              1
                            </span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      disabled={busy || selectedChildCount > 0}
                      aria-describedby={selectedChildCount > 0 ? deleteReasonId : undefined}
                      className="px-btn-sec px-btn-sec-danger ml-auto"
                    >
                      삭제
                    </button>
                  </div>
                  {selectedChildCount > 0 && (
                    <p id={deleteReasonId} className="text-right text-xs text-sub">
                      하위 아이디어가 있으면 삭제할 수 없어요.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {modalMode && (
        <IdeaFormModal
          key={modalMode.type === 'edit' ? `edit-${modalMode.idea.ideaId}` : `new-${modalMode.parentIdeaId || 'root'}`}
          editingIdea={modalMode.type === 'edit' ? modalMode.idea : null}
          initialParentId={modalMode.type === 'new' ? modalMode.parentIdeaId : ''}
          initialCategory={modalMode.type === 'new' ? modalMode.category : 'OTHER'}
          ideas={ideas}
          accountKey={auth?.user?.email}
          onClose={() => setModalMode(null)}
          onSaved={(savedId, parentVal) => {
            guard.bump()
            setModalMode(null)
            if (parentVal) {
              setExpandedIds((prev) => new Set(prev).add(parentVal))
            }
            fetchIdeas(savedId)
          }}
          showToast={showToast}
        />
      )}

      {confirmingDelete && selectedIdea && (
        <ConfirmDialog
          title="아이디어 삭제"
          body="이 아이디어를 삭제할까요?"
          confirmLabel={busy ? '삭제 중...' : '삭제'}
          cancelLabel="취소"
          danger
          confirmDisabled={busy}
          cancelDisabled={busy}
          closeOnBackdrop={!busy}
          onConfirm={handleConfirmDelete}
          onCancel={() => !busy && setConfirmingDelete(false)}
        />
      )}
    </div>
  )
}
