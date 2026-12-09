import { Icon } from '../../icons'
import type { Job, JobFeedRow } from '../../types'
import CompanyLogo from './CompanyLogo'
import { CARDS_PER_ROW, isNew } from './feed'

/** "Internship · $28–$34 an hour" */
function facts(job: Job): string {
  return [job.salary, job.employment_type].filter(Boolean).join(' · ')
}

const WORK_MODEL_LABELS: Record<string, string> = { onsite: 'Onsite', hybrid: 'Hybrid', remote: 'Remote' }

/** "Columbus, OH (Hybrid)", unless the location already says it. */
function place(job: Job): string {
  const model = job.work_model ? WORK_MODEL_LABELS[job.work_model] : ''
  return model && !job.location.includes(`(${model})`) ? `${job.location} (${model})` : job.location
}

/** Rows of recommended jobs shown before any search, four cards a row. */
export default function JobFeed({
  rows,
  isSaved,
  onToggleSave,
  onOpen,
  onSeeAll,
}: {
  rows: JobFeedRow[]
  isSaved: (job: Job) => boolean
  onToggleSave: (job: Job) => void
  onOpen: (job: Job) => void
  onSeeAll: (row: JobFeedRow) => void
}) {
  return (
    <div className="job-feed">
      {rows
        .filter((row) => row.jobs.length > 0)
        .map((row) => (
          <section key={row.key} className="feed-row" aria-labelledby={`feed-${row.key}`}>
            <div className="feed-row-head">
              <h2 id={`feed-${row.key}`}>
                {row.title} <span className="feed-row-sub">· {row.subtitle}</span>
              </h2>
              <button type="button" className="feed-see-all" onClick={() => onSeeAll(row)}>
                See all ({row.jobs.length}) ›
              </button>
            </div>
            <ul className="feed-cards" aria-label={row.title}>
              {row.jobs.slice(0, CARDS_PER_ROW).map((job) => (
                <li key={job.id} className="feed-card">
                  <span className="feed-card-top">
                    <CompanyLogo job={job} />
                    <span className="feed-card-company">{job.company}</span>
                  </span>
                  <button type="button" className="feed-card-open" onClick={() => onOpen(job)}>
                    {job.title}
                  </button>
                  {facts(job) && <span className="feed-card-meta">{facts(job)}</span>}
                  <span className="feed-card-meta">{place(job)}</span>
                  <span className="feed-card-foot">
                    {isNew(job) && <span className="feed-new">New</span>}
                    {job.posted_at}
                  </span>
                  <button
                    type="button"
                    className="feed-card-save"
                    aria-pressed={isSaved(job)}
                    aria-label={`Save ${job.title} at ${job.company}`}
                    onClick={() => onToggleSave(job)}
                  >
                    <Icon name={isSaved(job) ? 'bookmark' : 'bookmarkOutline'} size={18} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  )
}
