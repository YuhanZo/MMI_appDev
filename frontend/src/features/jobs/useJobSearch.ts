import { useEffect, useRef, useState } from 'react'
import * as api from '../../api'
import { useAuth } from '../auth/authContext'
import { useProfile } from '../profile/profileContext'
import { toUserProfile } from '../profile/profileStorage'
import type { FitAnalysisResult, Job, JobFeedRow, JobSearchRequest, JobSummary } from '../../types'

// Aivana allows 20 requests a minute and only a few at once (seen as "per-minute
// request limit reached" and "Too many requests are running at once").
const RATE_LIMIT_MESSAGE =
  'Aivana is busy right now: it allows 20 analyses a minute and only a few at once. Wait a moment, then retry.'

function isRateLimited(e: unknown): boolean {
  const code = e instanceof api.ApiError ? (e.code ?? '') : ''
  return /limit/i.test(code) || /limit reached|too many requests/i.test(String(e))
}

const DEFAULT_FILTERS: JobSearchRequest = {
  location: 'Columbus, OH',
  job_functions: [],
  experience_levels: [],
  job_types: [],
  work_models: [],
}

// Used by JobSearchView; the view stays mounted when hidden, so results survive switching views.
export function useJobSearch() {
  const [filters, setFilters] = useState<JobSearchRequest>(DEFAULT_FILTERS)
  // The latest profile, read when an analysis starts (so edits apply to the next one).
  // Fit analysis needs an account with a profile: each one is an Aivana call.
  const { user, requireSignIn } = useAuth()
  const { profile, loading: profileLoading } = useProfile()
  const profileRef = useRef(profile)
  profileRef.current = profile
  const fitNeeds: 'sign-in' | 'profile' | null = !user ? 'sign-in' : !profile && !profileLoading ? 'profile' : null

  // Filter changes only update the filters; the Search button runs the search.
  function applyFilter<K extends keyof JobSearchRequest>(key: K, value: JobSearchRequest[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  // The free-text description is sent as the search text (the request's single job
  // function); JSearch takes natural language, so it's passed on as written.
  const description = filters.job_functions[0] ?? ''
  function setDescription(text: string) {
    setFilters((prev) => ({ ...prev, job_functions: text ? [text] : [] }))
  }

  const canSearch = description.trim() !== ''

  const [jobs, setJobs] = useState<Job[]>([])
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  // Recommendations shown before any search. The rows are shared by every user and
  // cached by the backend, but each one can still cost a JSearch request, so they're
  // asked for once, when the page is first opened (it is mounted while hidden).
  const [feed, setFeed] = useState<JobFeedRow[] | null>(null)
  const [feedError, setFeedError] = useState('')
  const feedRequested = useRef(false)
  // A row opened with "See all": its whole list replaces the feed.
  const [browsing, setBrowsing] = useState<JobFeedRow | null>(null)

  function loadFeed() {
    if (feedRequested.current) return
    feedRequested.current = true
    api.jobFeed().then(
      (res) => setFeed(res.rows),
      (e) => {
        setFeed([])
        setFeedError(`Couldn't load recommended jobs: ${String(e)}`)
      },
    )
  }

  // Back from search results or a row's list to the recommendations.
  function showFeed() {
    setBrowsing(null)
    setSearched(false)
    setJobs([])
    setSearchError('')
  }

  const [selected, setSelected] = useState<Job | null>(null)
  const selectedRef = useRef<Job | null>(null)
  selectedRef.current = selected
  const [fit, setFit] = useState<FitAnalysisResult | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [fitError, setFitError] = useState('')

  // Key of the analysis the panel is waiting for. A response for any other key --
  // another job, or the same job with older content or an older profile -- is stale
  // and ignored.
  const pendingKey = useRef<string | null>(null)

  // Finished analyses, keyed by the exact request sent (the whole job + profile). Each
  // live analysis is a rate-limited Aivana call (20/min), so re-opening a job reuses
  // its result; if anything sent would differ -- an edited profile, or a job whose
  // title/description changed under the same id -- the key differs and the job is
  // analyzed again. Failures aren't stored, so clicking again retries.
  const analyses = useRef(new Map<string, FitAnalysisResult>())
  // Requests still running, by the same key: clicking a job again while it is being
  // analyzed joins that request instead of starting (and paying for) another.
  const inFlight = useRef(new Map<string, Promise<FitAnalysisResult>>())
  // Aivana also caps how many requests run at once, so only one analysis runs at a
  // time. A job clicked meanwhile waits here; only the latest click is kept, and it
  // starts when the running analysis finishes.
  const queued = useRef<Job | null>(null)

  function startQueued() {
    const next = queued.current
    if (next && inFlight.current.size === 0) {
      queued.current = null
      void analyze(next)
    }
  }

  async function analyze(job: Job) {
    setSelected(job)
    setFitError('')

    if (!profileRef.current) {
      // Signed out or no profile yet: the panel says what's needed (fitNeeds), and the
      // analysis starts once it's there (see the effect below).
      pendingKey.current = null
      setFit(null)
      setAnalyzing(false)
      setWaiting(false)
      return
    }
    const request = { job, user_profile: toUserProfile(profileRef.current) }
    const key = JSON.stringify(request)
    pendingKey.current = key

    const cached = analyses.current.get(key)
    let running = inFlight.current.get(key)
    if (!cached && !running && inFlight.current.size > 0) {
      queued.current = job
      setFit(null)
      setAnalyzing(false)
      setWaiting(true)
      return
    }
    queued.current = null
    setWaiting(false)

    if (cached) {
      setFit(cached)
      setAnalyzing(false)
      return
    }

    setFit(null)
    setAnalyzing(true)
    if (!running) {
      running = api.fitAnalysis(request)
      inFlight.current.set(key, running)
      running
        .then((result) => analyses.current.set(key, result), () => {}) // failures aren't stored
        .finally(() => {
          inFlight.current.delete(key)
          startQueued()
        })
    }
    try {
      const result = await running
      if (pendingKey.current === key) setFit(result)
    } catch (e) {
      if (pendingKey.current === key) {
        setFitError(isRateLimited(e) ? RATE_LIMIT_MESSAGE : `Couldn't analyze this job: ${String(e)}`)
      }
    } finally {
      if (pendingKey.current === key) setAnalyzing(false)
    }
  }

  // Opening a job shows its page and starts (or reuses) its fit analysis.
  function open(job: Job) {
    void analyze(job)
    // Not summarized yet (e.g. opened before the prefetch got to it): do it now.
    if (!summaries[summaryKey(job)]) void summarize(job)
  }

  // Back to the list. An analysis still running keeps going and is kept for when the
  // job is opened again; it just no longer updates the page.
  function close() {
    pendingKey.current = null
    queued.current = null // a job waiting its turn would otherwise reopen when it starts
    setSelected(null)
    setFit(null)
    setFitError('')
    setAnalyzing(false)
    setWaiting(false)
  }

  // Posting summaries, by job (id + description, so changed content gets a new one).
  // 'failed' means the page shows the description as written.
  const [summaries, setSummaries] = useState<Record<string, JobSummary | 'failed'>>({})
  const summarizing = useRef(new Set<string>())
  const searchRun = useRef(0)

  function summarize(job: Job): Promise<void> {
    const key = summaryKey(job)
    if (summarizing.current.has(key)) return Promise.resolve()
    summarizing.current.add(key)
    return api
      .summarizeJob(job)
      .then(
        (summary) => setSummaries((prev) => ({ ...prev, [key]: summary })),
        () => setSummaries((prev) => ({ ...prev, [key]: 'failed' })),
      )
      .finally(() => summarizing.current.delete(key))
  }

  // Right after a search, summarize the results one at a time (the summary model limits
  // requests per minute), so most are ready before they're opened. A newer search stops it.
  async function prefetchSummaries(results: Job[], run: number) {
    for (const job of results) {
      if (searchRun.current !== run) return
      await summarize(job)
    }
  }

  function summaryOf(job: Job): JobSummary | 'failed' | 'loading' {
    return summaries[summaryKey(job)] ?? 'loading'
  }

  // Signing in (or the profile arriving) on an open job page starts its analysis.
  const ready = profile !== null
  useEffect(() => {
    if (ready && selectedRef.current) void analyze(selectedRef.current)
    // Only when the profile becomes available; analyze itself changes with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id])

  function signInForFit() {
    void requireSignIn()
  }

  // Failures aren't cached, so retrying just analyzes the selected job again.
  function retry() {
    if (selected) void analyze(selected)
  }

  async function search(request: JobSearchRequest = filters) {
    request = { ...request, job_functions: request.job_functions.map((f) => f.trim()).filter(Boolean) }
    if (request.job_functions.length === 0) return
    pendingKey.current = null
    queued.current = null
    setWaiting(false)
    setSearchError('')
    setSelected(null)
    setFit(null)
    setFitError('')
    setAnalyzing(false)
    setBrowsing(null)
    setSearching(true)
    try {
      const results = await api.searchJobs(request)
      setJobs(results)
      setSearched(true)
      const run = ++searchRun.current
      void prefetchSummaries(results, run)
    } catch (e) {
      setJobs([])
      setSearchError(`Search failed: ${String(e)}`)
    } finally {
      setSearching(false)
    }
  }

  return {
    feed,
    feedError,
    loadFeed,
    browsing,
    setBrowsing,
    showFeed,
    skills: profile?.skills ?? [],
    filters,
    applyFilter,
    description,
    setDescription,
    canSearch,
    jobs,
    searched,
    searching,
    searchError,
    selected,
    fit,
    analyzing,
    waiting,
    fitError,
    fitNeeds,
    signInForFit,
    search,
    analyze,
    open,
    close,
    summaryOf,
    retry,
  }
}

function summaryKey(job: Job): string {
  return `${job.id}\n${job.description}`
}

export type JobSearchState = ReturnType<typeof useJobSearch>