import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useBlocker } from 'react-router-dom'
import api, { getApiErrorMessage } from '../services/api'
import useLiveRefresh, { createMutationGuard } from '../hooks/useLiveRefresh'
import { TASK_CATEGORIES, getCategory } from '../constants/categories'
import MarkdownEditor from '../components/MarkdownEditor'
import StickerPicker from '../components/StickerPicker'
import { dispatchAiUsed } from '../hooks/useAiUsage'
import { parseDate } from '../utils/dates'
import { STICKER_SPRITES } from '../shop/registry'
import { iconProps } from '../assets/icons'
import PixelIcon from '../components/common/PixelIcon'
import PixelMark from '../components/common/PixelMark'

const EMPTY_DETAIL = { title: '', content: '', category: 'OTHER', pinned: false, parentIdeaId: '' }
// 예전 덤프 입력칸이 원문을 남겨 둔 키. 칸이 없어졌으니 한 번 비운다.
const LEGACY_SCRATCH_KEY = 'dumpit:idea-scratch'

function formatDate(value) {
  const date = parseDate(value)
  if (!date || Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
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

/**
 * 상위 아이디어 선택 목록 정렬 — 최상위 아이디어를 먼저 묶고, 각 묶음 안에서 제목 오름차순.
 * 트리의 어디에 붙일지 고르는 화면이라 뼈대가 되는 최상위가 먼저 보여야 한다.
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
      className="h-4 w-4 flex-shrink-0 object-contain"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

function CategoryPills({ value, onChange, compact = false, iconOnly = false }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {TASK_CATEGORIES.map((category) => {
        const isSelected = value === category.value
        return (
          <div key={category.value} className={iconOnly ? 'relative group' : ''}>
            <button
              type="button"
              onClick={() => onChange(category.value)}
              aria-pressed={isSelected}
              className={`btn-refined !rounded-full font-bold ${
                iconOnly ? '!p-2' : compact ? '!px-2' : '!px-3'
              } ${isSelected ? 'btn-refined-selected' : ''}`}
            >
              {iconOnly ? (
                <img {...iconProps(category.icon, 14)} alt={category.label} className="w-3.5 h-3.5 object-contain" />
              ) : (
                <span className="inline-flex items-center gap-1">
                  <img {...iconProps(category.icon, 14)} alt="" className="w-3.5 h-3.5 object-contain" />
                  {category.label}
                </span>
              )}
            </button>
            {iconOnly && (
              <div className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded bg-chip px-1.5 py-0.5 text-[0.625rem] font-bold text-dark border border-line opacity-0 transition-opacity group-hover:opacity-100">
                {category.label}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function IdeaDumpPage() {
  const detailParentId = useId()
  const [ideas, setIdeas] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [expandedIds, setExpandedIds] = useState(() => new Set())
  const [detailForm, setDetailForm] = useState(EMPTY_DETAIL)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newCategory, setNewCategory] = useState('OTHER')
  const [newParentId, setNewParentId] = useState('')
  const [guard] = useState(createMutationGuard)

  const selectedIdea = useMemo(
    () => ideas.find((idea) => idea.ideaId === selectedId) || null,
    [ideas, selectedId]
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
    [ideas, selectedId]
  )

  const selectableParents = useMemo(
    () => sortParentCandidates(ideas.filter((idea) => idea.ideaId !== selectedId), ideas),
    [ideas, selectedId]
  )

  const isDirty = useMemo(() => {
    if (!selectedIdea) return false
    return (
      detailForm.title !== (selectedIdea.title || '') ||
      detailForm.content !== (selectedIdea.content || '') ||
      detailForm.category !== (selectedIdea.category || 'OTHER') ||
      detailForm.pinned !== Boolean(selectedIdea.pinned) ||
      (detailForm.parentIdeaId || '') !== (selectedIdea.parentIdeaId || '')
    )
  }, [detailForm, selectedIdea])

  const blocker = useBlocker(isDirty)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('저장하지 않은 변경사항이 있어요. 페이지를 이동할까요?')) {
      blocker.proceed()
    } else {
      blocker.reset()
    }
  }, [blocker])

  useEffect(() => {
    if (!isDirty) return
    const handler = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isDirty])

  const handleSelectIdea = (ideaId) => {
    if (isDirty && !window.confirm('저장하지 않은 변경사항이 있어요. 다른 아이디어로 이동할까요?')) return
    setSelectedId(ideaId)
  }

  const toggleExpanded = (ideaId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(ideaId)) next.delete(ideaId)
      else next.add(ideaId)
      return next
    })
  }

  const fetchIdeas = useCallback(() => {
    return api.get('/ideas')
      .then((res) => {
        setIdeas(res.data)
        setSelectedId((current) => current || res.data[0]?.ideaId || null)
      })
      .catch(() => setIdeas([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { fetchIdeas() }, [fetchIdeas])

  // 선택한 아이디어가 바뀌면 아래 효과가 detailForm을 서버 값으로 덮으므로, 수정 중(isDirty)에는 자동 갱신을 통째로 건너뛴다.
  const isDirtyRef = useRef(false)
  useEffect(() => { isDirtyRef.current = isDirty }, [isDirty])
  const refreshQuietly = useCallback(() => {
    if (isDirtyRef.current) return Promise.resolve()
    const token = guard.begin()
    return api.get('/ideas', { silent: true })
      .then((res) => {
        if (guard.isStale(token) || isDirtyRef.current || !Array.isArray(res.data)) return
        setIdeas(res.data)
        // 다른 기기에서 지운 아이디어를 가리키고 있으면 첫 항목으로 옮긴다
        setSelectedId((current) => (
          current && res.data.some((idea) => idea.ideaId === current) ? current : res.data[0]?.ideaId || null
        ))
      })
      .catch(() => {})
  }, [guard])
  useLiveRefresh(refreshQuietly)

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_SCRATCH_KEY)
    } catch { /* 저장소를 못 쓰는 환경에서는 비우기도 건너뛴다 */ }
  }, [])

  useEffect(() => {
    if (!selectedIdea) {
      setDetailForm(EMPTY_DETAIL)
      return
    }
    setDetailForm({
      title: selectedIdea.title || '',
      content: selectedIdea.content || '',
      category: selectedIdea.category || 'OTHER',
      pinned: Boolean(selectedIdea.pinned),
      parentIdeaId: selectedIdea.parentIdeaId || '',
    })
  }, [selectedIdea])

  const handleNewIdeaKeyDown = async (e) => {
    if (e.key !== 'Enter' || !newTitle.trim() || saving) return
    setSaving(true)
    setError(null)
    guard.bump()
    try {
      const res = await api.post('/ideas', {
        title: newTitle.trim(),
        content: newContent.trim(),
        category: newCategory,
        parentIdeaId: newParentId || null,
      })
      setNewTitle('')
      setNewContent('')
      setNewCategory('OTHER')
      setNewParentId('')
      setSelectedId(res.data.ideaId)
      fetchIdeas()
    } catch (err) {
      setError(getApiErrorMessage(err, '아이디어를 저장하지 못했어요.'))
    } finally {
      guard.bump()
      setSaving(false)
    }
  }

  const saveDetail = async () => {
    if (!selectedIdea || !detailForm.title.trim() || saving) return
    setSaving(true)
    setError(null)
    guard.bump()
    try {
      const res = await api.patch(`/ideas/${selectedIdea.ideaId}`, {
        title: detailForm.title.trim(),
        content: detailForm.content.trim(),
        category: detailForm.category,
        pinned: detailForm.pinned,
        parentIdeaId: detailForm.parentIdeaId || null,
      })
      setSelectedId(res.data.ideaId)
      fetchIdeas()
    } catch (err) {
      setError(getApiErrorMessage(err, '아이디어를 수정하지 못했어요.'))
    } finally {
      guard.bump()
      setSaving(false)
    }
  }

  const addChildIdea = async () => {
    if (!selectedIdea || saving) return
    setSaving(true)
    setError(null)
    guard.bump()
    try {
      const res = await api.post('/ideas', {
        title: '새 하위 아이디어',
        content: '',
        category: selectedIdea.category || 'OTHER',
        parentIdeaId: selectedIdea.ideaId,
      })
      setExpandedIds((prev) => new Set(prev).add(selectedIdea.ideaId))
      setSelectedId(res.data.ideaId)
      fetchIdeas()
    } catch (err) {
      setError(getApiErrorMessage(err, '하위 아이디어를 만들지 못했어요.'))
    } finally {
      guard.bump()
      setSaving(false)
    }
  }

  const convertToTask = async () => {
    if (!selectedIdea || selectedIdea.convertedTaskId || saving) return
    setSaving(true)
    setError(null)
    guard.bump()
    try {
      await api.post(`/ideas/${selectedIdea.ideaId}/convert-to-task`)
      dispatchAiUsed()
      fetchIdeas()
    } catch (err) {
      setError(getApiErrorMessage(err, '태스크로 전환하지 못했어요.'))
    } finally {
      guard.bump()
      setSaving(false)
    }
  }

  const handleStickerSelect = async (idea, code) => {
    setError(null)
    guard.bump()
    try {
      const res = await api.put(`/ideas/${idea.ideaId}/sticker`, { code })
      // 목록 재조회 대신 제자리 갱신 — updatedAt이 바뀌지 않으므로 순서도 그대로 유지된다.
      setIdeas((prev) =>
        prev.map((it) => (it.ideaId === idea.ideaId ? { ...it, stickerCode: res.data.stickerCode } : it))
      )
    } catch (err) {
      setError(getApiErrorMessage(err, '스티커를 변경하지 못했어요.'))
    } finally {
      guard.bump()
    }
  }

  const deleteSelected = async () => {
    if (!selectedIdea || !window.confirm('이 아이디어를 삭제할까요?')) return
    guard.bump()
    try {
      await api.delete(`/ideas/${selectedIdea.ideaId}`)
      setSelectedId(null)
      fetchIdeas()
    } catch (err) {
      setError(getApiErrorMessage(err, '아이디어를 삭제하지 못했어요.'))
    } finally {
      guard.bump()
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-refined-heading">아이디어</h1>
          <p className="mt-2 text-sm font-semibold text-sub">
            떠오른 생각을 아이디어로 남기고 트리로 이어 붙여요.
          </p>
        </div>
        <div className="surface-refined px-5 py-3">
          <p className="text-xs font-bold text-sub">저장한 아이디어</p>
          <p className="text-xl font-black text-primary">{ideas.length}</p>
        </div>
      </div>

      <div className="surface-refined space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b-2 border-dashed border-line pb-3">
          <h2 className="font-galmuri text-[15px] font-bold text-dark">새 아이디어</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-sub">
            여러 생각을 한꺼번에 적으려면
            <Link to="/brain-dump" className="inline-flex min-h-[max(44px,2.75rem)] items-center gap-1 font-galmuri text-[14px] font-bold text-primary">
              <PixelIcon name="dump" size={24} />
              브레인덤프에서 쏟아내기
              <PixelMark name="chevron" size={24} className="-rotate-90" />
            </Link>
          </p>
        </div>
        <div className="space-y-3">
          <input
            aria-label="제목"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={handleNewIdeaKeyDown}
            placeholder="제목"
            maxLength={200}
            className="input-refined font-bold"
          />
          <textarea
            aria-label="내용 (선택)"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={3}
            maxLength={5000}
            placeholder="내용 (선택)"
            className="input-refined resize-y"
          />
          <div className="border-t-2 border-line pt-3 flex flex-wrap items-center gap-2">
            <CategoryPills value={newCategory} onChange={setNewCategory} iconOnly />
            <select
              aria-label="상위 아이디어"
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
              className="input-refined max-w-[180px] text-sm font-bold"
            >
              <option value="">상위 아이디어 없음</option>
              {ideas.map((idea) => (
                <option key={idea.ideaId} value={idea.ideaId}>{idea.title}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleNewIdeaKeyDown({ key: 'Enter' })}
              disabled={!newTitle.trim() || saving}
              className="btn-refined btn-refined-primary ml-auto"
            >
              저장
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="surface-refined tone-overdue p-3" role="alert">
          <p className="text-sm font-bold text-primary">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(18rem,0.9fr)_minmax(0,1.1fr)] gap-6">
        <section className="space-y-3">
          <div className="surface-refined p-3">
            <input
              aria-label="검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="검색"
              className="input-refined"
            />
          </div>

          {loading ? (
            <div className="surface-refined px-5 py-12 text-center">
              <p className="font-bold text-sub">불러오는 중...</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="surface-refined px-5 py-12 text-center">
              <p className="font-extrabold text-dark">아이디어가 아직 없어요</p>
            </div>
          ) : (
            <div className="space-y-2">
              {rows.map(({ idea, depth, childCount, isExpanded }) => {
                const category = getCategory(idea.category)
                const isSelected = selectedId === idea.ideaId
                return (
                  <div
                    key={idea.ideaId}
                    className={`surface-refined flex items-start gap-2 border p-3 transition-colors ${
                      isSelected ? 'border-edge bg-chip' : 'border-line hover:bg-chip'
                    }`}
                    style={{ paddingLeft: `${12 + depth * 18}px` }}
                  >
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        toggleExpanded(idea.ideaId)
                      }}
                      disabled={childCount === 0}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? '하위 아이디어 접기' : '하위 아이디어 펼치기'}
                      className="btn-refined btn-refined-text !p-0 shrink-0 text-[0.625rem] leading-none disabled:invisible"
                    >
                      {isExpanded ? '▼' : '▶'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectIdea(idea.ideaId)}
                      className="min-h-[max(44px,2.75rem)] min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`rounded-full border px-2 py-0.5 text-[0.625rem] font-black ${category.color}`}>
                          {category.label}
                        </span>
                        {idea.pinned && <span className="text-[0.625rem] font-black text-primary">고정</span>}
                        {idea.convertedTaskId && <span className="text-[0.625rem] font-black text-primary">태스크 전환됨</span>}
                        {childCount > 0 && <span className="text-[0.625rem] font-black text-sub">하위 {childCount}</span>}
                      </div>
                      <div className="mt-1 flex min-w-0 items-center gap-1.5">
                        <p className="truncate font-galmuri galmuri-semibold text-sm text-dark">{idea.title}</p>
                        <StickerBadge stickerCode={idea.stickerCode} />
                      </div>
                    </button>
                    <StickerPicker
                      current={idea.stickerCode}
                      onSelect={(code) => handleStickerSelect(idea, code)}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="surface-refined min-h-[28rem] p-5">
          {!selectedIdea ? (
            <div className="h-full min-h-[20rem] flex items-center justify-center text-center">
              <div>
                <p className="font-extrabold text-dark">아이디어를 선택하세요</p>
                <p className="mt-2 text-xs font-semibold text-sub">목록에서 아이디어를 클릭하면 세부 내용을 편집할 수 있어요.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.625rem] font-bold text-sub">수정 {formatDate(selectedIdea.updatedAt)}</p>
                  <h3 className="mt-1 font-galmuri font-bold text-lg text-dark">아이디어 상세</h3>
                </div>
                <label className="flex min-h-[max(44px,2.75rem)] items-center gap-2 px-2 text-sm font-extrabold text-dark">
                  <input
                    type="checkbox"
                    checked={detailForm.pinned}
                    onChange={(e) => setDetailForm((prev) => ({ ...prev, pinned: e.target.checked }))}
                    className="w-4 h-4 accent-primary"
                  />
                  고정
                </label>
              </div>

              <input
                aria-label="아이디어 제목"
                value={detailForm.title}
                onChange={(e) => setDetailForm((prev) => ({ ...prev, title: e.target.value }))}
                maxLength={200}
                className="input-refined font-bold"
              />

              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs font-black text-sub">카테고리</p>
                  <CategoryPills
                    value={detailForm.category}
                    onChange={(category) => setDetailForm((prev) => ({ ...prev, category }))}
                    compact
                  />
                </div>
                <div>
                  <label htmlFor={detailParentId} className="mb-1 block text-xs font-black text-sub">상위 아이디어</label>
                  <select
                    id={detailParentId}
                    value={detailForm.parentIdeaId}
                    onChange={(e) => setDetailForm((prev) => ({ ...prev, parentIdeaId: e.target.value }))}
                    className="input-refined text-sm font-bold"
                  >
                    <option value="">상위 아이디어 없음</option>
                    {selectableParents.map((idea) => (
                      <option key={idea.ideaId} value={idea.ideaId}>{idea.title}</option>
                    ))}
                  </select>
                </div>
              </div>

              <MarkdownEditor
                key={selectedIdea.ideaId}
                value={detailForm.content}
                onChange={(content) => setDetailForm((prev) => ({ ...prev, content }))}
                maxLength={5000}
                rows={12}
                placeholder="이 아이디어의 세부 메모를 적어두세요. 마크다운 서식을 쓸 수 있어요."
                defaultMode={selectedIdea.content ? 'preview' : 'write'}
              />

              <div className="surface-refined border border-line p-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="font-galmuri font-bold text-sm text-dark">하위 아이디어</h4>
                  <span className="text-[0.625rem] font-black text-sub">{selectedChildren.length}개</span>
                </div>
                {selectedChildren.length === 0 ? (
                  <p className="mt-3 text-xs font-semibold text-sub">아직 연결된 하위 아이디어가 없어요.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {selectedChildren.map((child) => {
                      const category = getCategory(child.category)
                      return (
                        <button
                          key={child.ideaId}
                          type="button"
                          onClick={() => handleSelectIdea(child.ideaId)}
                          className="btn-refined !block w-full !font-sans text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full border px-2 py-0.5 text-[0.625rem] font-black ${category.color}`}>
                              {category.label}
                            </span>
                            {child.convertedTaskId && <span className="text-[0.625rem] font-black text-primary">태스크 전환됨</span>}
                          </div>
                          <p className="mt-1 truncate font-galmuri galmuri-semibold text-sm text-dark">{child.title}</p>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={saveDetail}
                  disabled={!detailForm.title.trim() || saving}
                  className="btn-refined btn-refined-primary"
                >
                  저장
                </button>
                <button
                  type="button"
                  onClick={addChildIdea}
                  disabled={saving}
                  className="btn-refined"
                >
                  하위 아이디어
                </button>
                <button
                  type="button"
                  onClick={convertToTask}
                  disabled={saving || Boolean(selectedIdea.convertedTaskId)}
                  className="btn-refined"
                >
                  {selectedIdea.convertedTaskId ? '태스크 전환됨' : '태스크로 전환'}
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  disabled={saving || childCounts.get(selectedIdea.ideaId) > 0}
                  className="btn-refined btn-refined-danger"
                >
                  삭제
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
