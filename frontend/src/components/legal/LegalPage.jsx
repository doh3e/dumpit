import { Link } from 'react-router-dom'

const DOCS = [
  { key: 'terms', to: '/terms', label: '이용약관' },
  { key: 'privacy', to: '/privacy', label: '개인정보처리방침' },
  { key: 'deletion', to: '/account-deletion', label: '계정 삭제' },
]

export const BulletList = ({ items }) => (
  <ul>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
)

export const NumberedList = ({ items }) => (
  <ol>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ol>
)

export const LegalSub = ({ children }) => <h3 className="legal-sub-title">{children}</h3>

// rows는 '라벨: 값' 문장이며 첫 ': ' 앞을 라벨로 쪼갠다. 라벨이 없는 행은 값 칸에 그대로 둔다
export const LegalFacts = ({ title, rows }) => (
  <div className="legal-facts">
    <h3>{title}</h3>
    <dl>
      {rows.map((row) => {
        const at = row.indexOf(': ')
        const label = at < 0 ? '' : row.slice(0, at)
        const value = at < 0 ? row : row.slice(at + 2)
        return (
          <div key={row} className="legal-facts-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        )
      })}
    </dl>
  </div>
)

export const LegalBox = ({ children }) => <div className="legal-box px-frame">{children}</div>

const TocLinks = ({ entries }) => (
  <ol>
    {entries.map((entry) => (
      <li key={entry.id}>
        <a href={`#${entry.id}`}>{entry.title}</a>
      </li>
    ))}
  </ol>
)

export default function LegalPage({ current, title, intro, meta, summary, sections, history }) {
  const all = history
    ? [
        ...sections,
        {
          title: '개정 이력',
          body: (
            <ul className="legal-history">
              {history.map((h) => (
                <li key={h.period}>
                  <strong>{h.period}</strong>
                  <span>{h.note}</span>
                </li>
              ))}
            </ul>
          ),
        },
      ]
    : sections
  const entries = all.map((section, i) => ({ ...section, id: `article-${i + 1}` }))

  return (
    <div className="legal-page bg-accent" id="legal-top">
      <main className="legal-shell">
        <div className="legal-back">
          <Link to="/" className="px-tbtn px-tbtn-start text-primary">
            ← 홈으로
          </Link>
        </div>

        <nav aria-label="정책 문서" className="legal-tabs px-scroll-x">
          <div className="px-strip w-max min-w-full shrink-0">
            {DOCS.map((doc) => (
              <Link
                key={doc.key}
                to={doc.to}
                className="px-tab px-hit"
                aria-current={doc.key === current ? 'page' : undefined}
              >
                {doc.label}
              </Link>
            ))}
          </div>
        </nav>

        <div className="legal-grid">
          <nav aria-label="목차" className="legal-toc-side">
            <p className="legal-toc-title">목차</p>
            <TocLinks entries={entries} />
          </nav>

          <article className="legal-doc">
            <header>
              <h1 className="font-galmuri text-2xl font-bold text-dark">{title}</h1>
              <div className="legal-intro">{intro}</div>
              {meta && (
                <dl className="legal-meta">
                  <div><dt>공고일</dt><dd>{meta.notice}</dd></div>
                  <div><dt>시행일</dt><dd>{meta.effective}</dd></div>
                </dl>
              )}
            </header>

            {summary && (
              <aside className="legal-box px-frame" aria-labelledby="legal-summary-title">
                <h2 id="legal-summary-title" className="legal-summary-title">이번 개정의 주요 내용</h2>
                <ul>
                  {summary.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </aside>
            )}

            <details className="legal-toc-fold">
              <summary>목차</summary>
              <nav aria-label="목차">
                <TocLinks entries={entries} />
              </nav>
            </details>

            <div className="legal-sections">
              {entries.map((entry) => (
                <section
                  key={entry.id}
                  id={entry.id}
                  aria-labelledby={`${entry.id}-title`}
                  className="legal-section px-dots"
                >
                  <h2 id={`${entry.id}-title`}>{entry.title}</h2>
                  <div className="legal-body">{entry.body}</div>
                </section>
              ))}
            </div>

            <p className="legal-top-link">
              <a href="#legal-top">맨 위로</a>
            </p>
          </article>
        </div>
      </main>
    </div>
  )
}
