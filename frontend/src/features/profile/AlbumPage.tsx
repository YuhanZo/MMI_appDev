import { useEffect, useMemo, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { InterviewHistoryItem } from '../../types'
import AlbumCard from './AlbumCard'
import { MODE_LABEL, tierOf, type Mode } from './albumItems'

type Filter = 'all' | Mode
const FILTERS: Filter[] = ['all', 'behavioral', 'technical', 'coding']

/**
 * The full interview album: a card for every practice interview, newest first, numbered
 * in the order they were started, filterable by type.
 */
export default function AlbumPage({ onBack }: { onBack: () => void }) {
  const [history, setHistory] = useState<InterviewHistoryItem[] | null>(null)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    let cancelled = false
    api
      .getInterviewHistory()
      .then((items) => !cancelled && setHistory(items))
      .catch(() => !cancelled && setError(true))
    return () => {
      cancelled = true
    }
  }, [])

  const numbered = useMemo(() => (history ?? []).map((item, i) => ({ item, number: i + 1 })).reverse(), [history])
  const shown = filter === 'all' ? numbered : numbered.filter(({ item }) => item.mode === filter)
  const collected = numbered.filter(({ item }) => item.completed).length
  const gold = numbered.filter(({ item }) => tierOf(item) === 'gold').length

  return (
    <div className="album-skin album-page">
      <div className="career-profile-heading">
        <button type="button" className="career-profile-back" onClick={onBack}>
          <Icon name="back" size={18} />
          Back to overview
        </button>
        <h1>Interview Album</h1>
      </div>

      {error ? (
        <p className="error" role="alert">Couldn't load your interviews. Is the backend running?</p>
      ) : history === null ? (
        <p className="profile-overview-note">Loading your album…</p>
      ) : (
        <>
          <div className="album-page-bar">
            <p className="album-page-stats">
              <span><b>{collected}</b> collected</span>
              <span><b>{numbered.length}</b> started</span>
              <span><b>{gold}</b> gold</span>
            </p>
            <div className="album-filters" role="group" aria-label="Interview type">
              {FILTERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  className={filter === value ? 'active' : ''}
                  onClick={() => setFilter(value)}
                >
                  {value === 'all' ? 'All' : MODE_LABEL[value]}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="profile-overview-note">
              {numbered.length === 0 ? 'Your first practice interview will appear here.' : 'No interviews of this type yet.'}
            </p>
          ) : (
            <ol className="album-grid">
              {shown.map(({ item, number }) => (
                <AlbumCard key={item.id} item={item} number={number} />
              ))}
            </ol>
          )}
          <p className="profile-overview-note album-legend">
            Gold: an average of 8 or more · Silver: 6 or more · Unfinished interviews show a lock.
          </p>
        </>
      )}
    </div>
  )
}
