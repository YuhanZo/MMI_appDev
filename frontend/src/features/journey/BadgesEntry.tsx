import { useEffect, useState } from 'react'
import * as api from '../../api'
import BadgeMedal from './BadgeMedal'

/** The profile's way into the badges: one classic medal, how many are earned, and an arrow. */
export default function BadgesEntry({ onOpen }: { onOpen: () => void }) {
  const [earned, setEarned] = useState<{ count: number; of: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getJourneySummary()
      .then((s) => !cancelled && setEarned({ count: s.badges.filter((b) => b.earned_on).length, of: s.badges.length }))
      .catch(() => {}) // the entry still opens the page, which says what went wrong
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <button type="button" className="badges-entry" onClick={onOpen}>
      <BadgeMedal emblem="classic" earned size="small" />
      <span className="badges-entry-name">Badges</span>{' '}
      {earned && (
        <span className="badges-entry-count">
          {earned.count} / {earned.of}
        </span>
      )}
      <span className="badges-entry-arrow" aria-hidden="true">
        →
      </span>
    </button>
  )
}
