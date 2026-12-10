import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { Application, ApplicationInput, ApplicationStatus } from '../../types'
import { useAuth } from '../auth/authContext'
import ApplicationDialog from './ApplicationDialog'
import { applicationsCsv } from './csv'
import { shortDate, STATUS_LABEL, STATUSES } from './statuses'
import './applications.css'

type Filter = 'all' | ApplicationStatus

/** Newest application date first; ones without a date last, newest added first. */
function byDate(a: Application, b: Application) {
  if (a.applied_on !== b.applied_on) {
    if (a.applied_on === null) return 1
    if (b.applied_on === null) return -1
    return a.applied_on < b.applied_on ? 1 : -1
  }
  return b.id - a.id
}

/**
 * Pinned ones first. Within each group, the order the student dragged them into; before
 * they first do, the most recently pinned first, then by date.
 */
function byPinThenOrder(a: Application, b: Application) {
  if ((a.pinned_at === null) !== (b.pinned_at === null)) return a.pinned_at === null ? 1 : -1
  if (a.position !== null && b.position !== null && a.position !== b.position) return a.position - b.position
  if (a.pinned_at !== b.pinned_at) return a.pinned_at! < b.pinned_at! ? 1 : -1
  return byDate(a, b)
}

const samePinGroup = (a: Application, b: Application) => (a.pinned_at === null) === (b.pinned_at === null)

/** `list` with the item at `from` moved to `to`. */
function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

interface Drag {
  id: number
  from: number // its index in the sorted list
  to: number // where it would land
  startY: number
  dy: number
  height: number
  mids: number[] // each row's vertical middle when the drag began
  lo: number // the first and last index it may land on: its pin group
  hi: number
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function ConfirmDelete({ application, onConfirm, onClose }: { application: Application; onConfirm: () => void; onClose: () => void }) {
  const titleId = useId()
  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Delete this application?</h2>
        <p>
          {application.role} at {application.company} will be removed for good.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn-filled danger" onClick={onConfirm}>
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * The Applications page: job applications the student tracks by hand, with their status
 * changed right in the table, a filter by status, and an export to CSV.
 */
export default function ApplicationsView() {
  const { user, requireSignIn } = useAuth()
  const [applications, setApplications] = useState<Application[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [dialog, setDialog] = useState<{ editing: Application | null } | null>(null)
  const [deleting, setDeleting] = useState<Application | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    api
      .listApplications()
      .then((list) => !cancelled && setApplications(list))
      .catch(() => !cancelled && setLoadError(true))
    return () => {
      cancelled = true
    }
  }, [user])

  const sorted = useMemo(() => [...(applications ?? [])].sort(byPinThenOrder), [applications])
  const [drag, setDrag] = useState<Drag | null>(null)
  const bodyRef = useRef<HTMLTableSectionElement>(null)
  const canReorder = filter === 'all'
  const shown = filter === 'all' ? sorted : sorted.filter((a) => a.status === filter)
  const count = (s: Filter) => (s === 'all' ? sorted.length : sorted.filter((a) => a.status === s).length)

  // The status filter's white thumb slides under the chosen status. It is placed from the
  // chosen button's position, again whenever the counts (and so the widths) change.
  const filtersRef = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)
  const counts = (['all', ...STATUSES] as Filter[]).map(count).join()
  useLayoutEffect(() => {
    const group = filtersRef.current
    if (!group) return
    const place = () => {
      const chosen = group.querySelector<HTMLElement>('.applications-filter.active')
      if (chosen) setThumb({ left: chosen.offsetLeft, width: chosen.offsetWidth })
    }
    place()
    // On a narrow screen the strip scrolls: keep the chosen status in view.
    group
      .querySelector<HTMLElement>('.applications-filter.active')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(group)
    return () => observer.disconnect()
  }, [filter, counts])

  if (!user) {
    return (
      <div className="applications">
        <div className="page-head">
          <h1>Applications</h1>
        </div>
        <div className="applications-empty">
          <p>Sign in to keep track of the jobs you apply to.</p>
          <button type="button" className="btn-filled" onClick={() => void requireSignIn()}>
            Sign in
          </button>
        </div>
      </div>
    )
  }

  const replace = (updated: Application) =>
    setApplications((list) => list?.map((a) => (a.id === updated.id ? updated : a)) ?? null)

  async function save(input: ApplicationInput) {
    const editing = dialog?.editing
    if (editing) replace(await api.updateApplication(editing.id, input))
    else {
      const added = await api.addApplication(input)
      setApplications((list) => [added, ...(list ?? [])])
    }
    setDialog(null)
  }

