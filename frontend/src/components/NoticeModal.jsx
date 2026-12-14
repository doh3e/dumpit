import { Link } from 'react-router-dom'
import MarkdownRenderer from './MarkdownRenderer'
import Dialog from './Dialog'

function formatDate(value) {
  if (!value) return ''
  const date = Array.isArray(value)
    ? new Date(value[0], (value[1] || 1) - 1, value[2] || 1, value[3] || 0, value[4] || 0)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}.${mm}.${dd}`
}

export default function NoticeModal({ notice, onClose }) {
  if (!notice) return null

  const publishDate = formatDate(notice.publishAt)

  return (
    <Dialog
      onClose={onClose}
      title="공지사항"
      variant="pixel"
      showClose={false}
      className="w-full max-w-lg"
    >
      {publishDate && (
        <p className="font-dungeon text-xs text-sub">{publishDate}</p>
      )}
      <h3 className="mt-1 break-words font-galmuri text-base font-bold leading-snug text-dark">
        {notice.title}
      </h3>

      <div className="px-dots my-4" aria-hidden="true" />

      <div className="max-h-[50vh] overflow-y-auto pr-1">
        <MarkdownRenderer content={notice.content} />
      </div>

      <div className="px-dots mt-4" aria-hidden="true" />

      <div className="px-dlg-foot">
        <Link
          to="/notices"
          onClick={onClose}
          className="px-tbtn"
        >
          지난 공지
        </Link>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          className="px-btn"
        >
          확인
        </button>
      </div>
    </Dialog>
  )
}
