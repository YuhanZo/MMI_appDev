import { useId } from 'react'
import type { InterviewHistoryItem } from '../../types'
import { average, MODE_LABEL, pad, shortDate, subtitle, tierOf, TIER_NAME, type Mode } from './albumItems'
import './album.css'

export function ModeEmblem({ mode }: { mode: Mode }) {
  return (
    <svg className="album-emblem" viewBox="0 0 60 60" aria-hidden="true">
      {mode === 'behavioral' && (
        <>
          <path d="M10 14h40a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H26l-10 9v-9h-6a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="20" cy="29" r="2.5" fill="currentColor" />
          <circle cx="30" cy="29" r="2.5" fill="currentColor" />
          <circle cx="40" cy="29" r="2.5" fill="currentColor" />
        </>
      )}
      {mode === 'technical' && (
        <>
          <rect x="14" y="14" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="23" y="23" width="14" height="14" rx="2" fill="currentColor" />
          <path d="M20 6v8M30 6v8M40 6v8M20 46v8M30 46v8M40 46v8M6 20h8M6 30h8M6 40h8M46 20h8M46 30h8M46 40h8" stroke="currentColor" strokeWidth="2.5" />
        </>
      )}
      {mode === 'coding' && (
        <path d="M22 14 8 30l14 16M38 14l14 16-14 16M34 10 26 50" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

function LockEmblem() {
  return (
    <svg className="album-emblem album-lock" viewBox="0 0 44 44" aria-hidden="true">
      <rect x="8" y="19" width="28" height="21" rx="4" fill="currentColor" />
      <path d="M14 19v-5a8 8 0 0 1 16 0v5" fill="none" stroke="currentColor" strokeWidth="3.5" />
      <path d="M22 26l3 3-3 3-3-3z" className="album-lock-key" />
    </svg>
  )
}

/** The circle of small capitals around the emblem. */
function Ring({ text }: { text: string }) {
  const id = `album-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg className="album-ring" viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <path id={id} d="M64 64 m-52 0 a52 52 0 1 1 104 0 a52 52 0 1 1 -104 0" />
      </defs>
      <circle cx="64" cy="64" r="44" className="album-ring-dots" />
      <text>
        <textPath href={`#${id}`}>{text}</textPath>
      </text>
    </svg>
  )
}

/** One collected interview, drawn as a card: its type, number, role, company, date and average. */
export default function AlbumCard({ item, number }: { item: InterviewHistoryItem; number: number }) {
  const tier = tierOf(item)
  const avg = average(item.scores)
  const label = MODE_LABEL[item.mode]
  const ring = `${label} · Interview · No. ${pad(number)} · ${label} · Interview ·`.toUpperCase()
  const stars = tier === 'gold' ? '✦✦✦' : tier === 'silver' ? '✦✦' : '✦'
  return (
    <li
      className={`album-card mode-${item.mode} tier-${tier}`}
      aria-label={`No. ${number}: ${item.position}${item.company ? ` at ${item.company}` : ''}`}
    >
      <div className="album-card-ribbon" aria-hidden="true">
        <span>{label}</span>
      </div>
      <div className="album-card-face">
        <span className="album-card-frame" aria-hidden="true" />
        <Ring text={ring} />
        {tier === 'locked' ? <LockEmblem /> : <ModeEmblem mode={item.mode} />}
        <span className="album-card-number">No. {pad(number)}</span>
        <div className="album-card-text">
          <p className="album-card-title">{item.position}</p>
          <p className="album-card-company">{subtitle(item)}</p>
        </div>
        <div className="album-card-foot">
          <span>
            {shortDate(item.started_at)}
            <br />
            {tier === 'locked' ? (
              <span className="album-card-status">
                {item.mode === 'coding' ? 'Unfinished' : `Unfinished · ${item.answered}/5`}
              </span>
            ) : (
              <>
                <span className="album-card-stars" aria-hidden="true">
                  {stars}
                </span>
                <span className="visually-hidden">{TIER_NAME[tier]}</span>
              </>
            )}
          </span>
          {tier !== 'locked' && avg !== null && (
            <span className="album-card-score">
              {avg.toFixed(1)}
              <small>/10</small>
            </span>
          )}
        </div>
      </div>
      <span className="album-card-corner" aria-hidden="true" />
    </li>
  )
}
