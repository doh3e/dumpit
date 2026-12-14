import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import api, { getApiErrorMessage, isErrorToasted } from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { useAuth } from '../hooks/useAuth'
import useDraftGuard from '../hooks/useDraftGuard'
import MarkdownRenderer from '../components/MarkdownRenderer'
import Dialog from '../components/Dialog'
import ConfirmDialog from '../components/common/ConfirmDialog'
import TabStrip from '../components/common/TabStrip'
import { PixelCheckbox } from '../components/common/PixelCheckbox'
import { DraftRestoredStrip, PixelDateTimeSplit } from '../components/common/PixelControls'
import PixelMark from '../components/common/PixelMark'

const INQUIRY_STATUS = {
  PENDING: { label: '대기 중', kind: 'inv' },
  REPLIED: { label: '답변 완료', kind: 'tag' },
  CLOSED: { label: '종료', kind: 'sub' },
}

const USER_STATUS_LABEL = {
  ACTIVE: '활성',
  BANNED: '밴',
  WITHDRAWN: '탈퇴',
}

const NOTICE_STATUS_LABEL = {
  PUBLISHED: '게시',
  DRAFT: '초안',
  ARCHIVED: '보관',
}

const NOTICE_STATUS_TABS = [
  { id: 'PUBLISHED', label: '게시' },
  { id: 'DRAFT', label: '초안' },
  { id: 'ARCHIVED', label: '보관' },
]

const USER_SORT_OPTIONS = [
  ['createdAtDesc', '최근 가입순'],
  ['createdAtAsc', '오래된 가입순'],
  ['emailAsc', '이메일순'],
  ['coinDesc', '코인 많은순'],
  ['aiRemainingAsc', 'AI 잔여 적은순'],
]

const MARKDOWN_TOOLS = [
  { label: 'H2', title: '소제목', before: '## ', after: '', fallback: '제목' },
  { label: 'B', title: '굵게', before: '**', after: '**', fallback: '굵은 글씨' },
  { label: 'I', title: '기울임', before: '*', after: '*', fallback: '기울임' },
  { label: '•', title: '목록', before: '- ', after: '', fallback: '목록 항목' },
  { label: '>', title: '인용', before: '> ', after: '', fallback: '인용문' },
  { label: '`', title: '코드', before: '`', after: '`', fallback: '코드' },
  { label: 'Link', title: '링크', before: '[', after: '](https://)', fallback: '링크 텍스트' },
]

function toLocalInputValue(value) {
  const date = value
    ? Array.isArray(value)
      ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0)
      : new Date(value)
    : new Date()
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function formatDate(value) {
  if (!value) return '-'
  const date = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0, value[5] || 0)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')
  return `${yy}.${mm}.${dd} ${hh}:${mi}`
}

function toTimestamp(value) {
  if (!value) return 0
  const date = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0, value[5] || 0)
    : new Date(value)
  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

function InquiryStatusBadge({ status }) {
  const info = INQUIRY_STATUS[status] ?? INQUIRY_STATUS.PENDING
  if (info.kind === 'inv') {
    return <span className="px-tag px-tag-inv">{info.label}</span>
  }
  if (info.kind === 'tag') {
    return <span className="px-tag">{info.label}</span>
  }
  return <span className="text-xs text-sub">{info.label}</span>
}

function UserStatusCell({ user }) {
  if (user.status === 'BANNED') {
    return <span className="px-tag px-tag-inv">밴</span>
  }
  if (user.isAdmin) {
    return <span className="px-tag">관리자</span>
  }
  return (
    <span className={`text-xs font-bold ${user.status === 'WITHDRAWN' ? 'text-sub' : 'text-dark'}`}>
      {USER_STATUS_LABEL[user.status] || user.status}
    </span>
  )
}

function StatRow({ items }) {
  return (
    <div className="px-dots border-b-2 border-dotted border-[color:var(--px-dot)] py-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map(({ label, value, unit }) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-sub">{label}</dt>
            <dd className="mt-0.5 text-base font-bold text-dark">
              <span className="font-dungeon font-normal">
                {typeof value === 'number' ? value.toLocaleString('ko-KR') : value}
              </span>
              {unit && value !== '-' && <span className="ml-0.5 text-xs font-normal">{unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function ListSkeleton({ rows = 4 }) {
  return (
    <div>
      <p role="status" className="mb-2 font-dungeon text-xs text-sub">불러오는 중</p>
      <div aria-hidden="true" className="px-dots">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={`flex items-center justify-between gap-4 py-3.5 ${i > 0 ? 'px-dots' : ''}`}>
            <div className="flex-1 space-y-2">
              <span className="block h-4 w-2/3 bg-chip" />
              <span className="block h-3 w-1/3 bg-chip" />
            </div>
            <span className="block h-4 w-16 shrink-0 bg-chip" />
          </div>
        ))}
      </div>
    </div>
  )
}

function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="px-dots py-14 text-center">
      <p className="font-galmuri text-base font-bold text-dark">{message}</p>
      <p className="mt-1.5 text-sm text-sub">연결을 확인한 뒤 다시 시도해 주세요.</p>
      <button type="button" onClick={onRetry} className="px-tbtn mt-3">
        다시 시도
      </button>
    </div>
  )
}

