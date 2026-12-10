import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
// Aivana's mark, as served by developers.aivana.ai/favicon.svg
import aivanaMark from './assets/aivana-mark.svg'
import * as api from './api'
import AuthProvider from './features/auth/AuthProvider'
import { displayName, initialsOf, useAuth } from './features/auth/authContext'
import UserAvatar from './features/auth/UserAvatar'
import BenchmarkView from './features/benchmark/BenchmarkView'
import CommunityView, { type OpenTopicRequest } from './features/community/CommunityView'
import NotificationsMenu from './features/community/NotificationsMenu'
import CheckInMenu from './features/journey/CheckInMenu'
import ApplicationsView from './features/applications/ApplicationsView'
import ResumeStudio from './features/resume/ResumeStudio'
import { useCommunityUnread } from './features/community/useCommunityUnread'
import InterviewWorkspace, {
  type InterviewLaunchRequest,
} from './features/interview/InterviewWorkspace'
import JobSearchView from './features/jobs/JobSearchView'
import LegacyImport from './features/profile/LegacyImport'
import ProfilePage from './features/profile/ProfilePage'
import ProfileProvider from './features/profile/ProfileProvider'
import ScenarioTestView from './features/scenarios/ScenarioTestView'
import TechnicalInterview from './features/interview/TechnicalInterview'
import { Icon, type IconName } from './icons'
import TypingTitle from './TypingTitle'

import type { InterviewMode, Job } from './types'

type View =
  | 'home'
  | 'jobs'
  | 'behavioral'
  | 'technical'
  | 'applications'
  | 'resume'
  | 'community'
  | 'benchmark'
  | 'scenarios'
  | 'profile'

// Benchmark and Scenario Test compared Aivana with a general model while we evaluated it. They
// are hidden from the app but kept: set VITE_SHOW_LAB_PAGES=1 in frontend/.env.local (and restart
// the dev server) to bring them back.
const SHOW_LAB_PAGES = import.meta.env.VITE_SHOW_LAB_PAGES === '1'
const LAB_VIEWS: View[] = ['benchmark', 'scenarios']

// `group` starts a titled group in the sidebar: the account's own career material comes
// after the tools and the community, under My Career.
const ALL_NAV: { view: View; label: string; icon: IconName; group?: string }[] = [
  { view: 'home', label: 'Home', icon: 'sparkle' },
  { view: 'jobs', label: 'Job Search', icon: 'work' },
  { view: 'behavioral', label: 'Behavioral Interview', icon: 'mic' },
  { view: 'technical', label: 'Technical Interview', icon: 'search' },
  { view: 'community', label: 'Community', icon: 'comment' },
  { view: 'benchmark', label: 'Benchmark', icon: 'chart' },
  { view: 'scenarios', label: 'Scenario Test', icon: 'flask' },
  { view: 'applications', label: 'Applications', icon: 'assignment', group: 'My Career' },
  { view: 'resume', label: 'Resume Studio', icon: 'file' },
]
const NAV = ALL_NAV.filter((item) => SHOW_LAB_PAGES || !LAB_VIEWS.includes(item.view))

const HOME_OPTIONS: { view: View; title: string; description: string; icon: IconName }[] = [
  {
    view: 'jobs',
    title: 'Job Search',
    description: 'Find real job opportunities and get AI-powered fit analysis.',
    icon: 'work',
  },
  {
    view: 'behavioral',
    title: 'Behavioral Interview',
    description: 'Practice common behavioral questions and get feedback on your answers.',
    icon: 'mic',
  },
  {
    view: 'technical',
    title: 'Technical Interview',
    description: 'Answer technical questions, or code a problem live with an AI interviewer.',
    icon: 'search',
  },
]

