import { lazy, Suspense, useState, type ComponentProps, type KeyboardEvent } from 'react'
import InterviewWorkspace from './InterviewWorkspace'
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

/**
 * The technical interview, in two forms: five questions with feedback on each answer
 * (`InterviewWorkspace`), or live coding with an AI interviewer (`CodingInterview`).
 * Both stay mounted once opened, so switching tabs keeps either one's progress. The
 * chosen tab is remembered; an interview started from a job's page opens General questions.
 */
export default function TechnicalInterview(props: Omit<ComponentProps<typeof InterviewWorkspace>, 'mode'>) {
  const [tab, setTab] = useState<Tab>(storedTab)
  const [codingOpened, setCodingOpened] = useState(tab === 'coding')
  const [seenLaunch, setSeenLaunch] = useState(props.launchRequest?.nonce ?? null)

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
    document.getElementById(`technical-tab-${next}`)?.focus()
  }

  return (
    <>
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

      <div id="technical-panel-questions" role="tabpanel" aria-labelledby="technical-tab-questions" hidden={tab !== 'questions'}>
        <InterviewWorkspace mode="technical" {...props} />
      </div>
      <div id="technical-panel-coding" role="tabpanel" aria-labelledby="technical-tab-coding" hidden={tab !== 'coding'}>
        {codingOpened && (
          <Suspense fallback={<p className="technical-loading">Loading the editor…</p>}>
            <CodingInterview />
          </Suspense>
        )}
      </div>
    </>
  )
}
