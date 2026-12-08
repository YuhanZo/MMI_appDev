import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../../api'

const POLL_MS = 60_000

type Counts = { topics: number; notifications: number }

/** For the signed-in account: how many of its topics have unread replies (the sidebar
 * badge and the Unread tab) and how many notifications are unread (the bell). There are no
 * live updates, so it asks the server on sign-in, every minute, when the tab comes back
 * into view, and on `refresh()` (after a topic is opened or changed). Signed out both are
 * 0 and nothing is asked. */
export function useCommunityUnread(userId: number | null): Counts & { refresh: () => void } {
  const [count, setCount] = useState<({ userId: number } & Counts) | null>(null)
  const latest = useRef(0) // only the newest answer is applied

  const refresh = useCallback(() => {
    if (userId === null) return
    const ask = ++latest.current
    api
      .unreadCounts()
      .then((r) => ask === latest.current && setCount({ userId, topics: r.topics, notifications: r.notifications }))
      .catch(() => {}) // keep the last count; the next poll tries again
  }, [userId])

  useEffect(() => {
    if (userId === null) return
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, refresh])

  // Only the current account's count shows, so nothing carries over after switching.
  const mine = count !== null && count.userId === userId ? count : null
  return { topics: mine?.topics ?? 0, notifications: mine?.notifications ?? 0, refresh }
}