function HomeView({ onSelect }: { onSelect: (view: View) => void }) {
  return (
    <>
      <TypingTitle className="home-title" text="What would you like to work on?" />
      <div className="home-grid">
        {HOME_OPTIONS.map((o) => (
          <button key={o.view} type="button" className="home-card" onClick={() => onSelect(o.view)}>
            <span className="home-card-icon">
              <Icon name={o.icon} />
            </span>
            <span className="home-card-title">{o.title}</span>
            <span className="home-card-desc">{o.description}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function ProfileMenu({
  onOpenProfile,
  onOpenSaved,
}: {
  onOpenProfile: () => void
  onOpenSaved: () => void
}) {
  const { user, signOut, requireSignIn } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="profile" ref={ref}>
      <button
        type="button"
        className="profile-btn"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <UserAvatar user={user} fallback={user ? initialsOf(displayName(user)) : <Icon name="person" size={20} />} />
      </button>

      {open && (
        <div className="profile-menu" role="menu">
          <div className="profile-menu-header">
            <UserAvatar user={user} fallback={user ? initialsOf(displayName(user)) : <Icon name="person" size={20} />} />
            <span className="profile-menu-who">
              <span className="profile-menu-name">{user ? displayName(user) : 'Not signed in'}</span>
              {user?.name && <span className="profile-menu-username">@{user.username}</span>}
            </span>
          </div>
          {!user && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                void requireSignIn()
              }}
            >
              Sign in
            </button>
          )}
          {/* The profile and saved jobs belong to an account. */}
          {user && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onOpenProfile()
              }}
            >
              My Profile
            </button>
          )}
          {user && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onOpenSaved()
              }}
            >
              Saved jobs
            </button>
          )}
          {user && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                // If the server can't be reached, stay signed in rather than pretend.
                signOut().catch(() => {})
              }}
            >
              Log out
            </button>
          )}
        </div>
      )}
    </div>
  )
}

type Theme = 'light' | 'dark'
const THEME_KEY = 'theme'

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Until the user picks a theme, follow the operating system's setting as it changes
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!query) return
    const onChange = (e: MediaQueryListEvent) => {
      if (!storedTheme()) setTheme(e.matches ? 'dark' : 'light')
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      // Storage can be blocked, the theme still changes for this visit
    }
  }

  return { theme, toggle }
}

export default function App() {
  return (
    <AuthProvider>
      <ProfileProvider>
        <Workspace />
      </ProfileProvider>
    </AuthProvider>
  )
}

