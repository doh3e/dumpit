import { useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { applyMarkdownAction } from '../utils/markdownActions'

const TOOLBAR = [
  { action: 'h1', label: 'H1', title: '제목' },
  { action: 'h2', label: 'H2', title: '중제목' },
  { action: 'h3', label: 'H3', title: '소제목' },
  { action: 'bold', label: 'B', title: '굵게', className: 'font-black' },
  { action: 'italic', label: 'I', title: '기울임', className: 'italic' },
  { action: 'strike', label: 'S', title: '취소선', className: 'line-through' },
  { action: 'code', label: '<>', title: '코드' },
  { action: 'codeblock', label: '[ ]', title: '코드블록' },
  { action: 'ul', label: '•—', title: '목록' },
]

export function MarkdownView({ children }) {
  return (
    <div className="md-preview">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  )
}

export default function MarkdownEditor({
  value,
  onChange,
  maxLength = 5000,
  rows = 10,
  placeholder,
  defaultMode = 'write',
  ariaLabel,
}) {
  const [previewing, setPreviewing] = useState(defaultMode === 'preview')
  const textareaRef = useRef(null)

  const runAction = (action) => {
    const el = textareaRef.current
    if (!el) return
    const result = applyMarkdownAction(value, el.selectionStart, el.selectionEnd, action, maxLength)
    if (!result) return
    onChange(result.text)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(result.selStart, result.selEnd)
    })
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="편집 모드" className="px-strip shrink-0">
          {[{ key: false, label: '쓰기' }, { key: true, label: '미리보기' }].map(({ key, label }) => (
            <button
              key={label}
              type="button"
              onClick={() => setPreviewing(key)}
              aria-pressed={previewing === key}
              className="px-tab px-hit whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>

        {!previewing && (
          <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="마크다운 서식">
            {TOOLBAR.map(({ action, label, title, className = '' }) => (
              <button
                key={action}
                type="button"
                title={title}
                aria-label={title}
                onMouseDown={(e) => e.preventDefault() /* 텍스트에어리어 포커스·선택 유지 */}
                onClick={() => runAction(action)}
                className={`px-tool-btn ${className}`.trim()}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {previewing ? (
        <div className="min-h-36 bg-accent px-3 py-2.5 shadow-[inset_0_-2px_0_0_var(--sub)]">
          {value.trim() ? (
            <MarkdownView>{value}</MarkdownView>
          ) : (
            <p className="text-sm text-sub">아직 내용이 없어요.</p>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          aria-label={ariaLabel ?? '내용'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          rows={rows}
          placeholder={placeholder}
          className="px-field px-field-area"
        />
      )}

      <p className="text-right font-dungeon text-xs text-sub">
        {value.length.toLocaleString('ko-KR')} / {maxLength.toLocaleString('ko-KR')}자 · 마크다운 지원
      </p>
    </div>
  )
}