  async function changeStatus(application: Application, status: ApplicationStatus) {
    setError('')
    replace({ ...application, status }) // shown at once; put back if the server says no
    try {
      replace(await api.updateApplication(application.id, { status }))
    } catch {
      replace(application)
      setError(`Couldn't change the status of ${application.role} at ${application.company}.`)
    }
  }

  async function togglePin(application: Application) {
    const pin = application.pinned_at === null
    setError('')
    replace({ ...application, pinned_at: pin ? new Date().toISOString() : null }) // moves at once
    try {
      replace(await api.updateApplication(application.id, { pinned: pin }))
    } catch {
      replace(application)
      setError(`Couldn't ${pin ? 'pin' : 'unpin'} ${application.role} at ${application.company}.`)
    }
  }

  // Saves a new order: shown at once, put back if the server says no.
  async function reorder(from: number, to: number) {
    if (from === to) return
    const before = applications
    const ids = moved(sorted, from, to).map((a) => a.id)
    setError('')
    setApplications((list) => list?.map((a) => ({ ...a, position: ids.indexOf(a.id) })) ?? null)
    try {
      await api.reorderApplications(ids)
    } catch {
      setApplications(before)
      setError("Couldn't save the new order.")
    }
  }

  // The range a row may move within: the rows pinned like it.
  function groupRange(index: number) {
    let lo = index
    let hi = index
    while (lo > 0 && samePinGroup(sorted[lo - 1], sorted[index])) lo -= 1
    while (hi < sorted.length - 1 && samePinGroup(sorted[hi + 1], sorted[index])) hi += 1
    return { lo, hi }
  }

  function startDrag(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (!canReorder || e.button !== 0) return
    const rows = [...(bodyRef.current?.querySelectorAll<HTMLElement>('tr[data-id]') ?? [])]
    const rects = rows.map((r) => r.getBoundingClientRect())
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
    setDrag({
      id: sorted[index].id,
      from: index,
      to: index,
      startY: e.clientY,
      dy: 0,
      // A row's step: the distance to its neighbour (cards on a phone have gaps between them).
      height:
        index < rects.length - 1
          ? rects[index + 1].top - rects[index].top
          : index > 0
            ? rects[index].top - rects[index - 1].top
            : rects[index].height,
      mids: rects.map((r) => r.top + r.height / 2),
      ...groupRange(index),
    })
  }

  function moveDrag(e: PointerEvent<HTMLButtonElement>) {
    if (!drag) return
    const dy = e.clientY - drag.startY
    const y = drag.mids[drag.from] + dy
    let to = drag.from
    while (to < drag.hi && y > drag.mids[to + 1]) to += 1
    while (to > drag.lo && y < drag.mids[to - 1]) to -= 1
    setDrag({ ...drag, dy, to })
  }

  function endDrag() {
    if (!drag) return
    setDrag(null)
    void reorder(drag.from, drag.to)
  }

  // ↑ / ↓ on the handle moves the row one place within its group.
  function keyMove(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!canReorder || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    const { lo, hi } = groupRange(index)
    const to = e.key === 'ArrowUp' ? index - 1 : index + 1
    if (to >= lo && to <= hi) void reorder(index, to)
  }

  // How far a row is pushed while another is dragged past it.
  function shift(index: number) {
    if (!drag || index === drag.from) return 0
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -drag.height
    if (drag.to < drag.from && index >= drag.to && index < drag.from) return drag.height
    return 0
  }

  async function remove(application: Application) {
    setDeleting(null)
    setError('')
    try {
      await api.deleteApplication(application.id)
      setApplications((list) => list?.filter((a) => a.id !== application.id) ?? null)
    } catch {
      setError(`Couldn't delete ${application.role} at ${application.company}.`)
    }
  }