function UserManageModal({ user, accountKey, working, onClose, onUserUpdated, onRefreshUsers }) {
  const banReasonId = useId()
  const coinAmountId = useId()
  const coinReasonId = useId()
  const initialBanReason = user.banReason || ''

  const [banReasonInput, setBanReasonInput] = useState(initialBanReason)
  const [coinAmountInput, setCoinAmountInput] = useState('')
  const [coinReasonInput, setCoinReasonInput] = useState('')
  const [coinError, setCoinError] = useState('')
  const [pendingAction, setPendingAction] = useState(null) // null | { type: 'coin', amount } | { type: 'ban' } | { type: 'unban' }
  const [submitting, setSubmitting] = useState(false)

  const cannotBan = Boolean(user.isAdmin || user.status === 'WITHDRAWN')
  const busy = working || submitting

  const draftValues = useMemo(
    () => ({ banReason: banReasonInput, coinAmount: coinAmountInput, coinReason: coinReasonInput }),
    [banReasonInput, coinAmountInput, coinReasonInput],
  )
  const isDirty = (
    banReasonInput !== initialBanReason
    || Boolean(coinAmountInput.trim())
    || Boolean(coinReasonInput.trim())
  )

  const draftGuard = useDraftGuard({
    accountKey,
    formKey: `admin:user:${user.userId}`,
    values: draftValues,
    dirty: isDirty,
    onRestore: (saved) => {
      if (typeof saved?.banReason === 'string') setBanReasonInput(saved.banReason)
      if (typeof saved?.coinAmount === 'string') setCoinAmountInput(saved.coinAmount)
      if (typeof saved?.coinReason === 'string') setCoinReasonInput(saved.coinReason)
    },
    onDiscard: () => {
      setBanReasonInput(initialBanReason)
      setCoinAmountInput('')
      setCoinReasonInput('')
      setCoinError('')
    },
    onClose,
  })

  const requestGrantCoins = () => {
    const amount = Number(coinAmountInput)
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000) {
      setCoinError('지급 코인은 1~10,000 사이 정수로 입력해 주세요.')
      return
    }
    setCoinError('')
    setPendingAction({ type: 'coin', amount })
  }

  const executePendingAction = async () => {
    if (!pendingAction) return
    const action = pendingAction
    setPendingAction(null)
    setSubmitting(true)
    try {
      if (action.type === 'coin') {
        const res = await api.post(`/admin/users/${user.userId}/coins`, {
          amount: action.amount,
          reason: coinReasonInput.trim() || null,
        })
        setCoinAmountInput('')
        setCoinReasonInput('')
        setCoinError('')
        draftGuard.clearSavedDraft()
        onUserUpdated(res.data)
        onRefreshUsers()
        notifyToast(`${action.amount.toLocaleString('ko-KR')}코인을 지급했어요.`, 'success')
      } else if (action.type === 'ban') {
        await api.patch(`/admin/users/${user.userId}/ban`, { reason: banReasonInput.trim() })
        draftGuard.clearSavedDraft()
        onRefreshUsers()
        notifyToast('회원을 밴 처리했어요.', 'success')
        onClose()
      } else if (action.type === 'unban') {
        await api.patch(`/admin/users/${user.userId}/unban`)
        draftGuard.clearSavedDraft()
        onRefreshUsers()
        notifyToast('회원 밴을 해제했어요.', 'success')
        onClose()
      }
    } catch (err) {
      const fallback = action.type === 'coin'
        ? '코인 지급에 실패했어요.'
        : action.type === 'ban'
          ? '밴 처리에 실패했어요.'
          : '밴 해제에 실패했어요.'
      const msg = getApiErrorMessage(err, fallback)
      if (!isErrorToasted?.(err)) notifyToast(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const statItems = [
    { label: '보유 코인', value: user.coinBalance ?? 0 },
    { label: '오늘 AI 잔여', value: user.aiUsage ? `${user.aiUsage.remaining}/${user.aiUsage.limit}` : '-' },
    { label: '할 일', value: user.activity?.taskCount ?? 0 },
    { label: '루틴', value: user.activity?.routineCount ?? 0 },
    { label: '아이디어', value: user.activity?.ideaCount ?? 0 },
    { label: '브레인덤프', value: user.activity?.brainDumpCount ?? 0 },
  ]

  return (
    <>
      <Dialog
        onClose={draftGuard.requestClose}
        title="회원 관리"
        variant="pixel"
        className="w-full max-w-xl"
      >
        {draftGuard.restored && (
          <DraftRestoredStrip onDiscard={draftGuard.discardDraft} />
        )}

        <div className="mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-galmuri text-base font-bold text-dark">
              {user.nickname || '이름 없음'}
            </h3>
            <UserStatusCell user={user} />
          </div>
          <p className="mt-1 truncate text-xs text-sub">{user.email}</p>
        </div>

        <StatRow items={statItems} />

        <div className="mt-5 space-y-5">
          {user.status === 'ACTIVE' && (
            <div>
              <p className="mb-2 text-xs font-bold text-sub">이벤트 코인 지급</p>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
                <input
                  id={coinAmountId}
                  type="number"
                  aria-label="지급량"
                  min={1}
                  max={10000}
                  value={coinAmountInput}
                  onChange={(e) => {
                    setCoinAmountInput(e.target.value)
                    if (coinError) setCoinError('')
                  }}
                  aria-invalid={coinError ? 'true' : undefined}
                  placeholder="지급량"
                  className="px-field px-field-num !w-full"
                />
                <input
                  id={coinReasonId}
                  aria-label="지급 사유 (운영 기록용, 선택)"
                  value={coinReasonInput}
                  onChange={(e) => setCoinReasonInput(e.target.value)}
                  maxLength={200}
                  placeholder="지급 사유 (운영 기록용, 선택)"
                  className="px-field min-w-0"
                />
                <button
                  type="button"
                  onClick={requestGrantCoins}
                  disabled={busy || !coinAmountInput}
                  className="px-btn-sec !min-h-[40px] !px-4 text-sm"
                >
                  {busy ? '처리 중...' : '지급'}
                </button>
              </div>
              {coinError && (
                <p role="alert" className="px-field-err">{coinError}</p>
              )}
            </div>
          )}

          {user.status === 'BANNED' ? (
            <div>
              {user.banReason && (
                <div className="bg-chip px-3.5 py-3">
                  <p className="text-xs font-bold text-sub">밴 사유</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-dark">{user.banReason}</p>
                </div>
              )}
              <div className="px-dlg-foot">
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'unban' })}
                  disabled={busy}
                  className="px-btn"
                >
                  {busy ? '처리 중...' : '밴 해제'}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor={banReasonId} className="mb-1 block text-xs font-bold text-sub">
                밴 사유
              </label>
              <textarea
                id={banReasonId}
                value={banReasonInput}
                onChange={(e) => setBanReasonInput(e.target.value)}
                rows={4}
                maxLength={500}
                disabled={cannotBan}
                placeholder="운영 메모로 남길 사유를 입력해 주세요."
                className="px-field px-field-area"
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-xs text-sub">
                  {user.isAdmin
                    ? '관리자 계정은 밴할 수 없어요.'
                    : user.status === 'WITHDRAWN'
                      ? '탈퇴한 계정은 밴할 수 없어요.'
                      : ''}
                </span>
                <span className="font-dungeon text-xs text-sub">
                  {banReasonInput.length} / 500
                </span>
              </div>

              <div className="px-dlg-foot">
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'ban' })}
                  disabled={busy || cannotBan}
                  className="px-btn-danger"
                >
                  {busy ? '처리 중...' : '밴 적용'}
                </button>
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {draftGuard.confirmingClose && <ConfirmDialog {...draftGuard.guardDialogProps} />}

      {pendingAction?.type === 'coin' && (
        <ConfirmDialog
          title="코인 지급"
          body={`${user.email} 회원에게 ${pendingAction.amount.toLocaleString('ko-KR')}코인을 지급할까요?`}
          confirmLabel="지급"
          onConfirm={executePendingAction}
          onCancel={() => setPendingAction(null)}
        />
      )}

      {pendingAction?.type === 'unban' && (
        <ConfirmDialog
          title="밴 해제"
          body={`${user.email} 회원의 밴을 해제할까요?`}
          confirmLabel="밴 해제"
          onConfirm={executePendingAction}
          onCancel={() => setPendingAction(null)}
        />
      )}

      {pendingAction?.type === 'ban' && (
        <ConfirmDialog
          title="회원 밴"
          danger
          confirmLabel="밴 적용"
          onConfirm={executePendingAction}
          onCancel={() => setPendingAction(null)}
        >
          <p className="text-[0.9375rem] leading-relaxed text-dark">
            {user.email} 회원을 밴할까요?
          </p>
          {banReasonInput.trim() && (
            <p className="mt-3 bg-chip px-3 py-2 text-xs text-dark whitespace-pre-wrap">
              사유: {banReasonInput.trim()}
            </p>
          )}
        </ConfirmDialog>
      )}
    </>
  )
}

