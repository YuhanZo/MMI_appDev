import { useCallback, useEffect, useState } from 'react'
import * as api from '../../api'
import TypingTitle from '../../TypingTitle'
import { Icon, type IconName } from '../../icons'
import type {
  Application,
  InterviewHistoryItem,
  Job,
  JourneySummary,
  PostSummary,
  ResumeVersions,
} from '../../types'
import { STATUS_LABEL, STATUSES } from '../applications/statuses'
import { useAuth } from '../auth/authContext'
import { WEEKLY_GOAL } from '../interview/weeklyGoal'
import CompanyLogo from '../jobs/CompanyLogo'
import { dayKey, sessionsByDay, streaks } from '../profile/practiceActivity'
import { useProfile } from '../profile/profileContext'
import { greeting } from './greeting'
import './home.css'

export type HomeTarget =
  | { to: 'jobs' | 'behavioral' | 'technical' | 'applications' | 'profile' | 'community' }
  | { to: 'job'; job: Job }
  | { to: 'resume'; open?: 'editor' | 'mentor' }
  | { to: 'post'; postId: number }

const QUICK: { label: string; icon: IconName; to: 'jobs' | 'behavioral' | 'technical' }[] = [
  { label: 'Find jobs', icon: 'work', to: 'jobs' },
  { label: 'Practice behavioral', icon: 'mic', to: 'behavioral' },
  { label: 'Practice technical', icon: 'search', to: 'technical' },
]

// Each card loads on its own; a card that can't load shows a short line instead.
type Load<T> = T | 'loading' | 'error'

interface Mine {
  history: Load<InterviewHistoryItem[]>
  summary: Load<JourneySummary>
  checkedInToday: boolean | null
  applications: Load<Application[]>
  resume: Load<ResumeVersions>
}

const EMPTY_MINE: Mine = {
  history: 'loading',
  summary: 'loading',
  checkedInToday: null,
  applications: 'loading',
  resume: 'loading',
}

