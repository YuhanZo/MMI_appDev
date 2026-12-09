import { useEffect, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { JourneySummary, WeekStats } from '../../types'
import BadgeMedal from './BadgeMedal'
import { BADGE_INFO, progressText, weekLine } from './badges'
import './badges.css'

const longDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

/** "↑ 2", "↓ 0.4" or "—": this week against last. */
function Change({ now, then, decimals = 0 }: { now: number | null; then: number | null; decimals?: number }) {
  if (now === null || then === null || now === then) return <span className="week-change flat">—</span>
  const up = now > then
  const by = Math.abs(now - then).toFixed(decimals)
  return (
    <span className={`week-change ${up ? 'up' : 'down'}`}>
      <span aria-hidden="true">{up ? '↑' : '↓'}</span>
      <span className="visually-hidden">{up ? 'up' : 'down'}</span> {by}
    </span>
  )
}

function ThisWeek({ week, last }: { week: WeekStats; last: WeekStats }) {
  const rows: [string, number | null, number | null, number][] = [
    ['Interviews', week.interviews, last.interviews, 0],
    ['Average score', week.average_score, last.average_score, 1],
    ['Check-ins', week.check_ins, last.check_ins, 0],
    ['Applications', week.applications, last.applications, 0],
  ]
  return (
    <section className="profile-overview-card week-card" aria-label="This week">
      <h2>This Week</h2>
      <dl>
        {rows.map(([label, now, then, decimals]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{now === null ? '—' : now.toFixed(decimals)}</dd>
            <Change now={now} then={then} decimals={decimals} />
          </div>
        ))}
      </dl>
      <p className="week-line">{weekLine(week, last)}</p>
    </section>
  )
}

/**
 * The badges page, opened from the profile: this week against last, then all twelve badges,
 * earned ones with the day they were earned, the rest with how far along they are.
 */
export default function BadgesPage({ onBack }: { onBack: () => void }) {
  const [summary, setSummary] = useState<JourneySummary | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .getJourneySummary()
      .then((s) => !cancelled && setSummary(s))
      .catch(() => !cancelled && setError(true))
    return () => {
      cancelled = true
    }
  }, [])

  const earned = summary?.badges.filter((b) => b.earned_on).length ?? 0

  return (
    <div className="badges-page">
      <div className="career-profile-heading">
        <button type="button" className="career-profile-back" onClick={onBack}>
          <Icon name="back" size={18} />
          Back to overview
        </button>
        <h1>Badges</h1>
      </div>

      {error ? (
        <p className="error" role="alert">
          Couldn't load your badges. Is the backend running?
        </p>
      ) : summary === null ? (
        <p className="profile-overview-note">Loading your badges…</p>
      ) : (
        <div className="badges-layout">
          <ThisWeek week={summary.this_week} last={summary.last_week} />
          <section className="profile-overview-card badges-card" aria-label="Badges">
            <h2>
              Badges <span className="badges-earned">{earned} of {summary.badges.length} earned</span>
            </h2>
            <ul className="badges-wall">
              {summary.badges.map((badge) => {
                const info = BADGE_INFO[badge.id]
                const isEarned = badge.earned_on !== null
                return (
                  <li key={badge.id} className={`badge-item${isEarned ? ' earned' : ' locked'}`} title={info.how}>
                    <BadgeMedal emblem={badge.id} earned={isEarned} />
                    <span className="badge-name">{info.name}</span>
                    {isEarned ? (
                      <span className="badge-detail">{longDate(badge.earned_on!)}</span>
                    ) : (
                      <>
                        <span className="badge-detail">{progressText(badge)}</span>
                        <span className="badge-bar" aria-hidden="true">
                          <span style={{ width: `${Math.min(100, (badge.progress / badge.goal) * 100)}%` }} />
                        </span>
                      </>
                    )}
                    <span className="visually-hidden">{isEarned ? 'Earned.' : `Locked. ${info.how}`}</span>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}