function Workspace() {
  const [view, setView] = useState<View>('home')
  const [profileVisit, setProfileVisit] = useState(0) // bumped each time My Profile opens, so it starts at the overview with fresh data
  const { user, requireSignIn } = useAuth()
  // Saved jobs live here so the account menu can count them and open the list. They
  // belong to the signed-in account; signed out there are none.
  const [saved, setSaved] = useState<{ userId: number; jobs: Job[] } | null>(null)
  const [showSavedList, setShowSaved] = useState(false)
  const [savedRequest, setSavedRequest] = useState(0) // bumped each time the menu opens the list
  const savedFetch = useRef(0) // only the latest fetch of the list is applied

  const userId = user?.id ?? null
  const unread = useCommunityUnread(userId) // unread replies (sidebar) and notifications (bell)
  // A topic to open from a notification; a new nonce each time, so the same one opens again.
  const [openTopic, setOpenTopic] = useState<OpenTopicRequest | null>(null)
  const openTopicNonce = useRef(0)
  function openFromNotification(postId: number, commentId: number | null) {
    openTopicNonce.current += 1
    setOpenTopic({ nonce: openTopicNonce.current, postId, commentId })
    setView('community')
  }
  const refreshSaved = useCallback(async () => {
    if (userId === null) return
    const fetchNo = ++savedFetch.current
    try {
      const list = await api.listSavedJobs()
      if (fetchNo === savedFetch.current) setSaved({ userId, jobs: list.map((s) => s.job) })
    } catch {
      // Signed out meanwhile, or the server is down: keep what is shown.
    }
  }, [userId])

  // Load the account's list on sign-in (and again for another account).
  useEffect(() => {
    if (userId === null) return
    const fetchNo = ++savedFetch.current
    api
      .listSavedJobs()
      .then((list) => fetchNo === savedFetch.current && setSaved({ userId, jobs: list.map((s) => s.job) }))
      .catch(() => {})
  }, [userId])

  // Only the signed-in account's saved jobs and pages show; signed out there are none.
  const savedJobs = saved !== null && saved.userId === userId ? saved.jobs : []
  const showSaved = showSavedList && userId !== null
  const shownView: View = view === 'profile' && userId === null ? 'home' : view

  async function toggleSavedJob(job: Job) {
    if (!user) {
      // Saving needs an account: sign in first, then save it.
      if (!(await requireSignIn())) return
      await api.saveJob(job).catch(() => {})
      await refreshSaved()
      return
    }
    const wasSaved = savedJobs.some((j) => j.id === job.id)
    const shown = wasSaved ? savedJobs.filter((j) => j.id !== job.id) : [job, ...savedJobs]
    setSaved({ userId: user.id, jobs: shown }) // show it at once
    try {
      await (wasSaved ? api.unsaveJob(job.id) : api.saveJob(job))
    } finally {
      await refreshSaved() // the server's list is the truth, also if the change failed
    }
  }
  const [interviewLaunch, setInterviewLaunch] = useState<
    (InterviewLaunchRequest & { mode: InterviewMode }) | null
  >(null)
  const launchNonce = useRef(0)
  // The job an interview was started from, if any, so the interview can link back to it.
  const [interviewJob, setInterviewJob] = useState<{ mode: InterviewMode; title: string } | null>(null)
  const [interviewReset, setInterviewReset] = useState({ behavioral: 0, technical: 0 })
  const { theme, toggle } = useTheme()

  function openProfile() {
    setProfileVisit((n) => n + 1)
    setView('profile')
  }

  // Signing out, or in as someone else, starts every page afresh, so nothing of the
  // previous account's (an open interview, analyses of its profile) stays on screen.
  // Signing in from signed out keeps the pages, so an action that asked for it goes on.
  const [account, setAccount] = useState({ userId, generation: 0 })
  if (account.userId !== userId) {
    setAccount({ userId, generation: account.userId === null ? account.generation : account.generation + 1 })
  }
  const pageKey = account.generation

  // Opens an interview straight at question one for a company and position, from a
  // finished interview ("try the other mode") or from a job's page.
  function launchInterview(mode: InterviewMode, company: string, position: string, jobTitle: string | null = null) {
    launchNonce.current += 1
    setInterviewLaunch({ mode, company, position, nonce: launchNonce.current })
    setInterviewJob(jobTitle ? { mode, title: jobTitle } : null)
    setView(mode)
  }

  // Opening a view from the sidebar or Home. An interview started from a job goes back
  // to an empty setup, so it asks for a company instead of reusing that job's; one the
  // user started here keeps its progress.
  function openView(next: View) {
    if ((next === 'behavioral' || next === 'technical') && interviewJob?.mode === next) {
      setInterviewReset((r) => ({ ...r, [next]: r[next] + 1 }))
      setInterviewJob(null)
    }
    setView(next)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <img src={aivanaMark} alt="Aivana" width={24} height={24} />
          </span>
          <span className="brand-name">Career Assistant</span>
        </div>

          <div className="topbar-actions">
            {user && (
              <>
                {/* Keyed by account, so switching accounts never shows another's check-ins */}
                <CheckInMenu key={user.id} />
                <NotificationsMenu unread={unread.notifications} onOpen={openFromNotification} onChanged={unread.refresh} />
              </>
            )}
            <button
            type="button"
            className="theme-toggle"
            aria-pressed={theme === 'dark'}
            onClick={toggle}
            >
              <Icon name={theme === 'dark' ? 'dark' : 'light'} size={18} />
              <span className="theme-toggle-label">Dark mode</span>
            </button>

            <ProfileMenu
              onOpenProfile={openProfile}
              onOpenSaved={() => {
                setShowSaved(true)
                setSavedRequest((n) => n + 1)
                setView('jobs')
              }}
            />
          </div>
      </header>

      <nav className="sidebar" aria-label="Sections">
        {NAV.map((n) => (
          <Fragment key={n.view}>
            {n.group && <h2 className="nav-group">{n.group}</h2>}
            <button
              type="button"
              className={`nav-item${shownView === n.view ? ' active' : ''}`}
              aria-current={shownView === n.view ? 'page' : undefined}
              onClick={() => openView(n.view)}
            >
              <Icon name={n.icon} />
              {n.label}
              {n.view === 'community' && unread.topics > 0 && (
                <span className="nav-badge" title={`${unread.topics} ${unread.topics === 1 ? 'topic has' : 'topics have'} unread replies`}>
                  {unread.topics}
                  <span className="visually-hidden"> unread</span>
                </span>
              )}
            </button>
          </Fragment>
        ))}
      </nav>

      { }
      <LegacyImport onImported={() => void refreshSaved()} />
      <main className="panel">
        <section hidden={shownView !== 'home'}>
          <HomeView onSelect={openView} />
        </section>
        <section hidden={shownView !== 'jobs'}>
          <JobSearchView
            key={pageKey}
            active={shownView === 'jobs'}
            saved={savedJobs}
            onToggleSave={toggleSavedJob}
            showSaved={showSaved}
            savedRequest={savedRequest}
            onShowSaved={setShowSaved}
            onPracticeInterview={(job) => launchInterview('behavioral', job.company, job.title, job.title)}
            onOpenProfile={openProfile}
          />
        </section>
        <section hidden={shownView !== 'behavioral'}>
          <InterviewWorkspace
            key={pageKey}
            mode="behavioral"
            onOpenResume={() => openView('resume')}
            launchRequest={interviewLaunch?.mode === 'behavioral' ? interviewLaunch : null}
            resetRequest={interviewReset.behavioral}
            back={
              interviewJob?.mode === 'behavioral'
                ? { label: 'Back to Job Search', onClick: () => setView('jobs') }
                : null
            }
            onTryOtherMode={(m, company, position) => launchInterview(m, company, position, interviewJob?.title ?? null)}
          />
        </section>
        <section hidden={shownView !== 'technical'}>
          <TechnicalInterview
            key={pageKey}
            onOpenResume={() => openView('resume')}
            launchRequest={interviewLaunch?.mode === 'technical' ? interviewLaunch : null}
            resetRequest={interviewReset.technical}
            back={
              interviewJob?.mode === 'technical'
                ? { label: 'Back to Job Search', onClick: () => setView('jobs') }
                : null
            }
            onTryOtherMode={(m, company, position) => launchInterview(m, company, position, interviewJob?.title ?? null)}
          />
        </section>
        <section hidden={shownView !== 'applications'}>
          {/* Loaded afresh each visit and for each account */}
          {shownView === 'applications' && <ApplicationsView key={pageKey} />}
        </section>
        <section hidden={shownView !== 'resume'}>
          {/* Loaded afresh each visit and for each account */}
          {shownView === 'resume' && <ResumeStudio key={pageKey} />}
        </section>
        <section hidden={shownView !== 'community'}>
          <CommunityView key={pageKey} unread={unread.topics} onActivity={unread.refresh} openRequest={openTopic} />
        </section>
        {SHOW_LAB_PAGES && (
          <>
            <section hidden={shownView !== 'benchmark'}>
              <BenchmarkView />
            </section>
            <section hidden={shownView !== 'scenarios'}>
              <ScenarioTestView active={view === 'scenarios'} />
            </section>
          </>
        )}
        <section hidden={shownView !== 'profile'}>
          {shownView === 'profile' && <ProfilePage key={`${pageKey}-${profileVisit}`} onOpenResumeStudio={() => setView('resume')} />}
        </section>
      </main>
    </div>
  )
}