/** Monday 00:00 of this week, in the browser's time zone. */
function startOfWeek(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

const average = (scores: number[]) => (scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null)

function settle<T>(promise: Promise<T>, set: (value: Load<T>) => void) {
  promise.then(set, () => set('error'))
}

/**
 * Home: a personal dashboard. The sidebar already lists the pages, so Home shows what only
 * it can: this week's practice, applications, new jobs, the resume in use and the
 * community's top topics. Loaded each time Home is shown.
 */
export default function HomeDashboard({ active, onOpen }: { active: boolean; onOpen: (target: HomeTarget) => void }) {
  const { user, requireSignIn } = useAuth()
  const { profile } = useProfile()
  const userId = user?.id ?? null

  const [mine, setMine] = useState<{ userId: number | null; data: Mine }>({ userId, data: EMPTY_MINE })
  const [jobs, setJobs] = useState<Load<Job[]>>('loading')
  const [posts, setPosts] = useState<Load<PostSummary[]>>('loading')

  const setPart = useCallback(
    <K extends keyof Mine>(key: K) =>
      (value: Mine[K]) =>
        setMine((m) => ({ userId, data: { ...(m.userId === userId ? m.data : EMPTY_MINE), [key]: value } })),
    [userId],
  )

  useEffect(() => {
    if (!active) return
    settle(
      api.jobFeed().then((feed) => {
        const seen = new Set<string>()
        return feed.rows
          .flatMap((row) => row.jobs)
          .filter((job) => !seen.has(job.id) && seen.add(job.id))
          .slice(0, 4)
      }),
      setJobs,
    )
    settle(
      api.listPosts({ section: null, q: '', sort: 'hot' }, 0, 3).then((page) => page.items),
      setPosts,
    )
  }, [active])

  useEffect(() => {
    if (!active || userId === null) return
    settle(api.getInterviewHistory(), setPart('history'))
    settle(api.getJourneySummary(), setPart('summary'))
    settle(api.listApplications(), setPart('applications'))
    settle(api.listResumeVersions(), setPart('resume'))
    const today = dayKey(new Date())
    api
      .getJourneyMonth(today.slice(0, 7))
      .then((month) => setPart('checkedInToday')(month.days.some((d) => d.day === today && d.checked_in)))
      .catch(() => setPart('checkedInToday')(null))
  }, [active, userId, setPart])

  const data = mine.userId === userId ? mine.data : EMPTY_MINE
  const name = (user?.name || profile?.name || '').trim().split(/\s+/)[0] || user?.username
  const history = Array.isArray(data.history) ? data.history : []
  const streak = streaks(sessionsByDay(history)).current

  return (
    <div className="home">
      <div className="home-hello">
        <TypingTitle className="home-title" text={user ? `${greeting()}, ${name}` : 'Welcome to Career Assistant'} />
        {user && (
          <div className="home-hello-tags">
            {Array.isArray(data.history) && (
              <span className="home-tag">
                <Icon name="flame" size={15} />
                <b>{streak}-day</b> streak
              </span>
            )}
            {data.checkedInToday && (
              <span className="home-tag ok">
                <Icon name="check" size={15} />
                Checked in today
              </span>
            )}
          </div>
        )}
      </div>

      <div className="home-quick">
        {QUICK.map((q) => (
          <button key={q.to} type="button" onClick={() => onOpen({ to: q.to })}>
            <Icon name={q.icon} size={18} />
            {q.label}
          </button>
        ))}
      </div>

      <div className="home-cards">
        {user ? (
          <>
            <WeekCard history={data.history} summary={data.summary} onOpen={onOpen} />
            <ApplicationsCard applications={data.applications} onOpen={onOpen} />
          </>
        ) : (
          <section className="home-card home-signin" aria-label="Your progress">
            <Card title="Your progress" icon="chart" />
            <p className="home-muted">
              Sign in to see this week&apos;s practice, your applications and the resume in use here.
            </p>
            <button type="button" className="btn-filled" onClick={() => void requireSignIn()}>
              Sign in
            </button>
          </section>
        )}

        <section className="home-card home-wide" aria-label="New jobs for you">
          <Card title="New jobs for you" icon="work" more="See all" onMore={() => onOpen({ to: 'jobs' })} />
          {jobs === 'loading' ? (
            <p className="home-muted">Loading jobs…</p>
          ) : jobs === 'error' || jobs.length === 0 ? (
            <p className="home-muted">No recommended jobs right now. Try a search in Job Search.</p>
          ) : (
            <ul className="home-jobs">
              {jobs.map((job) => (
                <li key={job.id}>
                  <button type="button" className="home-job" onClick={() => onOpen({ to: 'job', job })}>
                    <span className="home-job-top">
                      <CompanyLogo job={job} />
                      <span className="home-job-company">{job.company}</span>
                      {isNew(job) && <span className="home-new">New</span>}
                    </span>
                    <span className="home-job-title">{job.title}</span>
                    <span className="home-muted small">{[job.location, job.posted_at].filter(Boolean).join(' · ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {user && <ResumeCard resume={data.resume} onOpen={onOpen} />}

        <section className={`home-card${user ? '' : ' home-wide'}`} aria-label="From the community">
          <Card title="From the community" icon="comment" more="Community" onMore={() => onOpen({ to: 'community' })} />
          {posts === 'loading' ? (
            <p className="home-muted">Loading topics…</p>
          ) : posts === 'error' || posts.length === 0 ? (
            <p className="home-muted">No topics yet. Start one in the Community.</p>
          ) : (
            <ul className="home-posts">
              {posts.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onOpen({ to: 'post', postId: p.id })}>
                    <span>
                      <b>{p.title}</b>
                    </span>
                    <span className="home-muted small">
                      {p.comments} {p.comments === 1 ? 'reply' : 'replies'} · {p.views} views
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

/** Posted in the last three days, as the Job Search cards mark it. */
function isNew(job: Job) {
  if (!job.posted_at_utc) return false
  return Date.now() - new Date(job.posted_at_utc).getTime() < 3 * 24 * 3600 * 1000
}

function Card({
  title,
  icon,
  more,
  onMore,
}: {
  title: string
  icon: IconName
  more?: string
  onMore?: () => void
}) {
  return (
    <div className="home-card-head">
      <h2>
        <Icon name={icon} size={19} />
        {title}
      </h2>
      {more && onMore && (
        <button type="button" className="home-more" onClick={onMore}>
          {more} ›
        </button>
      )}
    </div>
  )
}

function WeekCard({
  history,
  summary,
  onOpen,
}: {
  history: Load<InterviewHistoryItem[]>
  summary: Load<JourneySummary>
  onOpen: (target: HomeTarget) => void
}) {
  const since = startOfWeek()
  const thisWeek = Array.isArray(history) ? history.filter((h) => new Date(h.started_at) >= since) : []
  const answered = thisWeek.filter((h) => h.mode !== 'coding').reduce((n, h) => n + h.answered, 0)
  const solved = thisWeek.filter((h) => h.mode === 'coding' && h.completed).length
  const done = typeof summary === 'object' ? summary.this_week.interviews : thisWeek.filter((h) => h.completed).length
  const avg = typeof summary === 'object' ? summary.this_week.average_score : null
  const lastAvg = typeof summary === 'object' ? summary.last_week.average_score : null
  const change = avg !== null && lastAvg !== null ? avg - lastAvg : null
  const last = Array.isArray(history) && history.length ? history[history.length - 1] : null
  const lastScore = last ? average(last.scores) : null

  return (
    <section className="home-card" aria-label="This week">
      <Card title="This week" icon="chart" more="Profile" onMore={() => onOpen({ to: 'profile' })} />
      {history === 'loading' ? (
        <p className="home-muted">Loading…</p>
      ) : history === 'error' ? (
        <p className="home-muted">Couldn&apos;t load your practice.</p>
      ) : (
        <>
          <div className="home-week-top">
            <strong>{done}</strong>
            <span>of {WEEKLY_GOAL} practice sessions</span>
          </div>
          <div className="home-week-bar" aria-hidden="true">
            {Array.from({ length: WEEKLY_GOAL }, (_, i) => (
              <i key={i} className={i < done ? 'on' : ''} />
            ))}
          </div>
          <dl className="home-stats">
            <div>
              <dt>Average score</dt>
              <dd>
                {avg === null ? '—' : avg.toFixed(1)}
                {change !== null && change !== 0 && (
                  <span className={change > 0 ? 'home-up' : 'home-down'}>
                    {change > 0 ? '↑' : '↓'} {Math.abs(change).toFixed(1)}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Questions answered</dt>
              <dd>{answered}</dd>
            </div>
            <div>
              <dt>Coding solved</dt>
              <dd>{solved}</dd>
            </div>
          </dl>
          {last ? (
            <div className="home-last">
              <span>
                Last:{' '}
                <b>{last.mode === 'coding' ? `${last.position} (coding)` : `${last.company} · ${last.position}`}</b>
              </span>
              <span>
                {shortDay(last.started_at)}
                {lastScore !== null && ` · ${lastScore.toFixed(1)}`}
              </span>
            </div>
          ) : (
            <p className="home-last home-muted">No practice yet. Try a behavioral or technical interview.</p>
          )}
        </>
      )}
    </section>
  )
}

function ApplicationsCard({
  applications,
  onOpen,
}: {
  applications: Load<Application[]>
  onOpen: (target: HomeTarget) => void
}) {
  const list = Array.isArray(applications) ? applications : []
  // The pinned one (latest pinned first), else the one changed most recently.
  const top =
    [...list].filter((a) => a.pinned_at).sort((a, b) => b.pinned_at!.localeCompare(a.pinned_at!))[0] ??
    [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]

  return (
    <section className="home-card" aria-label="Applications">
      <Card
        title="Applications"
        icon="assignment"
        more={list.length ? `All ${list.length}` : 'Open'}
        onMore={() => onOpen({ to: 'applications' })}
      />
      {applications === 'loading' ? (
        <p className="home-muted">Loading…</p>
      ) : applications === 'error' ? (
        <p className="home-muted">Couldn&apos;t load your applications.</p>
      ) : list.length === 0 ? (
        <p className="home-muted">
          No applications yet.{' '}
          <button type="button" className="home-link" onClick={() => onOpen({ to: 'applications' })}>
            Add one
          </button>
        </p>
      ) : (
        <>
          <ul className="home-pipe">
            {STATUSES.map((s) => (
              <li key={s}>
                <b>{list.filter((a) => a.status === s).length}</b>
                <span>{STATUS_LABEL[s]}</span>
              </li>
            ))}
          </ul>
          {top && (
            <button type="button" className="home-pinned" onClick={() => onOpen({ to: 'applications' })}>
              {top.pinned_at && <Icon name="pin" size={16} />}
              <span className="home-grow">
                <b>{top.company}</b> · {top.role}
              </span>
              <span className={`home-status status-${top.status}`}>{STATUS_LABEL[top.status]}</span>
            </button>
          )}
        </>
      )}
    </section>
  )
}

function ResumeCard({ resume, onOpen }: { resume: Load<ResumeVersions>; onOpen: (target: HomeTarget) => void }) {
  const current = typeof resume === 'object' ? resume.versions.find((v) => v.id === resume.current_id) : undefined
  const count = typeof resume === 'object' ? resume.versions.length : 0
  const label = current
    ? current.note || (current.file_name ? current.file_name : current.source === 'edit' ? 'Edited' : 'Your resume')
    : null

  return (
    <section className="home-card" aria-label="Resume">
      <Card title="Resume" icon="file" more="Resume Studio" onMore={() => onOpen({ to: 'resume' })} />
      {resume === 'loading' ? (
        <p className="home-muted">Loading…</p>
      ) : resume === 'error' ? (
        <p className="home-muted">Couldn&apos;t load your resume.</p>
      ) : (
        <>
          <div className="home-resume">
            <span className="home-resume-thumb" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
            {current ? (
              <span>
                <b>{label}</b>
                <span className="home-muted small">
                  In use · saved {shortDay(current.created_at)} · {count} {count === 1 ? 'version' : 'versions'}
                </span>
              </span>
            ) : (
              <span className="home-muted">No resume yet. Upload a PDF or make one online.</span>
            )}
          </div>
          <div className="home-row-actions">
            <button type="button" className="btn-filled" onClick={() => onOpen({ to: 'resume', open: 'editor' })}>
              Edit online
            </button>
            {current && (
              <button type="button" className="btn-outline" onClick={() => onOpen({ to: 'resume', open: 'mentor' })}>
                Ask AI Mentor
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
