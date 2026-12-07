import { useEffect, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { ReportReason, ReportedItem } from '../../types'
import { ago } from './labels'

const REASON_LABELS: Record<ReportReason, string> = {
  confidential: 'Exact questions or confidential info',
  spam: 'Spam',
  harassment: 'Harassment or personal info',
  other: 'Something else',
}

/** The moderators' queue: each reported post or reply, why, and Hide or Dismiss. */
export default function ReportsView({ onBack, onOpen }: { onBack: () => void; onOpen: (postId: number) => void }) {
  const [items, setItems] = useState<ReportedItem[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api
      .openReports()
      .then((r) => live && setItems(r))
      .catch((e) => live && setError(`Couldn't load the reports: ${String(e)}`))
    return () => {
      live = false
    }
  }, [])

  async function act(item: ReportedItem, action: 'hide' | 'dismiss') {
    setError('')
    try {
      await api.moderate({ kind: item.kind, id: item.id, action })
      setItems((list) => list?.filter((i) => !(i.kind === item.kind && i.id === item.id)) ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="community-topic-page">
      <button type="button" className="community-back" onClick={onBack}>
        <Icon name="back" size={18} />
        Back to topics
      </button>
      <h1>Reports</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!items && !error && <p className="empty">Loading reports…</p>}
      {items && items.length === 0 && <p className="empty">Nothing to review.</p>}
      {items && items.length > 0 && (
        <ul className="report-queue" aria-label="Reported posts and replies">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} aria-label={`${item.kind === 'post' ? 'Post' : 'Reply'}: ${item.title}`}>
              <p className="report-queue-head">
                <strong>{item.kind === 'post' ? 'Post' : 'Reply'}</strong>
                {item.kind === 'reply' ? ` on "${item.title}"` : ` "${item.title}"`} · {item.author} ·{' '}
                {item.reporters} {item.reporters === 1 ? 'report' : 'reports'} · {ago(item.last_reported_at)}
                {item.hidden && <span className="report-hidden">Hidden until you decide</span>}
              </p>
              <p className="community-body report-text">{item.text}</p>
              <p className="report-reasons-line">
                {Object.entries(item.reasons)
                  .map(([r, n]) => `${REASON_LABELS[r as ReportReason]}${n > 1 ? ` (${n})` : ''}`)
                  .join(' · ')}
              </p>
              {item.notes.map((n, i) => (
                <p key={i} className="report-note">
                  “{n}”
                </p>
              ))}
              <div className="community-entry-actions">
                {!item.hidden && (
                  <button type="button" className="community-text-btn" onClick={() => onOpen(item.post_id)}>
                    Open topic
                  </button>
                )}
                <button type="button" className="btn-outline" onClick={() => void act(item, 'dismiss')}>
                  {item.hidden ? 'Restore' : 'Dismiss'}
                </button>
                <button type="button" className="btn-filled" onClick={() => void act(item, 'hide')}>
                  Hide
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