function NoticeEditorModal({ editingNotice, accountKey, onClose, onSaved }) {
  const titleId = useId()
  const contentId = useId()
  const editorRef = useRef(null)

  const initialForm = useMemo(() => {
    if (editingNotice) {
      return {
        title: editingNotice.title || '',
        content: editingNotice.content || '',
        publishAt: toLocalInputValue(editingNotice.publishAt),
        status: editingNotice.status || 'PUBLISHED',
        pinned: Boolean(editingNotice.pinned),
        popup: Boolean(editingNotice.popup),
      }
    }
    return {
      title: '',
      content: '',
      publishAt: toLocalInputValue(),
      status: 'PUBLISHED',
      pinned: false,
      popup: false,
    }
  }, [editingNotice])

  const [form, setForm] = useState(initialForm)
  const [saving, setSaving] = useState(false)

  const isDirty = editingNotice
    ? (
        form.title !== initialForm.title
        || form.content !== initialForm.content
        || form.publishAt !== initialForm.publishAt
        || form.status !== initialForm.status
        || form.pinned !== initialForm.pinned
        || form.popup !== initialForm.popup
      )
    : Boolean(form.title.trim() || form.content.trim())

  const draftGuard = useDraftGuard({
    accountKey,
    formKey: editingNotice ? `admin:notice:${editingNotice.noticeId}` : 'admin:notice:new',
    values: form,
    dirty: isDirty,
    onRestore: (saved) => {
      if (saved && typeof saved === 'object') {
        setForm((prev) => ({
          ...prev,
          ...saved,
        }))
      }
    },
    onDiscard: () => {
      setForm(initialForm)
    },
    onClose,
  })

  const insertMarkdown = ({ before, after, fallback }) => {
    const editor = editorRef.current
    const value = form.content
    const start = editor?.selectionStart ?? value.length
    const end = editor?.selectionEnd ?? value.length
    const selectedText = value.slice(start, end) || fallback
    const next = `${value.slice(0, start)}${before}${selectedText}${after}${value.slice(end)}`
    const cursor = start + before.length + selectedText.length + after.length
    setForm((prev) => ({ ...prev, content: next }))
    window.requestAnimationFrame(() => {
      editorRef.current?.focus()
      editorRef.current?.setSelectionRange(cursor, cursor)
    })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.title.trim() || !form.content.trim()) return
    setSaving(true)
    const payload = {
      title: form.title.trim(),
      content: form.content.trim(),
      // datetime-local 값(KST 벽시계)을 변환 없이 그대로 전송 — 백엔드 LocalDateTime과 동일 기준
      publishAt: form.publishAt
        ? (form.publishAt.length === 16 ? `${form.publishAt}:00` : form.publishAt)
        : null,
      status: form.status,
      pinned: form.pinned,
      popup: form.popup,
    }
    try {
      if (editingNotice) await api.patch(`/admin/notices/${editingNotice.noticeId}`, payload)
      else await api.post('/admin/notices', payload)
      draftGuard.clearSavedDraft()
      notifyToast(editingNotice ? '공지를 수정했어요.' : '공지를 저장했어요.', 'success')
      onSaved()
    } catch (err) {
      const msg = getApiErrorMessage(err, '공지 저장에 실패했어요.')
      if (!isErrorToasted?.(err)) notifyToast(msg, 'error')
    } finally {
      setSaving(false)
    }
  }

  const showPushWarning = !editingNotice && form.status === 'PUBLISHED'

  return (
    <>
      <Dialog
        onClose={draftGuard.requestClose}
        title={editingNotice ? '공지 수정' : '새 공지'}
        variant="pixel"
        className="w-full max-w-[900px]"
      >
        {draftGuard.restored && (
          <DraftRestoredStrip onDiscard={draftGuard.discardDraft} />
        )}

        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <div>
                <label htmlFor={titleId} className="mb-1 block text-xs font-bold text-sub">
                  제목
                </label>
                <input
                  id={titleId}
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  maxLength={200}
                  className="px-field"
                  placeholder="공지 제목"
                  required
                />
              </div>

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={contentId} className="text-xs font-bold text-sub">
                    내용
                  </label>
                  <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="마크다운 도구">
                    {MARKDOWN_TOOLS.map((tool) => (
                      <button
                        key={tool.label}
                        type="button"
                        title={tool.title}
                        aria-label={tool.title}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insertMarkdown(tool)}
                        className="px-tool-btn"
                      >
                        {tool.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  id={contentId}
                  ref={editorRef}
                  value={form.content}
                  onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
                  rows={10}
                  maxLength={5000}
                  className="px-field px-field-area"
                  placeholder={'## 업데이트 안내\n- 새 기능\n- 수정 사항\n\n**중요한 내용**을 강조할 수 있어요.'}
                  required
                />
                <p className="mt-1 text-right font-dungeon text-xs text-sub">
                  {form.content.length.toLocaleString('ko-KR')} / 5,000
                </p>
              </div>
            </div>

            <div className="min-w-0 space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-bold text-sub">미리보기</p>
                <div className="px-dots border-b-2 border-dotted border-[color:var(--px-dot)] min-h-[150px] max-h-[220px] overflow-y-auto py-3">
                  {form.content.trim() ? (
                    <MarkdownRenderer content={form.content} />
                  ) : (
                    <p className="text-xs text-sub">작성한 내용이 여기에 표시돼요.</p>
                  )}
                </div>
              </div>

              <PixelDateTimeSplit
                value={form.publishAt}
                onChange={(next) => setForm((prev) => ({ ...prev, publishAt: next }))}
                dateLabel="게시 날짜"
                timeLabel="게시 시각"
                defaultTimeWhenEmpty="09:00"
              />

              <div>
                <p className="mb-1 text-xs font-bold text-sub">상태</p>
                <TabStrip
                  tabs={NOTICE_STATUS_TABS}
                  value={form.status}
                  onChange={(next) => setForm((prev) => ({ ...prev, status: next }))}
                  label="공지 상태"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <div className="flex items-center gap-2.5">
                  <PixelCheckbox
                    checked={form.pinned}
                    onChange={(checked) => setForm((prev) => ({ ...prev, pinned: checked }))}
                    label="상단 고정"
                  />
                  <span className="text-sm text-dark">상단 고정</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <PixelCheckbox
                    checked={form.popup}
                    onChange={(checked) => setForm((prev) => ({ ...prev, popup: checked }))}
                    label="팝업 노출"
                  />
                  <span className="text-sm text-dark">팝업 노출</span>
                </div>
              </div>

              {showPushWarning && (
                <p className="text-xs text-sub">
                  게시 상태로 저장하면 등록된 앱 기기에 새 공지 푸시 알림이 발송돼요.
                </p>
              )}
            </div>
          </div>

          <div className="px-dlg-foot">
            <span className="flex-1" />
            <button
              type="submit"
              disabled={saving || !form.title.trim() || !form.content.trim()}
              className="px-btn"
            >
              {saving ? '저장 중...' : editingNotice ? '수정 저장' : '공지 저장'}
            </button>
          </div>
        </form>
      </Dialog>

      {draftGuard.confirmingClose && <ConfirmDialog {...draftGuard.guardDialogProps} />}
    </>
  )
}

export default function AdminPage() {
  const { user: authUser } = useAuth()
  const accountKey = authUser?.email || (authUser?.userId != null ? String(authUser.userId) : 'admin')
  const replyId = useId()
  const userSearchId = useId()
  const userSortId = useId()

  const [tab, setTab] = useState('inquiries')
  const [inquiries, setInquiries] = useState([])
  const [users, setUsers] = useState([])
  const [todayStats, setTodayStats] = useState(null)
  const [notices, setNotices] = useState([])

  const [loadingInquiries, setLoadingInquiries] = useState(true)
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [loadingNotices, setLoadingNotices] = useState(true)
  const [inquiriesFailed, setInquiriesFailed] = useState(false)
  const [usersFailed, setUsersFailed] = useState(false)
  const [noticesFailed, setNoticesFailed] = useState(false)

  const [selectedInquiry, setSelectedInquiry] = useState(null)
  const [reply, setReply] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const pendingLeaveRef = useRef(null)

  const [managingUser, setManagingUser] = useState(null)
  const [userSearch, setUserSearch] = useState('')
  const [userStatusFilter, setUserStatusFilter] = useState('ALL')
  const [userSort, setUserSort] = useState('createdAtDesc')

  const [noticeModal, setNoticeModal] = useState(null) // null | { mode: 'new' } | { mode: 'edit', notice }
  const [archivingNotice, setArchivingNotice] = useState(null)

  const fetchInquiries = useCallback(() => {
    setLoadingInquiries(true)
    setInquiriesFailed(false)
    api.get('/admin/inquiries')
      .then((res) => setInquiries(Array.isArray(res.data) ? res.data : []))
      .catch(() => setInquiriesFailed(true))
      .finally(() => setLoadingInquiries(false))
  }, [])

  const fetchUsers = useCallback(() => {
    setLoadingUsers(true)
    setUsersFailed(false)
    api.get('/admin/users')
      .then((res) => setUsers(Array.isArray(res.data) ? res.data : []))
      .catch(() => setUsersFailed(true))
      .finally(() => setLoadingUsers(false))
  }, [])

  const fetchTodayStats = useCallback(() => {
    api.get('/admin/stats/today')
      .then((res) => setTodayStats(res.data))
      .catch(() => setTodayStats(null))
  }, [])

  const fetchNotices = useCallback(() => {
    setLoadingNotices(true)
    setNoticesFailed(false)
    api.get('/admin/notices')
      .then((res) => setNotices(Array.isArray(res.data) ? res.data : []))
      .catch(() => setNoticesFailed(true))
      .finally(() => setLoadingNotices(false))
  }, [])

  useEffect(() => {
    fetchInquiries()
    fetchUsers()
    fetchTodayStats()
    fetchNotices()
  }, [fetchInquiries, fetchUsers, fetchTodayStats, fetchNotices])

  const initialReply = selectedInquiry?.adminReply || ''
  const replyValues = useMemo(() => ({ reply }), [reply])
  const isReplyDirty = Boolean(
    selectedInquiry
    && reply !== initialReply
    && (initialReply ? true : Boolean(reply.trim())),
  )

  const replyDraftGuard = useDraftGuard({
    accountKey,
    formKey: selectedInquiry ? `admin:inquiry:${selectedInquiry.inquiryId}` : '',
    values: replyValues,
    dirty: isReplyDirty,
    enabled: Boolean(selectedInquiry),
    onRestore: (saved) => {
      if (typeof saved?.reply === 'string') setReply(saved.reply)
    },
    onDiscard: () => {
      setReply(initialReply)
    },
    onClose: () => {
      const next = pendingLeaveRef.current
      pendingLeaveRef.current = null
      if (next) next()
      else {
        setSelectedInquiry(null)
        setReply('')
      }
    },
  })

  const runWithReplyGuard = (action) => {
    if (selectedInquiry && isReplyDirty) {
      pendingLeaveRef.current = action
      replyDraftGuard.requestClose()
      return
    }
    action()
  }

  const handleSelectInquiry = (inquiry) => {
    if (selectedInquiry?.inquiryId === inquiry.inquiryId) return
    runWithReplyGuard(() => {
      setSelectedInquiry(inquiry)
      setReply(inquiry.adminReply || '')
    })
  }

  const handleCloseInquiry = () => {
    runWithReplyGuard(() => {
      setSelectedInquiry(null)
      setReply('')
    })
  }

  const handleSwitchTab = (nextTab) => {
    if (nextTab === tab) return
    if (tab === 'inquiries') {
      runWithReplyGuard(() => setTab(nextTab))
      return
    }
    setTab(nextTab)
  }

  const handleSendReply = async () => {
    if (!reply.trim() || !selectedInquiry) return
    setSendingReply(true)
    try {
      await api.patch(`/admin/inquiries/${selectedInquiry.inquiryId}/reply`, { reply: reply.trim() })
      replyDraftGuard.clearSavedDraft()
      notifyToast('답변을 보냈어요.', 'success')
      setSelectedInquiry(null)
      setReply('')
      fetchInquiries()
    } catch (err) {
      const msg = getApiErrorMessage(err, '답변 전송에 실패했어요.')
      if (!isErrorToasted?.(err)) notifyToast(msg, 'error')
    } finally {
      setSendingReply(false)
    }
  }

  const confirmArchiveNotice = async () => {
    if (!archivingNotice) return
    const target = archivingNotice
    setArchivingNotice(null)
    try {
      await api.delete(`/admin/notices/${target.noticeId}`)
      notifyToast('공지를 보관했어요.', 'success')
      fetchNotices()
    } catch (err) {
      const msg = getApiErrorMessage(err, '공지 보관에 실패했어요.')
      if (!isErrorToasted?.(err)) notifyToast(msg, 'error')
    }
  }

  const pendingCount = useMemo(
    () => inquiries.filter((inquiry) => inquiry.status === 'PENDING').length,
    [inquiries],
  )

  const userStats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === 'ACTIVE').length,
    banned: users.filter((u) => u.status === 'BANNED').length,
    withdrawn: users.filter((u) => u.status === 'WITHDRAWN').length,
    admin: users.filter((u) => u.isAdmin).length,
  }), [users])

  const noticeStats = useMemo(() => ({
    published: notices.filter((n) => n.status === 'PUBLISHED').length,
    draft: notices.filter((n) => n.status === 'DRAFT').length,
    archived: notices.filter((n) => n.status === 'ARCHIVED').length,
  }), [notices])

  const visibleUsers = useMemo(() => {
    const keyword = userSearch.trim().toLowerCase()
    return users
      .filter((u) => {
        const matchesStatus = userStatusFilter === 'ALL'
          || (userStatusFilter === 'ADMIN' ? u.isAdmin : u.status === userStatusFilter)
        const matchesKeyword = !keyword
          || [u.email, u.nickname, u.banReason].some((value) => (value || '').toLowerCase().includes(keyword))
        return matchesStatus && matchesKeyword
      })
      .sort((a, b) => {
        if (userSort === 'createdAtAsc') return toTimestamp(a.createdAt) - toTimestamp(b.createdAt)
        if (userSort === 'emailAsc') return (a.email || '').localeCompare(b.email || '')
        if (userSort === 'coinDesc') return (b.coinBalance || 0) - (a.coinBalance || 0)
        if (userSort === 'aiRemainingAsc') return (a.aiUsage?.remaining ?? 0) - (b.aiUsage?.remaining ?? 0)
        return toTimestamp(b.createdAt) - toTimestamp(a.createdAt)
      })
  }, [users, userSearch, userStatusFilter, userSort])

  const todayStatItems = [
    { label: '오늘 가입', value: todayStats?.joinedUsers ?? '-' },
    { label: '오늘 할 일', value: todayStats?.createdTasks ?? '-' },
    { label: '오늘 루틴', value: todayStats?.createdRoutines ?? '-' },
    { label: '브레인덤프', value: todayStats?.brainDumps ?? '-' },
    { label: 'AI 호출 로그', value: todayStats?.aiUsageLogs ?? '-' },
    { label: 'AI 사용량', value: todayStats?.aiUsed ?? '-', unit: '점' },
  ]

  const mainTabs = [
    { id: 'inquiries', label: `문의 ${inquiries.length} · 대기 ${pendingCount}` },
    { id: 'users', label: `회원 ${users.length.toLocaleString('ko-KR')}` },
    { id: 'notices', label: `공지 ${notices.length}` },
  ]

  const userFilterTabs = [
    { id: 'ALL', label: `전체 ${userStats.total}` },
    { id: 'ACTIVE', label: `활성 ${userStats.active}` },
    { id: 'BANNED', label: `밴 ${userStats.banned}` },
    { id: 'WITHDRAWN', label: `탈퇴 ${userStats.withdrawn}` },
    { id: 'ADMIN', label: `관리자 ${userStats.admin}` },
  ]

  return (
    <div className="space-y-5">
      <h1 className="sr-only">관리자</h1>

      <StatRow items={todayStatItems} />

      <TabStrip
        tabs={mainTabs}
        value={tab}
        onChange={handleSwitchTab}
        label="관리자 메뉴"
      />

      {tab === 'inquiries' && (
        loadingInquiries ? (
          <ListSkeleton rows={4} />
        ) : inquiriesFailed ? (
          <ErrorState message="문의를 불러오지 못했어요." onRetry={fetchInquiries} />
        ) : inquiries.length === 0 ? (
          <div className="px-dots py-14 text-center">
            <p className="font-galmuri text-base font-bold text-dark">접수된 문의가 없어요.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
            <section aria-label="문의 목록" className="min-w-0">
              <div className="max-h-[640px] overflow-y-auto px-dots">
                {inquiries.map((inquiry, idx) => {
                  const isSelected = selectedInquiry?.inquiryId === inquiry.inquiryId
                  return (
                    <div key={inquiry.inquiryId} className={idx > 0 ? 'px-dots' : ''}>
                      <button
                        type="button"
                        onClick={() => handleSelectInquiry(inquiry)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`flex min-h-[44px] w-full min-w-0 items-start justify-between gap-3 px-3 py-3 text-left transition-colors ${
                          isSelected
                            ? 'bg-primary-soft text-on-primary-soft font-bold'
                            : 'text-dark hover:bg-chip'
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-galmuri text-sm leading-snug">
                            {inquiry.subject}
                          </span>
                          <span className={`mt-0.5 block truncate text-xs font-normal ${
                            isSelected ? 'text-on-primary-soft/90' : 'text-sub'
                          }`}>
                            {inquiry.userEmail}
                          </span>
                          <span className={`mt-0.5 block font-dungeon text-xs font-normal ${
                            isSelected ? 'text-on-primary-soft/90' : 'text-sub'
                          }`}>
                            {formatDate(inquiry.createdAt)}
                          </span>
                        </span>
                        <span className="shrink-0 pt-0.5">
                          <InquiryStatusBadge status={inquiry.status} />
                        </span>
                      </button>
                    </div>
                  )
                })}
              </div>
            </section>

            <section aria-label="문의 상세" className="px-frame min-w-0 bg-card p-5">
              {!selectedInquiry ? (
                <div className="py-12 text-center">
                  <p className="text-sm text-sub">왼쪽에서 문의를 선택해 주세요.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-galmuri text-base font-bold text-dark break-words">
                          {selectedInquiry.subject}
                        </h2>
                        <InquiryStatusBadge status={selectedInquiry.status} />
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-sub">
                        <a href={`mailto:${selectedInquiry.userEmail}`} className="text-primary underline">
                          {selectedInquiry.userEmail}
                        </a>
                        <span aria-hidden="true">·</span>
                        <span className="font-dungeon">{formatDate(selectedInquiry.createdAt)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseInquiry}
                      aria-label="상세 닫기"
                      className="inline-grid h-10 w-10 shrink-0 place-items-center text-dark hover:bg-chip"
                    >
                      <PixelMark name="close" size={12} />
                    </button>
                  </div>

                  <div className="px-dots pt-4">
                    <p className="mb-1.5 text-xs font-bold text-sub">문의 내용</p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-dark">
                      {selectedInquiry.message}
                    </pre>
                  </div>

                  {selectedInquiry.status === 'REPLIED' && selectedInquiry.adminReply && (
                    <div className="px-dots pt-4">
                      <p className="mb-1.5 text-xs font-bold text-sub">
                        이전 답변 ({formatDate(selectedInquiry.repliedAt)})
                      </p>
                      <pre className="bg-chip px-3.5 py-3 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-dark">
                        {selectedInquiry.adminReply}
                      </pre>
                    </div>
                  )}

                  <div className="px-dots pt-4">
                    {replyDraftGuard.restored && (
                      <DraftRestoredStrip onDiscard={replyDraftGuard.discardDraft} />
                    )}
                    <label htmlFor={replyId} className="mb-1 block text-xs font-bold text-sub">
                      {selectedInquiry.status === 'REPLIED' ? '답변 다시 보내기' : '답변 작성'}
                    </label>
                    <textarea
                      id={replyId}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      rows={6}
                      maxLength={3000}
                      placeholder="답변 내용을 입력해 주세요."
                      className="px-field px-field-area"
                    />
                    <p className="mt-1 text-right font-dungeon text-xs text-sub">
                      {reply.length.toLocaleString('ko-KR')} / 3,000
                    </p>
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSendReply}
                      disabled={!reply.trim() || sendingReply}
                      className="px-btn"
                    >
                      {sendingReply ? '전송 중...' : '답변 전송'}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <TabStrip
                tabs={userFilterTabs}
                value={userStatusFilter}
                onChange={setUserStatusFilter}
                label="회원 상태 필터"
              />
              <span className="font-dungeon text-xs text-sub whitespace-nowrap">
                {visibleUsers.length.toLocaleString('ko-KR')}명 표시
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,220px)_160px]">
              <input
                id={userSearchId}
                type="search"
                aria-label="회원 검색"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="이메일, 닉네임, 밴 사유"
                className="px-field px-field-on-bg"
              />
              <select
                id={userSortId}
                aria-label="회원 정렬"
                value={userSort}
                onChange={(e) => setUserSort(e.target.value)}
                className="px-field px-field-on-bg"
              >
                {USER_SORT_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>

          {loadingUsers ? (
            <ListSkeleton rows={5} />
          ) : usersFailed ? (
            <ErrorState message="회원 목록을 불러오지 못했어요." onRetry={fetchUsers} />
          ) : users.length === 0 ? (
            <div className="px-dots py-14 text-center">
              <p className="font-galmuri text-base font-bold text-dark">회원이 없어요.</p>
            </div>
          ) : visibleUsers.length === 0 ? (
            <div className="px-dots py-14 text-center">
              <p className="font-galmuri text-base font-bold text-dark">조건에 맞는 회원이 없어요.</p>
            </div>
          ) : (
            <div className="overflow-x-auto px-dots">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-dotted border-[color:var(--px-dot)] text-xs text-sub">
                    <th className="py-2.5 pr-3 font-galmuri font-bold">회원</th>
                    <th className="px-2.5 py-2.5 font-galmuri font-bold">상태</th>
                    <th className="px-2.5 py-2.5 text-right font-galmuri font-bold">코인</th>
                    <th className="px-2.5 py-2.5 text-right font-galmuri font-bold">AI 잔여</th>
                    <th className="px-2.5 py-2.5 text-right font-galmuri font-bold">할 일</th>
                    <th className="px-2.5 py-2.5 text-right font-galmuri font-bold">루틴</th>
                    <th className="px-2.5 py-2.5 text-right font-galmuri font-bold">아이디어</th>
                    <th className="px-2.5 py-2.5 font-galmuri font-bold">가입일</th>
                    <th className="px-2.5 py-2.5 font-galmuri font-bold">사유</th>
                    <th className="py-2.5 pl-2.5 text-right font-galmuri font-bold">관리</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map((u) => {
                    const aiUsage = u.aiUsage
                    const activity = u.activity || {}
                    const isWithdrawn = u.status === 'WITHDRAWN'
                    return (
                      <tr
                        key={u.userId}
                        className={`border-b-2 border-dotted border-[color:var(--px-dot)] ${
                          isWithdrawn ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            {u.picture ? (
                              <img
                                src={u.picture}
                                alt=""
                                className="h-9 w-9 shrink-0 border-2 border-[color:var(--px-line)] object-cover"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-[color:var(--px-line)] bg-chip font-galmuri text-sm font-bold text-dark">
                                {(u.nickname || '?')[0]}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-galmuri text-sm font-bold text-dark">
                                {u.nickname || '이름 없음'}
                              </p>
                              <p className="truncate text-xs text-sub">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2.5 py-3">
                          <UserStatusCell user={u} />
                        </td>
                        <td className="px-2.5 py-3 text-right font-dungeon text-xs text-dark">
                          {(u.coinBalance ?? 0).toLocaleString('ko-KR')}
                        </td>
                        <td className="px-2.5 py-3 text-right font-dungeon text-xs text-sub">
                          {aiUsage ? `${aiUsage.remaining}/${aiUsage.limit}` : '-'}
                        </td>
                        <td className="px-2.5 py-3 text-right font-dungeon text-xs text-sub">
                          {activity.taskCount ?? 0}
                        </td>
                        <td className="px-2.5 py-3 text-right font-dungeon text-xs text-sub">
                          {activity.routineCount ?? 0}
                        </td>
                        <td className="px-2.5 py-3 text-right font-dungeon text-xs text-sub">
                          {activity.ideaCount ?? 0}
                        </td>
                        <td className="px-2.5 py-3 font-dungeon text-xs text-sub whitespace-nowrap">
                          {formatDate(u.createdAt)}
                        </td>
                        <td className="max-w-[200px] px-2.5 py-3 text-xs text-sub">
                          <span className="line-clamp-2">{u.banReason || '-'}</span>
                        </td>
                        <td className="py-3 pl-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setManagingUser(u)}
                            className="px-tbtn"
                          >
                            관리
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'notices' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-sub">
              게시 <span className="font-dungeon text-dark">{noticeStats.published}</span>
              {' · '}
              초안 <span className="font-dungeon text-dark">{noticeStats.draft}</span>
              {' · '}
              보관 <span className="font-dungeon text-dark">{noticeStats.archived}</span>
            </p>
            <button
              type="button"
              onClick={() => setNoticeModal({ mode: 'new' })}
              className="px-btn"
            >
              + 새 공지
            </button>
          </div>

          {loadingNotices ? (
            <ListSkeleton rows={4} />
          ) : noticesFailed ? (
            <ErrorState message="공지 목록을 불러오지 못했어요." onRetry={fetchNotices} />
          ) : notices.length === 0 ? (
            <div className="px-dots py-14 text-center">
              <p className="font-galmuri text-base font-bold text-dark">등록된 공지가 없어요.</p>
            </div>
          ) : (
            <div className="px-dots">
              {notices.map((notice, idx) => (
                <article
                  key={notice.noticeId}
                  className={`flex flex-col gap-2 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 ${
                    idx > 0 ? 'px-dots' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {notice.pinned && (
                        <span className="px-tag font-dungeon">고정</span>
                      )}
                      {notice.popup && (
                        <span className="px-tag px-tag-soft">팝업</span>
                      )}
                      <h3 className="truncate font-galmuri text-sm font-bold text-dark">
                        {notice.title}
                      </h3>
                    </div>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs leading-relaxed text-sub">
                      {notice.content}
                    </p>
                    <p className="mt-1.5 text-xs text-sub">
                      <span>{NOTICE_STATUS_LABEL[notice.status] || notice.status}</span>
                      {' · '}
                      <span className="font-dungeon">{formatDate(notice.publishAt)}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setNoticeModal({ mode: 'edit', notice })}
                      className="px-tbtn"
                    >
                      수정
                    </button>
                    {notice.status !== 'ARCHIVED' && (
                      <button
                        type="button"
                        onClick={() => setArchivingNotice(notice)}
                        className="px-tbtn"
                      >
                        보관
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {replyDraftGuard.confirmingClose && (
        <ConfirmDialog {...replyDraftGuard.guardDialogProps} />
      )}

      {managingUser && (
        <UserManageModal
          key={managingUser.userId}
          user={managingUser}
          accountKey={accountKey}
          working={false}
          onClose={() => setManagingUser(null)}
          onUserUpdated={(updated) => setManagingUser(updated)}
          onRefreshUsers={fetchUsers}
        />
      )}

      {noticeModal && (
        <NoticeEditorModal
          key={noticeModal.mode === 'edit' ? `edit-${noticeModal.notice.noticeId}` : 'new'}
          editingNotice={noticeModal.mode === 'edit' ? noticeModal.notice : null}
          accountKey={accountKey}
          onClose={() => setNoticeModal(null)}
          onSaved={() => {
            setNoticeModal(null)
            fetchNotices()
          }}
        />
      )}

      {archivingNotice && (
        <ConfirmDialog
          title="공지 보관"
          body={`"${archivingNotice.title}" 공지를 보관할까요?`}
          confirmLabel="보관"
          onConfirm={confirmArchiveNotice}
          onCancel={() => setArchivingNotice(null)}
        />
      )}
    </div>
  )
}
