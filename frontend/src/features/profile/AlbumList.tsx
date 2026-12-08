import type { InterviewHistoryItem } from '../../types'
import './album.css'
import { average, MODE_LABEL, shortDate, subtitle, tierOf } from './albumItems'

/** Rows shown on the profile; the rest are in the full album. */
export const PREVIEW_ROWS = 5

/**
 * The profile's look at the interview album: the latest few interviews as a list,
 * with the full album (the cards) one click away.
 */
export default function AlbumList({ history, onOpen }: { history: InterviewHistoryItem[]; onOpen: () => void }) {
  const latest = history
    .map((item, i) => ({ item, number: i + 1 }))
    .reverse()
    .slice(0, PREVIEW_ROWS)
  const collected = history.filter((item) => item.completed).length

  return (
    <section className="profile-overview-card album-skin album-preview" aria-label="Interview album">
      <div className="album-preview-head">
        <h2>Interview Album</h2>
        <span className="album-preview-count">
          {collected} collected · {history.length} started
        </span>
        <button type="button" className="album-open" onClick={onOpen}>
          Open album →
        </button>
      </div>
      {latest.length === 0 ? (
        <p className="profile-overview-note">Your first practice interview will appear here.</p>
      ) : (
        <ol className="album-rows">
          {latest.map(({ item, number }) => {
            const tier = tierOf(item)
            const avg = average(item.scores)
            return (
              <li
                key={item.id}
                className={`album-row mode-${item.mode} tier-${tier}`}
                aria-label={`No. ${number}: ${item.position}${item.company ? ` at ${item.company}` : ''}`}
              >
                <span className="album-row-bar" aria-hidden="true" />
                <span className="album-row-mini" aria-hidden="true" />
                <div className="album-row-text">
                  <p className="album-row-title">{item.position}</p>
                  <p className="album-row-sub">
                    {item.company ? `${subtitle(item)} · ${MODE_LABEL[item.mode]}` : MODE_LABEL[item.mode]}
                  </p>
                </div>
                <span className="album-row-score">
                  {tier === 'locked' ? 'Unfinished' : avg === null ? 'Done' : avg.toFixed(1)}
                  {tier === 'gold' && (
                    <span className="album-row-star" aria-hidden="true">
                      {' '}✦
                    </span>
                  )}
                </span>
                <span className="album-row-date">{shortDate(item.started_at, false)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
