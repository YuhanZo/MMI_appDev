import { useEffect, useRef, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { NotificationItem } from '../../types'
import { ago, describeNotification } from './labels'
import './community.css'

/** The bell in the top bar: how many notifications are unread, and a list of the latest.
 * Choosing one opens its topic (at the reply it's about); Mark all read reads them all.
 * Escape or a click outside closes the list. */
export default function NotificationsMenu({
  unread,
  onOpen,
  onChanged,
}: {
  unread: number
  onOpen: (postId: number, commentId: number | null) => void
  onChanged: () => void // the unread count may differ now
}) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<NotificationItem[] | null>(null)
  const [error, setError] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    api
      .listNotifications()
      .then((list) => live && setItems(list))
      .catch((e) => live && setError(`Couldn't load notifications: ${String(e)}`))
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      live = false
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function toggle() {
    setItems(null)
    setError('')
    setOpen((o) => !o)
  }

  async function readAll() {
    try {
      await api.readAllNotifications()
      setItems((list) => list?.map((n) => ({ ...n, read: true })) ?? null)
      onChanged()
    } catch (e) {
      setError(`Couldn't mark them read: ${String(e)}`)
    }
  }

  function choose(n: NotificationItem) {
    setOpen(false)
    onOpen(n.post_id, n.comment_id) // opening the topic reads its notifications
  }

  return (
    <div className="notifications" ref={ref}>
      <button
        type="button"
        className="notifications-bell"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="bell" size={22} />
        {unread > 0 && (
          <span className="notifications-count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="notifications-panel" role="region" aria-label="Notifications">
          <div className="notifications-head">
            <strong>Notifications</strong>
            {items?.some((n) => !n.read) && (
              <button type="button" className="community-text-btn" onClick={() => void readAll()}>
                Mark all read
              </button>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!items && !error && <p className="notifications-empty">Loading…</p>}
          {items && items.length === 0 && <p className="notifications-empty">No notifications yet.</p>}
          {items && items.length > 0 && (
            <ul className="notifications-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`notifications-item${n.read ? '' : ' unread'}`} onClick={() => choose(n)}>
                    <span className="notifications-kind" aria-hidden="true">
                      <Icon name={n.kind === 'helpful' ? 'heart' : 'comment'} size={18} />
                    </span>
                    <span className="notifications-text">
                      <span className="notifications-what">{describeNotification(n)}</span>
                      <span className="notifications-topic">{n.post_title}</span>
                    </span>
                    <span className="notifications-when">{ago(n.at)}</span>
                    {!n.read && <span className="visually-hidden">(unread)</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
