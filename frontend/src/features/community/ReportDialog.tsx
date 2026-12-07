import { useEffect, useId, useState, type FormEvent } from 'react'
import * as api from '../../api'
import type { ReportReason, ReportResult } from '../../types'

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'confidential', label: 'Shares exact interview questions or confidential info' },
  { id: 'spam', label: 'Spam or advertising' },
  { id: 'harassment', label: 'Harassment or personal info' },
  { id: 'other', label: 'Something else' },
]

/** Asks why a post or reply breaks the rules and sends the report. */
export default function ReportDialog({
  target,
  onDone,
  onClose,
}: {
  target: { post_id: number } | { comment_id: number }
  onDone: (result: ReportResult) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const titleId = useId()
  const what = 'post_id' in target ? 'post' : 'reply'

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!reason) return
    setSending(true)
    setError('')
    try {
      onDone(await api.reportContent({ ...target, reason, note: note.trim() }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSending(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal report-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={send}>
        <h2 id={titleId}>Report this {what}</h2>
        <fieldset className="report-reasons">
          <legend className="visually-hidden">Why?</legend>
          {REASONS.map((r) => (
            <label key={r.id}>
              <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label className="post-field">
          Anything the moderators should know? (optional)
          <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-filled" disabled={!reason || sending}>
            {sending ? 'Sending…' : 'Report'}
          </button>
        </div>
      </form>
    </div>
  )
}
