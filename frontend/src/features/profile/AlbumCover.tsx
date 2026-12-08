import type { InterviewHistoryItem } from '../../types'
import AlbumCard from './AlbumCard'
import './album.css'

/** Cards fanned out on the cover: the latest few. */
const COVER_CARDS = 3

/**
 * The profile's way into the interview album: its latest cards fanned out on a cover.
 * The whole cover opens the album.
 */
export default function AlbumCover({ history, onOpen }: { history: InterviewHistoryItem[]; onOpen: () => void }) {
  const latest = history
    .map((item, i) => ({ item, number: i + 1 }))
    .slice(-COVER_CARDS)
    .reverse()

  return (
    <section className="profile-overview-card album-skin album-cover" aria-label="Interview album">
      <h2>Interview Album</h2>
      {latest.length === 0 ? (
        <div className="album-fan empty" aria-hidden="true">
          {Array.from({ length: COVER_CARDS }, (_, i) => (
            <span key={i} className="album-fan-blank" />
          ))}
        </div>
      ) : (
        // The newest card sits on top, in the middle.
        <ol className={`album-fan count-${latest.length}`} aria-hidden="true">
          {latest.map(({ item, number }) => (
            <AlbumCard key={item.id} item={item} number={number} />
          ))}
        </ol>
      )}
      {latest.length === 0 && <p className="profile-overview-note album-cover-empty">Your first interview becomes a card.</p>}
      {/* Stretched over the whole cover, so a click anywhere on it opens the album */}
      <button type="button" className="album-open album-cover-open" onClick={onOpen}>
        Open album →
      </button>
    </section>
  )
}
