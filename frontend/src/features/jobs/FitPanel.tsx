import { Icon } from '../../icons'
import type { JobSearchState } from './useJobSearch'

/** The open job's fit analysis: waiting, error with Retry, or the result. Signed out,
 * or without a profile, it says what's needed first. */
export default function FitPanel({ js, onOpenProfile }: { js: JobSearchState; onOpenProfile: () => void }) {
  const { fit, analyzing, waiting, fitError, fitNeeds } = js

  return (
    <aside className="fit-panel" aria-label="Fit analysis" aria-busy={analyzing || waiting}>
      <p className="fit-for">
        <Icon name="sparkle" size={18} />
        Your fit
      </p>

      {fitNeeds === 'sign-in' && (
        <>
          <p className="empty">Sign in to see how well you fit this job.</p>
          <button type="button" className="btn-filled" onClick={js.signInForFit}>
            Sign in
          </button>
        </>
      )}
      {fitNeeds === 'profile' && (
        <>
          <p className="empty">Add your skills and experience to your profile to see how well you fit this job.</p>
          <button type="button" className="btn-outline" onClick={onOpenProfile}>
            Open My Profile
          </button>
        </>
      )}

      {analyzing && <p className="empty">Analyzing your fit…</p>}
      {waiting && (
        <p className="empty" role="status">
          Waiting for the current analysis to finish…
        </p>
      )}

      {fitError && (
        <>
          <p className="error" role="alert">
            {fitError}
          </p>
          <button type="button" className="btn-outline" onClick={js.retry}>
            Retry
          </button>
        </>
      )}

      {fit && (
        <>
          <p className="fit-summary">{fit.summary}</p>
          <div className="fit-sections">
            <FitList title="Strengths" tone="good" items={fit.strengths} />
            <FitList title="Gaps" tone="warn" items={fit.gaps} />
            <FitList title="Recommendations" items={fit.recommendations} />
          </div>
        </>
      )}
    </aside>
  )
}

function FitList({ title, items, tone }: { title: string; items: string[]; tone?: 'good' | 'warn' }) {
  return (
    <div className={`tile${tone ? ` tile-${tone}` : ''}`}>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}
