import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../../api'

const POLL_MS = 60_000

/** How many of the signed-in account's topics have unread replies, for the sidebar badge
 * and the Community's Unread button. There are no live updates, so it asks the server on
 * sign-in, every minute, when the tab comes back into view, and on `refresh()` (after a
 * topic is opened or changed). Signed out it is 0 and nothing is asked. */
export function useUnreadTopics(userId: number | null): { topics: number; refresh: () => void } {
  const [count, setCount] = useState<{ userId: number; topics: number } | null>(null)
  const latest = useRef(0) // only the newest answer is applied

  const refresh = useCallback(() => {
    if (userId === null) return
    const ask = ++latest.current
    api
      .unreadTopics()
      .then((r) => ask === latest.current && setCount({ userId, topics: r.topics }))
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
  return { topics: count !== null && count.userId === userId ? count.topics : 0, refresh }
}
