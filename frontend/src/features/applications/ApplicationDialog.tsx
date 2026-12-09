import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { Application, ApplicationInput, ApplicationStatus } from '../../types'
import { shortDate, STATUS_LABEL, STATUSES } from './statuses'

const MAX_NOTES = 2000

/** "Google ", "google" and "GOOGLE" are the same company; roles likewise. */
const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
const same = (a: string, b: string) => normal(a) === normal(b)

/**
 * Adds an application, or edits one when `editing` is given. Saving calls `onSave` with
 * every field; the dialog closes once that resolves, and shows its error if it throws.
 * If another of `existing` has the same company and role, it says so; saving is still
 * allowed (e.g. reapplying after a rejection).
 */
export default function ApplicationDialog({
  editing,
  existing,
  onSave,
  onClose,
}: {
  editing: Application | null
  existing: Application[]
  onSave: (input: ApplicationInput) => Promise<void>
  onClose: () => void
}) {
  const titleId = useId()
  const hintId = useId()
  const [company, setCompany] = useState(editing?.company ?? '')
  const [role, setRole] = useState(editing?.role ?? '')
  const [status, setStatus] = useState<ApplicationStatus>(editing?.status ?? 'wishlist')
  const [appliedOn, setAppliedOn] = useState(editing?.applied_on ?? '')
  const [link, setLink] = useState(editing?.link ?? '')
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [])

  const linkOk = link.trim() === '' || /^https?:\/\//i.test(link.trim())
  const canSave = company.trim() !== '' && role.trim() !== '' && linkOk && !saving
  const duplicate =
    company.trim() && role.trim()
      ? existing.find((a) => a.id !== editing?.id && same(a.company, company) && same(a.role, role))
      : undefined

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    try {
      await onSave({
        company: company.trim(),
        role: role.trim(),
        status,
        applied_on: appliedOn || null,
        link: link.trim(),
        notes: notes.trim(),
      })
    } catch (err) {
      setError(`Couldn't save it: ${err instanceof Error ? err.message : String(err)}`)
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form className="modal application-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit}>
        <h2 id={titleId}>{editing ? 'Edit application' : 'Add an application'}</h2>
        <div className="application-fields">
          <label>
            Company
            <input ref={first} value={company} maxLength={200} onChange={(e) => setCompany(e.target.value)} required />
          </label>
          <label>
            Role
            <input value={role} maxLength={200} onChange={(e) => setRole(e.target.value)} required />
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as ApplicationStatus)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Applied on
            <input type="date" value={appliedOn} onChange={(e) => setAppliedOn(e.target.value)} />
          </label>
          <div className="wide">
            <label>
              Link
              <input
                type="url"
                value={link}
                maxLength={2048}
                placeholder="https://"
                aria-invalid={!linkOk}
                aria-describedby={linkOk ? undefined : hintId}
                onChange={(e) => setLink(e.target.value)}
              />
            </label>
            {!linkOk && (
              <span id={hintId} className="application-hint">
                Start the link with http:// or https://
              </span>
            )}
          </div>
          <label className="wide">
            Notes
            <textarea value={notes} maxLength={MAX_NOTES} rows={4} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        {duplicate && (
          <p className="application-duplicate" role="status">
            You already have {duplicate.company} · {duplicate.role} ({STATUS_LABEL[duplicate.status]}
            {duplicate.applied_on ? `, applied ${shortDate(duplicate.applied_on)}` : ''}).
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn-filled" disabled={!canSave}>
            {saving ? 'Saving…' : `${editing ? 'Save' : 'Add'}${duplicate ? ' anyway' : ''}`}
          </button>
        </div>
      </form>
    </div>
  )
}
