import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import * as api from '../../api'
import { useAuth } from '../auth/authContext'
import InterviewHero from './InterviewHero'
import InterviewWorkspace from './InterviewWorkspace'
import { startOfWeek } from './weeklyGoal'
import './technicalTabs.css'

// Loaded the first time the tab opens: it brings the code editor.
const CodingInterview = lazy(() => import('../coding/CodingInterview'))

type Tab = 'questions' | 'coding'
const TABS: { id: Tab; label: string }[] = [
  { id: 'questions', label: 'General questions' },
  { id: 'coding', label: 'Coding practice' },
]
export const TAB_KEY = 'mmi-technical-tab'

function storedTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'coding' ? 'coding' : 'questions'
  } catch {
    return 'questions'
  }
}

/** Coding interviews finished this week and problems solved, for the coding tab's card. */
function useCodingStats(active: boolean) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [stats, setStats] = useState<{ userId: number; week: number; solved: number } | null>(null)
  useEffect(() => {
    if (!active || userId === null) return
    let current = true
    Promise.all([api.getInterviewHistory(startOfWeek()), api.getCodingProblems()])
      .then(([history, problems]) => {
        if (!current) return
        const week = history.filter((h) => h.mode === 'coding' && h.completed).length
        setStats({ userId, week, solved: problems.filter((p) => p.solved).length })
      })
      .catch(() => current && setStats(null))
    return () => {
      current = false
    }
  }, [active, userId])
  return stats && stats.userId === userId ? stats : null
}

/**
 * The technical interview, in two forms: five questions with feedback on each answer
 * (`InterviewWorkspace`), or live coding with an AI interviewer (`CodingInterview`).
 * Either way the page's card comes first and the format tabs just under it; each form
 * shows them under its own title once an interview is under way. Both stay mounted once
 * opened, so switching tabs keeps either one's progress. The chosen tab is remembered; an
 * interview started from a job's page opens General questions.
 */
export default function TechnicalInterview(props: Omit<ComponentProps<typeof InterviewWorkspace>, 'mode'>) {
  const [tab, setTab] = useState<Tab>(storedTab)
  const [codingOpened, setCodingOpened] = useState(tab === 'coding')
  const [seenLaunch, setSeenLaunch] = useState(props.launchRequest?.nonce ?? null)
  const codingStats = useCodingStats(tab === 'coding')
  const focusTab = useRef<Tab | null>(null)

  function choose(next: Tab) {
    setTab(next)
    if (next === 'coding') setCodingOpened(true)
    try {
      localStorage.setItem(TAB_KEY, next)
    } catch {
      // The choice just isn't remembered.
    }
  }

  // A new interview launched from a job's page is a question interview: show General questions.
  const launch = props.launchRequest?.nonce ?? null
  if (launch !== null && launch !== seenLaunch) {
    setSeenLaunch(launch)
    if (tab !== 'questions') setTab('questions')
  }

  // Arrow keys move between tabs, as in a standard tab list.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = tab === 'questions' ? 'coding' : 'questions'
    choose(next)
    focusTab.current = next // the tabs move into the other form, so focus once they're drawn there
  }

  useEffect(() => {
    if (focusTab.current === null) return
    document.getElementById(`technical-tab-${focusTab.current}`)?.focus()
    focusTab.current = null
  }, [tab])

  // Rendered by the visible form only, so the page has one tab list.
  const tabs = (
    <div className="technical-tabs" role="tablist" aria-label="Technical interview format" onKeyDown={onKeyDown}>
      {TABS.map((t) => (
        <button
          key={t.id}
          id={`technical-tab-${t.id}`}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          aria-controls={`technical-panel-${t.id}`}
          tabIndex={tab === t.id ? 0 : -1}
          className={`technical-tab${tab === t.id ? ' active' : ''}`}
          onClick={() => choose(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
  const codingCard = (
    <InterviewHero
      mode="technical"
      stats={[
        { label: 'This week', name: 'Coding interviews this week', icon: 'check', value: codingStats ? String(codingStats.week) : '—' },
        { label: 'Solved', name: 'Problems solved', icon: 'sparkle', value: codingStats ? String(codingStats.solved) : '—' },
      ]}
    />
  )

  return (
    <>
      <div id="technical-panel-questions" role="tabpanel" aria-labelledby="technical-tab-questions" hidden={tab !== 'questions'}>
        <InterviewWorkspace mode="technical" {...props} tabs={tab === 'questions' ? tabs : null} />
      </div>
      <div id="technical-panel-coding" role="tabpanel" aria-labelledby="technical-tab-coding" hidden={tab !== 'coding'}>
        {codingOpened && (
          <Suspense
            fallback={
              <>
                {codingCard}
                {tabs}
                <p className="technical-loading">Loading the editor…</p>
              </>
            }
          >
            <CodingInterview header={codingCard} tabs={tab === 'coding' ? tabs : null} />
          </Suspense>
        )}
      </div>
    </>
  )
}