  return (
    <div className="applications">
      <div className="page-head applications-head">
        <h1>Applications</h1>
        <div className="applications-actions">
          <button
            type="button"
            className="btn-outline"
            disabled={shown.length === 0}
            onClick={() => download('applications.csv', applicationsCsv(shown))}
          >
            Export CSV
          </button>
          <button type="button" className="btn-filled" onClick={() => setDialog({ editing: null })}>
            + Add application
          </button>
        </div>
      </div>

      <div className="applications-toolbar">
        <div className="applications-filters" role="group" aria-label="Status" ref={filtersRef}>
          {thumb && (
            <span
              className="applications-filter-thumb"
              aria-hidden="true"
              style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
            />
          )}
          {(['all', ...STATUSES] as Filter[]).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              className={`applications-filter${filter === s ? ' active' : ''}`}
              onClick={() => setFilter(s)}
            >
              {s === 'all' ? 'All' : STATUS_LABEL[s]}{' '}
              <span className="applications-count">{count(s)}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {loadError ? (
        <p className="error" role="alert">
          Couldn't load your applications. Is the backend running?
        </p>
      ) : applications === null ? (
        <p className="applications-note">Loading your applications…</p>
      ) : applications.length === 0 ? (
        <div className="applications-empty">
          <p>Track every job you apply to, from wishlist to offer.</p>
          <button type="button" className="btn-filled" onClick={() => setDialog({ editing: null })}>
            + Add your first application
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="applications-note">No applications with this status.</p>
      ) : (
        <table className="applications-table">
          <thead>
            <tr>
              <th scope="col" className="applications-index">
                #
              </th>
              <th scope="col">Company</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Applied</th>
              <th scope="col">Notes</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody ref={bodyRef} className={drag ? 'applications-dragging' : undefined}>
            {shown.map((a, i) => (
              <tr
                key={a.id}
                data-id={a.id}
                className={[a.pinned_at ? 'applications-pinned' : '', drag?.id === a.id ? 'applications-lifted' : '']
                  .filter(Boolean)
                  .join(' ') || undefined}
                style={
                  drag
                    ? { transform: `translateY(${drag.id === a.id ? drag.dy : shift(i)}px)` }
                    : undefined
                }
              >
                {/* Numbers the rows as shown (after the status filter); not stored. */}
                <td className="applications-index">
                  <button
                    type="button"
                    className="applications-handle"
                    aria-label={`Move ${a.role} at ${a.company}`}
                    title={canReorder ? 'Drag to reorder' : 'Show All to reorder'}
                    disabled={!canReorder}
                    onPointerDown={(e) => startDrag(e, i)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={() => setDrag(null)}
                    onKeyDown={(e) => keyMove(e, i)}
                  >
                    <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true">
                      {[3, 8, 13].map((y) => (
                        <g key={y}>
                          <circle cx="3.5" cy={y} r="1.4" />
                          <circle cx="8.5" cy={y} r="1.4" />
                        </g>
                      ))}
                    </svg>
                  </button>
                  <span className="applications-number">{i + 1}</span>
                </td>
                <td data-label="Company" className="applications-company">
                  {a.link ? (
                    <a href={a.link} target="_blank" rel="noopener noreferrer">
                      {a.company}
                      <Icon name="open" size={14} />
                    </a>
                  ) : (
                    a.company
                  )}
                </td>
                <td data-label="Role">{a.role}</td>
                <td data-label="Status">
                  <select
                    className={`applications-status status-${a.status}`}
                    aria-label={`Status of ${a.role} at ${a.company}`}
                    value={a.status}
                    onChange={(e) => void changeStatus(a, e.target.value as ApplicationStatus)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Applied" className="applications-date">
                  {a.applied_on ? shortDate(a.applied_on) : '—'}
                </td>
                <td data-label="Notes" className="applications-notes" title={a.notes || undefined}>
                  {a.notes}
                </td>
                <td className="applications-row-actions">
                  <button
                    type="button"
                    className="applications-pin"
                    aria-pressed={a.pinned_at !== null}
                    aria-label={`${a.pinned_at ? 'Unpin' : 'Pin'} ${a.role} at ${a.company}`}
                    title={a.pinned_at ? 'Unpin' : 'Pin to top'}
                    onClick={() => void togglePin(a)}
                  >
                    <Icon name="pin" size={16} />
                  </button>
                  <button type="button" aria-label={`Edit ${a.role} at ${a.company}`} onClick={() => setDialog({ editing: a })}>
                    <Icon name="edit" size={16} />
                  </button>
                  <button type="button" aria-label={`Delete ${a.role} at ${a.company}`} onClick={() => setDeleting(a)}>
                    <Icon name="trash" size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {dialog && (
        <ApplicationDialog
          editing={dialog.editing}
          existing={applications ?? []}
          onSave={save}
          onClose={() => setDialog(null)}
        />
      )}
      {deleting && <ConfirmDelete application={deleting} onConfirm={() => void remove(deleting)} onClose={() => setDeleting(null)} />}
    </div>
  )
}
