import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { toApi, type CareerProfile } from '../features/profile/profileStorage'
import { SAMPLE_PROFILE } from './account'

const JOB = {
  id: 'job_001',
  title: 'Software Engineer Intern',
  company: 'Example Company',
  location: 'Columbus, OH',
  description: 'Build backend services using Python and AWS.',
  url: 'https://example.com/job/001',
}

/** A recommended job; ids and titles don't overlap with JOB's. */
function feedJob(n: number, fields: Record<string, unknown> = {}) {
  return {
    id: `feed_${n}`,
    title: `Feed Role ${n}`,
    company: `Feed Company ${n}`,
    location: 'Columbus, OH',
    description: 'Write and review code.',
    url: `https://example.com/feed/${n}`,
    company_logo: '',
    ...fields,
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

const FEED = {
  rows: [
    {
      key: 'latest',
      title: 'Latest postings',
      subtitle: 'Software Engineer Intern · Columbus, OH',
      jobs: [
        feedJob(1, { posted_at: '1 day ago', posted_at_utc: new Date(Date.now() - DAY_MS).toISOString() }),
        feedJob(2, { posted_at: '2 weeks ago', posted_at_utc: new Date(Date.now() - 14 * DAY_MS).toISOString() }),
        feedJob(3),
        feedJob(4),
        // Past the four cards shown: only reachable through "See all" or the skills row.
        feedJob(5, { title: 'Data Engineering Intern', description: 'Pipelines in Python and Java.' }),
      ],
    },
    {
      key: 'remote',
      title: 'Remote picks',
      subtitle: 'Software Engineer · United States',
      jobs: [feedJob(6, { work_model: 'remote', location: 'United States' })],
    },
  ],
}

const QUESTION = {
  id: 'behavioral-1',
  question: 'Tell me about a challenging software project.',
  type: 'behavioral' as const,
}

const TECHNICAL_QUESTION = {
  id: 'technical-1',
  question: 'How would you design a REST API for job search?',
  type: 'technical' as const,
}

/** A non-2xx reply; `body` undefined means the body isn't JSON. */
class HttpReply {
  status: number
  statusText: string
  body?: unknown

  constructor(status: number, statusText: string, body?: unknown) {
    this.status = status
    this.statusText = statusText
    this.body = body
  }
}

/** The app opens on Home; job-search tests go to the Job Search view first. */
async function openJobSearch(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Job Search' }))
}

/** Opens a filter chip's popover by its heading. */
async function openFilter(user: ReturnType<typeof userEvent.setup>, heading: string) {
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${heading}:`) }))
  return screen.getByRole('dialog', { name: heading })
}

/** Nothing is searched until a job is described and Search is pressed. */
async function searchJobs(user: ReturnType<typeof userEvent.setup>, description = 'Software Engineer Intern') {
  await openJobSearch(user)
  await user.type(screen.getByLabelText('Describe a job you want'), description)
  await user.click(screen.getByRole('button', { name: 'Search' }))
}

/** Opens a job's page from the results (or saved) list; that starts its fit analysis. */
async function openJob(user: ReturnType<typeof userEvent.setup>, title: RegExp = /Software Engineer Intern/) {
  const list = await screen.findByRole('list', { name: /Job results|Saved jobs/ })
  await user.click(within(list).getByRole('button', { name: title }))
}

async function backToList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^Back to/ }))
}

async function searchAndOpen(user: ReturnType<typeof userEvent.setup>) {
  await searchJobs(user)
  await openJob(user)
}

function searchBodies(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/search').map(([, init]) => JSON.parse(String(init?.body)))
}

/**
 * Routes for a signed-in account "student" with `profile` and `saved` jobs. The profile
 * and the saved list change as the app saves them, like the server would.
 */
type SavedLike = { id: string } // a Job as the tests write it

function signedIn({ profile = SAMPLE_PROFILE, saved = [] }: { profile?: CareerProfile | null; saved?: SavedLike[] } = {}) {
  let storedProfile = profile ? toApi(profile) : null
  let savedJobs = [...saved]
  const list = () => savedJobs.map((job) => ({ job, saved_at: '2026-12-05T00:00:00Z' }))
  return {
    '/api/auth/me': { id: 1, username: 'student' },
    '/api/profile': (init?: RequestInit) => {
      if (init?.method === 'PUT') storedProfile = JSON.parse(String(init.body))
      return storedProfile
    },
    '/api/saved-jobs': (init?: RequestInit) => {
      if (init?.method === 'POST') {
        const job = JSON.parse(String(init.body)) as SavedLike
        if (!savedJobs.some((j) => j.id === job.id)) savedJobs = [job, ...savedJobs]
        return { job, saved_at: '2026-12-05T00:00:00Z' }
      }
      return list()
    },
    [`/api/saved-jobs?job_id=${JOB.id}`]: () => {
      savedJobs = savedJobs.filter((j) => j.id !== JOB.id)
      return null
    },
  }
}

/** Changes the signed-in profile's skills from the Profile page, then returns to Job Search. */
async function changeSkills(user: ReturnType<typeof userEvent.setup>, skill: string) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  await user.click(screen.getByRole('menuitem', { name: 'My Profile' }))
  await user.click(await screen.findByRole('button', { name: 'Edit Profile' }))
  await user.click(screen.getByRole('button', { name: 'Edit Skills & Experience' }))
  await user.type(screen.getByLabelText('Add a skill'), skill)
  await user.click(screen.getByRole('button', { name: 'Add Skill' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: 'Edit Skills & Experience' })
  await openJobSearch(user)
}

/** Overrides for tests that start signed out. */
const SIGNED_OUT = {
  '/api/auth/me': new HttpReply(401, 'Unauthorized', { detail: { message: 'Sign in first.', code: 'not_signed_in' } }),
}

/** Routes each API path to a canned response so tests never need a live backend. */
function mockApi(overrides: Record<string, unknown> = {}) {
  const routes: Record<string, unknown> = {
    // Signed in, with a profile and no saved jobs, unless a test says otherwise (SIGNED_OUT).
    ...signedIn(),
    '/api/jobs/search': [JOB],
    '/api/jobs/feed': FEED,
    // Job page summaries fail by default, so pages show the description as written.
    '/api/jobs/summary': new HttpReply(502, 'Bad Gateway', { detail: { message: 'no summary', code: 'summary_failed' } }),
    '/api/jobs/fit-analysis': {
      summary: 'Overall fit summary.',
      strengths: ['Strong Python experience'],
      gaps: ['Limited AWS experience'],
      recommendations: ['Review basic AWS services'],
    },
    '/api/interview/sessions': {
      session_id: 'session-test',
      company: 'Example Company',
      position: 'Software Engineer Intern',
      mode: 'behavioral',
      status: 'active',
      current_question_index: 0,
      questions: [
        QUESTION,
        { id: 'q2', question: 'Tell me about another project.', type: 'behavioral' },
      ],
    },
    '/api/interview/questions': [QUESTION, TECHNICAL_QUESTION],
    '/api/interview/questions?mode=behavioral': [QUESTION],
    '/api/interview/questions?mode=technical': [TECHNICAL_QUESTION],
    '/api/interview/feedback': {
      summary: 'Overall feedback.',
      strengths: ['Clear explanation'],
      improvements: ['Add measurable results'],
    },
    '/api/interview/detailed-feedback': {
      mode: 'behavioral',
      ai_feedback: 'Overall feedback.',
      strengths: ['Clear explanation'],
      areas_to_improve: ['Add measurable results'],
      star_structure: 'Use a clearer result.',
      improved_answer: 'I led a project and measured the outcome.',
    },
    ...overrides,
  }

  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (/\/api\/interview\/sessions\/[^/]+\/answers/.test(url)) {
      const request = JSON.parse(String(init?.body)) as { question_index: number }
      const interview = routes['/api/interview/sessions'] as {
        session_id: string
        questions: Array<{ id: string; question: string; type: 'behavioral' }>
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          session_id: interview.session_id,
          question_index: request.question_index,
          question_id: interview.questions[request.question_index].id,
          current_question_index: request.question_index + 1,
          next_question: interview.questions[request.question_index + 1] ?? null,
          score: 8,
          feedback: 'Overall feedback.',
          strengths: ['Clear explanation'],
          areas_to_improve: ['Add measurable results'],
          improved_answer: 'I led a project and measured the outcome.',
        }),
      } as Response
    }
    // The top bar's check-in: whichever month is asked for, nothing checked in yet.
    if (url.startsWith('/api/journey/days?') && !('/api/journey/days' in routes)) {
      const month = new URL(url, 'http://x').searchParams.get('month')
      const body = { month, days: [{ day: `${month}-01`, checked_in: false, practice: 0 }], checked_in: 0, total_checked_in: 0 }
      return { ok: true, status: 200, statusText: 'OK', json: async () => body } as Response
    }
    // A function route answers each call separately (e.g. a different reply per call).
    const route = routes[url]
    const body = typeof route === 'function' ? route(init) : route
    if (body === undefined) throw new Error(`unmocked route: ${url}`)
    if (body instanceof Error) throw body
    if (body instanceof HttpReply) {
      const json = async () => {
        if (body.body === undefined) throw new SyntaxError('Unexpected token <')
        return body.body
      }
      return { ok: false, status: body.status, statusText: body.statusText, json } as Response
    }
    if (body instanceof Promise) {
      const resolved = await body
      return { ok: true, status: 200, statusText: 'OK', json: async () => resolved } as Response
    }
    return { ok: true, status: 200, statusText: 'OK', json: async () => body } as Response
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('App', () => {
  it('switches to dark mode and remembers the choice', async () => {
    mockApi()
    localStorage.clear()
    document.documentElement.dataset.theme = 'light'
    const user = userEvent.setup()
    render(<App />)

    const toggle = screen.getByRole('button', { name: 'Dark mode' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
  })

  it('offers Sign in from the account menu when signed out', async () => {
    mockApi(SIGNED_OUT)
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('Not signed in')).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Log out' })).not.toBeInTheDocument()

    // The profile, saved jobs and the daily check-in belong to an account.
    expect(screen.queryByRole('button', { name: /Daily check-in/ })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'My Profile' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: /Saved jobs/ })).not.toBeInTheDocument()

    await user.click(within(menu).getByRole('menuitem', { name: 'Sign in' }))
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('asks to sign in when Save is pressed signed out, then saves the job', async () => {
    const fetchMock = mockApi({ ...SIGNED_OUT, '/api/auth/login': { id: 1, username: 'student' } })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    expect(fetchMock).not.toHaveBeenCalledWith('/api/saved-jobs', expect.objectContaining({ method: 'POST' }))
    await user.type(within(dialog).getByLabelText('Username'), 'student')
    await user.type(within(dialog).getByLabelText('Password'), 'password123')
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    expect(fetchMock).toHaveBeenCalledWith('/api/saved-jobs', expect.objectContaining({ method: 'POST' }))
  })

  it('does not save when the sign-in dialog is closed', async () => {
    const fetchMock = mockApi(SIGNED_OUT)
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Sign in' })).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-pressed', 'false')
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/saved-jobs')).toBe(false)
  })

  it('offers to add the profile and saved jobs this browser kept before accounts', async () => {
    localStorage.setItem('mmi-career-profile', JSON.stringify({ ...SAMPLE_PROFILE, targetRole: 'Data Analyst' }))
    localStorage.setItem('mmi-saved-jobs', JSON.stringify([JOB]))
    const fetchMock = mockApi(signedIn({ profile: null }))
    const user = userEvent.setup()
    render(<App />)

    const dialog = await screen.findByRole('dialog', { name: 'Add your earlier data?' })
    expect(dialog).toHaveTextContent('a profile and 1 saved job')
    await user.click(within(dialog).getByRole('button', { name: 'Add to my account' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const put = fetchMock.mock.calls.find(([url, init]) => url === '/api/profile' && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({ target_role: 'Data Analyst' })
    expect(fetchMock).toHaveBeenCalledWith('/api/saved-jobs', expect.objectContaining({ method: 'POST' }))
    expect(localStorage.getItem('mmi-career-profile')).toBeNull()
    expect(localStorage.getItem('mmi-saved-jobs')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(await screen.findByRole('menuitem', { name: 'Saved jobs' })).toBeInTheDocument()
  })

  it('removes the browser copy without adding it when declined', async () => {
    localStorage.setItem('mmi-saved-jobs', JSON.stringify([JOB]))
    const fetchMock = mockApi(signedIn())
    const user = userEvent.setup()
    render(<App />)

    const dialog = await screen.findByRole('dialog', { name: 'Add your earlier data?' })
    expect(dialog).toHaveTextContent('1 saved job from before') // the account already has a profile
    await user.click(within(dialog).getByRole('button', { name: "Don't add" }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem('mmi-saved-jobs')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/saved-jobs', expect.objectContaining({ method: 'POST' }))
  })

  it('leaves the profile page when signing out from it', async () => {
    mockApi({ ...signedIn(), '/api/auth/logout': null, '/api/interview/history?since=1970-01-01T00%3A00%3A00.000Z': [] })
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'My Profile' }))
    expect(await screen.findByRole('button', { name: 'Edit Profile' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit Profile' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  })

  it('creates an account from the menu and shows it there', async () => {
    const fetchMock = mockApi({ ...SIGNED_OUT, '/api/auth/register': { id: 1, username: 'alice' } })
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'Sign in' }))
    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    const dialog = screen.getByRole('dialog', { name: 'Create an account' })
    await user.type(within(dialog).getByLabelText('Username'), 'Alice')
    await user.type(within(dialog).getByLabelText('Password'), 'correct horse')
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const register = fetchMock.mock.calls.find(([url]) => url === '/api/auth/register')
    expect(JSON.parse(String(register?.[1]?.body))).toEqual({ username: 'Alice', password: 'correct horse' })

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(within(screen.getByRole('menu')).getByText('alice')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Account menu' })).getByText('AL')).toBeInTheDocument()
  })

  it('shows a signed-in account and logs it out', async () => {
    const fetchMock = mockApi({ '/api/auth/me': { id: 1, username: 'bob_lee' }, '/api/auth/logout': null })
    const user = userEvent.setup()
    render(<App />)

    const button = screen.getByRole('button', { name: 'Account menu' })
    expect(await within(button).findByText('BL')).toBeInTheDocument()
    await user.click(button)
    expect(within(screen.getByRole('menu')).getByText('bob_lee')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Sign in' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(await within(screen.getByRole('menu')).findByText('Not signed in')).toBeInTheDocument()
  })

  it('shows the name given at sign-up, with the username under it', async () => {
    mockApi({ '/api/auth/me': { id: 1, username: 'alice', name: 'Alice Smith' } })
    const user = userEvent.setup()
    render(<App />)

    const button = screen.getByRole('button', { name: 'Account menu' })
    expect(await within(button).findByText('AS')).toBeInTheDocument()
    await user.click(button)
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('Alice Smith')).toBeInTheDocument()
    expect(within(menu).getByText('@alice')).toBeInTheDocument()
  })

  it('shows how many community topics have unread replies next to Community', async () => {
    mockApi({ '/api/community/unread': { topics: 2 } })
    render(<App />)
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    const community = await within(nav).findByRole('button', { name: /^Community/ })
    await waitFor(() => expect(community).toHaveTextContent('Community2 unread'))
  })

  it('shows a notifications bell when signed in, and opens a topic from it', async () => {
    const post = {
      id: 12, section: 'interview', title: 'Amazon SDE intern: OA, then one final', excerpt: '', body: 'Amazon SDE intern: OA, then one final\nDetails.',
      author: 'Anonymous', votes: 0, comments: 0, views: 1, voted: false, pinned: false, participants: ['Anonymous'], mine: true,
      created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z', last_activity_at: '2026-12-07T12:00:00Z',
    }
    mockApi({
      '/api/community/unread': { topics: 0, notifications: 1 },
      '/api/community/notifications': [
        { id: 1, kind: 'helpful', post_id: 12, post_title: post.title, comment_id: null, actor: null, count: 1, read: false, at: '2026-12-08T12:00:00Z' },
      ],
      '/api/community/posts/12': post,
      '/api/community/posts/12/comments': [],
      '/api/community/me': { label: 'Anonymous', moderator: false },
    })
    const user = userEvent.setup()
    render(<App />)

    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    // The daily check-in sits beside the bell, marked until today is checked in.
    expect(await screen.findByRole('button', { name: 'Daily check-in, not checked in today' })).toBeInTheDocument()
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /Someone found your topic helpful/ }))
    expect(await screen.findByRole('heading', { name: 'Amazon SDE intern: OA, then one final' })).toBeVisible()
  })

  it('shows no unread badge signed out, and asks nothing', async () => {
    const fetchMock = mockApi(SIGNED_OUT)
    render(<App />)
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    expect(await within(nav).findByRole('button', { name: 'Community' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/community/unread', expect.anything())
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()
  })

  it("shows Aivana's logo beside the app's name", () => {
    mockApi()
    render(<App />)
    const brand = screen.getByText('Career Assistant').parentElement!
    expect(within(brand).getByRole('img', { name: 'Aivana' })).toHaveAttribute('src')
  })

  it('lists the sections in the sidebar, Benchmark included, without the hidden Scenario Test', async () => {
    mockApi()
    render(<App />)

    const nav = screen.getByRole('navigation', { name: 'Sections' })
    const items = within(nav).getAllByRole('button').map((b) => b.textContent)
    expect(items).toEqual(['Home', 'Job Search', 'Behavioral Interview', 'Technical Interview', 'Community', 'Benchmark', 'Applications', 'Resume Studio'])
    // The account's own career material is its own group
    expect(within(nav).getByRole('heading', { name: 'My Career' })).toBeInTheDocument()
    expect(within(nav).queryByRole('button', { name: 'Scenario Test' })).not.toBeInTheDocument()
    await userEvent.setup().click(within(nav).getByRole('button', { name: 'Benchmark' }))
    expect(screen.getByRole('heading', { name: 'Benchmark' })).toBeInTheDocument()
  })

  it('opens coding practice from the Technical Interview and only then loads its problems', async () => {
    const fetchMock = mockApi({ '/api/coding/problems': [] })
    const user = userEvent.setup()
    render(<App />)
    await user.click(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Technical Interview' }))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/coding/problems')).toBe(false)

    await user.click(screen.getByRole('tab', { name: 'Coding practice' }))
    // The editor's code loads on first use, which can take over a second while the suite runs in parallel.
    expect(await screen.findByRole('region', { name: 'Coding Practice Setup' }, { timeout: 5000 })).toBeVisible()
    // The request goes out just after the first render, so wait for it rather than check at once.
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/coding/problems')).toBe(true))
  })

  it('lists the results without analyzing, and analyzes a job when it is opened', async () => {
    const fetchMock = mockApi()
    const fitCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').length
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)

    const results = await screen.findByRole('list', { name: 'Job results' })
    expect(within(results).getByText('Software Engineer Intern')).toBeInTheDocument()
    expect(fitCalls()).toBe(0) // nothing is analyzed until a job is opened

    await openJob(user)
    expect(await screen.findByText('Overall fit summary.')).toBeInTheDocument()
    expect(screen.getByText(/Strong Python experience/)).toBeInTheDocument()
    expect(fitCalls()).toBe(1)
  })

  it('shows "Analyzing your fit…" on the job page while the analysis runs', async () => {
    let finish!: (v: unknown) => void
    const pending = new Promise((resolve) => (finish = resolve))
    mockApi({ '/api/jobs/fit-analysis': pending })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    expect(await screen.findByText('Analyzing your fit…')).toBeInTheDocument()
    finish({ summary: 'Done.', strengths: [], gaps: [], recommendations: [] })
    expect(await screen.findByText('Done.')).toBeInTheDocument()
    expect(screen.queryByText('Analyzing your fit…')).not.toBeInTheDocument()
  })

  it('sends the saved profile with the fit analysis request', async () => {
    const profile = {
      ...SAMPLE_PROFILE,
      skills: ['Go', 'SQL'],
      experienceSummary: 'Two data internships.',
      resumeText: 'Built ETL pipelines in Go.',
    }
    const fetchMock = mockApi(signedIn({ profile }))
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => url === '/api/jobs/fit-analysis')
      expect(call).toBeDefined()
      expect(JSON.parse(String(call![1]?.body)).user_profile).toMatchObject({
        skills: ['Go', 'SQL'],
        education: 'BS Computer Science, The Ohio State University, class of 2027',
        experience: 'Entry Level. Two data internships.',
        target_role: 'Software Engineer',
        resume_text: 'Built ETL pipelines in Go.',
      })
    })
    localStorage.clear()
  })

  it('starts a behavioral interview for the job from "Practice interview"', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await user.click(await screen.findByRole('button', { name: /Practice interview/ }))

    expect(await screen.findByText('Example Company · Software Engineer Intern')).toBeInTheDocument()
    expect(await screen.findByText(/Tell me about a challenging software project/)).toBeInTheDocument()
  })

  it('links an interview started from a job back to that job', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await user.click(screen.getByRole('button', { name: /Practice interview/ }))
    expect(await screen.findByText('Example Company · Software Engineer Intern')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back to Job Search' }))
    expect(screen.getByRole('article', { name: 'Software Engineer Intern' })).toBeVisible()
    expect(screen.getByText('Overall fit summary.')).toBeInTheDocument() // still there
  })

  it('opens an empty setup from the sidebar after an interview started from a job', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await user.click(screen.getByRole('button', { name: /Practice interview/ }))
    await screen.findByText('Example Company · Software Engineer Intern')

    await user.click(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Behavioral Interview' }))
    const setup = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    expect(within(setup).getByLabelText('Company')).toHaveValue('')
    expect(within(setup).getByLabelText('Role')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /^Back to/ })).not.toBeInTheDocument()
  })

  it('keeps an interview the user set up from the sidebar when they come back to it', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    const nav = within(screen.getByRole('navigation', { name: 'Sections' }))

    await user.click(nav.getByRole('button', { name: 'Behavioral Interview' }))
    const setupBefore = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    await user.type(within(setupBefore).getByLabelText('Company'), 'Aivana')
    await user.click(nav.getByRole('button', { name: 'Home' }))
    await user.click(nav.getByRole('button', { name: 'Behavioral Interview' }))

    const setup = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    expect(within(setup).getByLabelText('Company')).toHaveValue('Aivana')
  })

  it('sends the search request in the shared data format', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)


    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => url === '/api/jobs/search')
      expect(call).toBeDefined()
      expect(JSON.parse(String(call![1]?.body))).toEqual({
        location: 'Columbus, OH',
        job_functions: ['Software Engineer Intern'],
        experience_levels: [],
        job_types: [],
        work_models: [],
      })
    })
  })

  it("shows a job's page with what the posting says, and goes back to the results", async () => {
    const detailed = {
      ...JOB,
      company_logo: '',
      posted_at: '1 day ago',
      publisher: 'Indeed',
      employer_website: 'https://www.example.com',
      employment_type: 'Full-time',
      work_model: 'onsite',
      salary: '$90K–$116K a year',
      benefits: ['Health insurance', '401(k)'],
    }
    mockApi({ '/api/jobs/search': [detailed], '/api/jobs/fit-analysis': new Promise(() => {}) })
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)

    const card = within(await screen.findByRole('list', { name: 'Job results' })).getByRole('button')
    expect(card).toHaveTextContent('Full-time · Onsite · $90K–$116K a year')
    await user.click(card)

    const page = screen.getByRole('article', { name: 'Software Engineer Intern' })
    expect(within(page).getByText('Posted 1 day ago · via Indeed')).toBeInTheDocument()
    expect(within(page).getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://www.example.com')
    const apply = within(page).getByRole('link', { name: 'Apply externally' })
    expect(apply).toHaveAttribute('href', JOB.url)
    expect(apply).toHaveAttribute('target', '_blank')
    const glance = within(page).getByRole('region', { name: 'At a glance' })
    expect(within(glance).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Pay: $90K–$116K a year',
      'Location: Onsite · Columbus, OH',
      'Job type: Full-time',
    ])
    expect(within(page).getByText(JOB.description)).toBeVisible()
    expect(within(page).getByRole('region', { name: 'What this job offers' })).toHaveTextContent('Health insurance401(k)')
    expect(within(page).getByText('Analyzing your fit…')).toBeInTheDocument() // the analysis runs alongside

    await backToList(user)
    expect(screen.getByRole('list', { name: 'Job results' })).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('shows the summary of the posting, with the full description folded below', async () => {
    const jobSummary = {
      overview: 'Backend internship building Python services.',
      duties: ['Build APIs', 'Write tests'],
      required: ['Python'],
      preferred: [],
      authorization: 'US citizens or green card holders only',
      pay: '$30 an hour',
    }
    mockApi({ '/api/jobs/summary': jobSummary })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const section = await screen.findByRole('region', { name: 'Job summary' })
    expect(within(section).getByText('Backend internship building Python services.')).toBeInTheDocument()
    expect(within(section).getByText("What you'll do").nextElementSibling).toHaveTextContent('Build APIsWrite tests')
    expect(within(section).queryByText('Nice to have')).not.toBeInTheDocument() // empty lists are left out
    expect(within(section).getByText('Work authorization').nextElementSibling).toHaveTextContent(
      'US citizens or green card holders only',
    )
    expect(within(section).getByText('Pay').nextElementSibling).toHaveTextContent('$30 an hour')
    expect(screen.queryByRole('heading', { name: 'Job description' })).not.toBeInTheDocument()

    const full = within(section).getByText('Show full description').closest('details')!
    expect(full).not.toHaveAttribute('open')
    await user.click(within(section).getByText('Show full description'))
    expect(within(full).getByText(JOB.description)).toBeVisible()
  })

  it('summarizes the results one at a time right after the search, before they are opened', async () => {
    const second = { ...JOB, id: 'job_002', title: 'Data Analyst Intern' }
    const pending: Array<(v: unknown) => void> = []
    const fetchMock = mockApi({
      '/api/jobs/search': [JOB, second],
      '/api/jobs/summary': () => new Promise((resolve) => pending.push(resolve)),
    })
    const summarized = () =>
      fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/summary').map(([, init]) => JSON.parse(String(init?.body)).job.id)
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)

    await waitFor(() => expect(summarized()).toEqual(['job_001'])) // one at a time
    pending[0]({ overview: 'First.', duties: [], required: [], preferred: [], authorization: 'Not mentioned', pay: 'Not mentioned' })
    await waitFor(() => expect(summarized()).toEqual(['job_001', 'job_002']))

    await openJob(user) // already summarized: no new request, shown straight away
    expect(screen.getByRole('region', { name: 'Job summary' })).toHaveTextContent('First.')
    expect(summarized()).toEqual(['job_001', 'job_002'])
  })

  it('shows the description as written while the summary is on its way', async () => {
    mockApi({ '/api/jobs/summary': new Promise(() => {}) })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const section = screen.getByRole('region', { name: 'Job description' })
    expect(within(section).getByText('Summarizing this posting…')).toBeInTheDocument()
    expect(within(section).getByText(JOB.description)).toBeVisible()
  })

  it('leaves out what the posting does not say', async () => {
    mockApi({ '/api/jobs/search': [{ ...JOB, url: '' }] })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const page = screen.getByRole('article', { name: 'Software Engineer Intern' })
    expect(within(page).getByRole('region', { name: 'At a glance' })).toHaveTextContent('Location: Columbus, OH')
    expect(within(page).queryByText(/Pay:|Job type:|Posted/)).not.toBeInTheDocument()
    expect(within(page).queryByRole('region', { name: 'What this job offers' })).not.toBeInTheDocument()
    expect(within(page).queryByRole('link', { name: 'Apply externally' })).not.toBeInTheDocument()
    expect(within(page).queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
  })

  it('folds a long description until "Show more" is pressed', async () => {
    mockApi({ '/api/jobs/search': [{ ...JOB, description: 'Build things. '.repeat(80) }] })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const more = screen.getByRole('button', { name: 'Show more' })
    expect(screen.getByText(/Build things\./, { selector: 'p' })).toHaveClass('folded')
    await user.click(more)
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/Build things\./, { selector: 'p' })).not.toHaveClass('folded')
  })

  it('saves a job and lists it under "Saved jobs" in the account menu, across visits', async () => {
    const fetchMock = mockApi(signedIn())
    const user = userEvent.setup()
    const view = render(<App />)
    await searchAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')

    view.unmount()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Saved jobs' }))
    expect(screen.getByRole('heading', { name: 'Saved jobs' })).toBeInTheDocument()
    await openJob(user) // opened from the saved list, no new search
    expect(screen.getByRole('button', { name: 'Back to saved jobs' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Saved' })) // unsave
    await backToList(user)
    expect(screen.getByText('No saved jobs yet. Open a job and press Save to keep it here.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(`/api/saved-jobs?job_id=${JOB.id}`, expect.objectContaining({ method: 'DELETE' }))

    await user.click(screen.getByRole('button', { name: 'Back to search' }))
    expect(screen.getByLabelText('Describe a job you want')).toBeInTheDocument()
    localStorage.clear()
  })

  it('goes back to the saved list when "Saved jobs" is chosen from an open job', async () => {
    mockApi(signedIn({ saved: [JOB] }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Saved jobs' }))
    await openJob(user)
    expect(screen.getByRole('article', { name: 'Software Engineer Intern' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'Saved jobs' }))
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Saved jobs' })).toBeInTheDocument()
    localStorage.clear()
  })

  it('copies the posting link when the browser has no share sheet', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    await user.click(screen.getByRole('button', { name: 'Share' }))
    expect(writeText).toHaveBeenCalledWith(JOB.url)
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
  })

  it('surfaces a search error to the user', async () => {
    mockApi({ '/api/jobs/search': new Error('500 Internal Server Error') })
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)

    expect(await screen.findByText(/Search failed: .*500 Internal Server Error/)).toBeInTheDocument()
  })

  it('shows the backend error message and request id when fit analysis fails', async () => {
    mockApi({
      '/api/jobs/fit-analysis': new HttpReply(502, 'Bad Gateway', {
        detail: { message: 'Aivana returned an invalid response', code: 'invalid_response', request_id: 'req_42' },
      }),
    })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    expect(
      await screen.findByText("Couldn't analyze this job: Error: Aivana returned an invalid response (request req_42)"),
    ).toBeInTheDocument()
  })

  it('falls back to the status line when the error body is not JSON', async () => {
    mockApi({ '/api/jobs/fit-analysis': new HttpReply(502, 'Bad Gateway') })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    expect(await screen.findByText("Couldn't analyze this job: Error: 502 Bad Gateway")).toBeInTheDocument()
  })

  it('shows the company logo when the posting has one', async () => {
    mockApi({ '/api/jobs/search': [{ ...JOB, company_logo: 'https://example.com/logo.png' }] })
    const user = userEvent.setup()
    const { container } = render(<App />)
    await searchJobs(user)

    await screen.findByRole('list', { name: 'Job results' })

    expect(container.querySelector('img.job-logo-img')).toHaveAttribute('src', 'https://example.com/logo.png')
  })

  it('analyzes whichever job the user opens', async () => {
    const second = { ...JOB, id: 'job_002', title: 'Data Analyst Intern', company: 'Other Company' }
    const fetchMock = mockApi({ '/api/jobs/search': [JOB, second] })
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)
    await openJob(user, /Data Analyst Intern/)

    expect(await screen.findByRole('heading', { name: 'Data Analyst Intern' })).toBeInTheDocument()
    await waitFor(() => {
      const bodies = fetchMock.mock.calls
        .filter(([url]) => url === '/api/jobs/fit-analysis')
        .map(([, init]) => JSON.parse(String(init?.body)))
      expect(bodies.map((b) => b.job.id)).toEqual(['job_002'])
    })
  })

  it('reuses a finished analysis instead of asking Aivana again', async () => {
    const second = { ...JOB, id: 'job_002', title: 'Data Analyst Intern', company: 'Other Company' }
    const fetchMock = mockApi({ '/api/jobs/search': [JOB, second] })
    const fitCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').length
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await screen.findByText('Overall fit summary.')
    await backToList(user)
    await openJob(user, /Data Analyst Intern/)
    await waitFor(() => expect(fitCalls()).toBe(2))

    await backToList(user)
    await openJob(user)
    expect(await screen.findByText('Overall fit summary.')).toBeInTheDocument()
    expect(fitCalls()).toBe(2) // shown from the earlier result, no new request
  })

  it('joins an analysis still running when the job is opened again', async () => {
    let finish!: (v: unknown) => void
    const fetchMock = mockApi({ '/api/jobs/fit-analysis': new Promise((resolve) => (finish = resolve)) })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await screen.findByText('Analyzing your fit…')
    await backToList(user)
    await openJob(user)

    finish({ summary: 'One answer.', strengths: [], gaps: [], recommendations: [] })
    expect(await screen.findByText('One answer.')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis')).toHaveLength(1)
  })

  it("ignores a slow answer for the old profile once the profile changed", async () => {
    localStorage.clear()
    const replies: Array<(v: unknown) => void> = []
    mockApi({
      ...signedIn(),
      '/api/jobs/fit-analysis': () => new Promise((resolve) => replies.push(resolve)),
      '/api/interview/history?since=1970-01-01T00%3A00%3A00.000Z': [],
    })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await waitFor(() => expect(replies).toHaveLength(1)) // analysis for the old profile, still running

    await changeSkills(user, 'Go')
    await backToList(user)
    await openJob(user)
    // One analysis at a time: the new-profile analysis waits for the old one.
    expect(await screen.findByText('Waiting for the current analysis to finish…')).toBeInTheDocument()
    expect(replies).toHaveLength(1)

    replies[0]({ summary: 'For the old profile.', strengths: [], gaps: [], recommendations: [] })
    await waitFor(() => expect(replies).toHaveLength(2)) // the queued analysis starts
    expect(screen.queryByText('For the old profile.')).not.toBeInTheDocument() // stale: ignored

    replies[1]({ summary: 'For the new profile.', strengths: [], gaps: [], recommendations: [] })
    expect(await screen.findByText('For the new profile.')).toBeInTheDocument()
    localStorage.clear()
  })

  it('analyzes again when a job with the same id comes back with new content', async () => {
    let searches = 0
    const fetchMock = mockApi({
      '/api/jobs/search': () => [{ ...JOB, description: searches++ === 0 ? 'Old description.' : 'Updated description.' }],
    })
    const fitBodies = () =>
      fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').map(([, init]) => JSON.parse(String(init?.body)))
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    await waitFor(() => expect(fitBodies()).toHaveLength(1))
    await backToList(user)
    await user.click(screen.getByRole('button', { name: 'Search' })) // same id, new description
    await openJob(user)
    await waitFor(() => expect(fitBodies()).toHaveLength(2))
    expect(fitBodies()[1].job.description).toBe('Updated description.')
  })

  it('runs one analysis at a time and then analyzes only the last job opened', async () => {
    const jobs = [JOB, { ...JOB, id: 'job_002', title: 'Data Analyst Intern' }, { ...JOB, id: 'job_003', title: 'QA Intern' }]
    const replies: Array<(v: unknown) => void> = []
    const fetchMock = mockApi({
      '/api/jobs/search': jobs,
      '/api/jobs/fit-analysis': () => new Promise((resolve) => replies.push(resolve)),
    })
    const fitJobs = () =>
      fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').map(([, init]) => JSON.parse(String(init?.body)).job.id)
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await waitFor(() => expect(replies).toHaveLength(1)) // job_001 analyzing

    await backToList(user)
    await openJob(user, /Data Analyst Intern/)
    expect(screen.getByText('Waiting for the current analysis to finish…')).toBeInTheDocument()
    await backToList(user) // leaving drops the wait
    await openJob(user, /QA Intern/)
    expect(fitJobs()).toEqual(['job_001']) // nothing else started yet

    replies[0]({ summary: 'First.', strengths: [], gaps: [], recommendations: [] })
    await waitFor(() => expect(fitJobs()).toEqual(['job_001', 'job_003'])) // job_002 skipped
    replies[1]({ summary: 'Last opened.', strengths: [], gaps: [], recommendations: [] })
    expect(await screen.findByText('Last opened.')).toBeInTheDocument()
  })

  it('does not reopen a job that was waiting its turn after going back to the list', async () => {
    const jobs = [JOB, { ...JOB, id: 'job_002', title: 'Data Analyst Intern' }]
    const replies: Array<(v: unknown) => void> = []
    mockApi({ '/api/jobs/search': jobs, '/api/jobs/fit-analysis': () => new Promise((resolve) => replies.push(resolve)) })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await waitFor(() => expect(replies).toHaveLength(1))

    await backToList(user)
    await openJob(user, /Data Analyst Intern/) // waits for job_001
    await backToList(user)
    replies[0]({ summary: 'First.', strengths: [], gaps: [], recommendations: [] })

    await waitFor(() => expect(screen.getByRole('list', { name: 'Job results' })).toBeInTheDocument())
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(replies).toHaveLength(1)
  })

  it.each([
    ['the per-minute limit', 'rate_limit_exceeded', 'per-minute request limit reached'],
    ['the concurrency limit', null, 'Too many requests are running at once for this account. Retry when one finishes.'],
  ])('explains %s and lets the user retry', async (_label, code, message) => {
    let calls = 0
    const fit = { summary: 'After retry.', strengths: [], gaps: [], recommendations: [] }
    mockApi({
      '/api/jobs/fit-analysis': () =>
        calls++ === 0 ? new HttpReply(502, 'Bad Gateway', { detail: { message, code, request_id: 'req_9' } }) : fit,
    })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Aivana is busy right now')
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('After retry.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('analyzes again after the profile changes', async () => {
    localStorage.clear()
    const fetchMock = mockApi({ ...signedIn(), '/api/interview/history?since=1970-01-01T00%3A00%3A00.000Z': [] })
    const fitCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').length
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await waitFor(() => expect(fitCalls()).toBe(1))

    await changeSkills(user, 'Go')
    await backToList(user)
    await openJob(user)
    await waitFor(() => expect(fitCalls()).toBe(2))
    localStorage.clear()
  })

  it("doesn't search until a job is described, then searches with Search or Enter", async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)

    const search = screen.getByRole('button', { name: 'Search' })
    expect(search).toBeDisabled()
    expect(search).toHaveAttribute('title', 'Describe a job first')
    await user.type(screen.getByLabelText('Describe a job you want'), '   ')
    expect(search).toBeDisabled() // blank text isn't a search

    await user.clear(screen.getByLabelText('Describe a job you want'))
    await user.type(screen.getByLabelText('Describe a job you want'), '  remote backend internship with Python {Enter}')
    await waitFor(() => expect(searchBodies(fetchMock)).toHaveLength(1))
    expect(searchBodies(fetchMock)[0].job_functions).toEqual(['remote backend internship with Python'])
  })

  it('sends the filters chosen in each chip with the description', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)

    await user.type(screen.getByLabelText('Describe a job you want'), 'Software Engineer Intern')

    let dialog = await openFilter(user, 'Experience Level')
    await user.click(within(dialog).getByLabelText('Intern/New Grad'))
    await user.click(within(dialog).getByLabelText('Entry Level'))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    dialog = await openFilter(user, 'Work Model')
    await user.click(within(dialog).getByLabelText('Hybrid'))
    await user.click(within(dialog).getByLabelText('Onsite'))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(searchBodies(fetchMock)).toHaveLength(0) // confirming a filter doesn't search

    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => expect(searchBodies(fetchMock)).toHaveLength(1))
    expect(searchBodies(fetchMock)[0]).toMatchObject({
      job_functions: ['Software Engineer Intern'],
      experience_levels: ['intern', 'entry'],
      work_models: ['onsite', 'hybrid'], // in option order, not click order
      job_types: [],
    })
    expect(screen.getByRole('button', { name: 'Experience Level: Intern/New Grad (+1)' })).toHaveAttribute(
      'title',
      'Intern/New Grad, Entry Level',
    )
  })

  it('drops unconfirmed changes when the popover is closed with Escape', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)

    let dialog = await openFilter(user, 'Job Type')
    await user.click(within(dialog).getByLabelText('Internship'))
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Job Type: Any' })).toHaveFocus()
    dialog = await openFilter(user, 'Job Type')
    expect(within(dialog).getByLabelText('Internship')).not.toBeChecked()
  })

  it('asks to sign in for a fit analysis, and analyzes once signed in', async () => {
    const fetchMock = mockApi({ ...SIGNED_OUT, '/api/auth/login': { id: 1, username: 'student' } })
    const fitCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/fit-analysis').length
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const panel = screen.getByRole('complementary', { name: 'Fit analysis' })
    expect(await within(panel).findByText('Sign in to see how well you fit this job.')).toBeInTheDocument()
    expect(fitCalls()).toBe(0)

    await user.click(within(panel).getByRole('button', { name: 'Sign in' }))
    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    await user.type(within(dialog).getByLabelText('Username'), 'student')
    await user.type(within(dialog).getByLabelText('Password'), 'password123')
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    expect(await within(panel).findByText('Overall fit summary.')).toBeInTheDocument()
    expect(fitCalls()).toBe(1)
  })

  it('asks for a profile before a fit analysis', async () => {
    const fetchMock = mockApi({ ...signedIn({ profile: null }), '/api/interview/history?since=1970-01-01T00%3A00%3A00.000Z': [] })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)

    const panel = screen.getByRole('complementary', { name: 'Fit analysis' })
    expect(await within(panel).findByText(/Add your skills and experience to your profile/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/jobs/fit-analysis')).toBe(false)
    await user.click(within(panel).getByRole('button', { name: 'Open My Profile' }))
    expect(await screen.findByRole('button', { name: 'Edit Profile' })).toBeInTheDocument()
  })

  it('asks to sign in before an interview starts, and starts none if that is dismissed', async () => {
    const fetchMock = mockApi(SIGNED_OUT)
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Behavioral Interview' }))
    const setup = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    await user.type(within(setup).getByLabelText('Company'), 'Example Company')
    await user.type(within(setup).getByLabelText('Role'), 'Software Engineer Intern')
    await user.click(within(setup).getByRole('button', { name: 'Find this role' }))
    await user.click(await within(setup).findByRole('button', { name: 'Start interview for this role' }))

    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/interview/sessions')).toBe(false)
    expect(within(setup).getByLabelText('Company')).toHaveValue('Example Company') // what was typed stays
  })

  it('starts the next account afresh after signing out mid-interview', async () => {
    mockApi({ '/api/auth/logout': null })
    const user = userEvent.setup()
    render(<App />)
    await searchAndOpen(user)
    await user.click(await screen.findByRole('button', { name: /Practice interview/ }))
    expect(await screen.findByText(/Tell me about a challenging software project/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(screen.queryByText(/Tell me about a challenging software project/)).not.toBeInTheDocument())
    expect(screen.getByRole('region', { name: 'Behavioral Interview Setup' })).toBeInTheDocument()
  })

  it('runs a question -> answer -> feedback round trip', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Behavioral Interview' }))
    const setup = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    await user.type(within(setup).getByLabelText('Company'), 'Example Company')
    await user.type(within(setup).getByLabelText('Role'), 'Software Engineer Intern')
    await user.click(within(setup).getByRole('button', { name: 'Find this role' }))
    await user.click(await within(setup).findByRole('button', { name: 'Start interview for this role' }))
    expect(await screen.findByText(/Tell me about a challenging software project/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Your Answer'), 'I led a project that...')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText(/Overall feedback\./)).toBeInTheDocument()
  })

  it('keeps each question’s answer separate', async () => {
    mockApi({
      '/api/interview/sessions': {
        session_id: 'session-test',
        company: 'Aivana',
        position: 'Engineer',
        mode: 'behavioral',
        status: 'active',
        current_question_index: 0,
        questions: [
          QUESTION,
          { id: 'q2', question: 'Tell me about another project.', type: 'behavioral' },
        ],
      },
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Behavioral Interview' }))
    const setup = screen.getByRole('region', { name: 'Behavioral Interview Setup' })
    await user.type(within(setup).getByLabelText('Company'), 'Example Company')
    await user.type(within(setup).getByLabelText('Role'), 'Software Engineer Intern')
    await user.click(within(setup).getByRole('button', { name: 'Find this role' }))
    await user.click(await within(setup).findByRole('button', { name: 'Start interview for this role' }))

    const first = await screen.findByLabelText('Your Answer')
    await user.type(first, 'Only for the first question')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    const second = await screen.findByLabelText('Your Answer')

    expect(second).toHaveValue('')
  })

  it('opens the technical setup from its navigation item', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Technical Interview' }))
    expect(screen.getByRole('region', { name: 'Technical Interview Setup' })).toBeVisible()
  })

  it('opens the profile overview from the account menu, and the full profile from there', async () => {
    mockApi({ ...signedIn(), '/api/interview/history?since=1970-01-01T00%3A00%3A00.000Z': [] })
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'My Profile' }))
    expect(await screen.findByRole('heading', { name: /0 practice sessions in/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }))
    expect(screen.getByRole('heading', { name: 'About Me' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Skills & Experience' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Career Preferences' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Career Priorities' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit About Me' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back to overview' }))
    expect(screen.getByRole('button', { name: 'Edit Profile' })).toBeInTheDocument()
  })
})

describe('Job Search recommendations', () => {
  const feedCalls = (fetchMock: ReturnType<typeof mockApi>) =>
    fetchMock.mock.calls.filter(([url]) => url === '/api/jobs/feed').length

  it('loads the shared rows for Home, and once for Job Search', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<App />)
    // Home shows the first few recommended jobs.
    expect(await screen.findByRole('region', { name: 'New jobs for you' })).toBeInTheDocument()
    expect(feedCalls(fetchMock)).toBe(1)

    await openJobSearch(user)
    const latest = await screen.findByRole('list', { name: 'Latest postings' })
    expect(within(latest).getAllByRole('listitem')).toHaveLength(4) // four cards a row
    expect(screen.getByRole('list', { name: 'Remote picks' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'See all (5) ›' })).toBeInTheDocument()
    expect(feedCalls(fetchMock)).toBe(2)

    // Back on Home it asks again (the server keeps the rows cached); Job Search doesn't.
    await user.click(screen.getByRole('button', { name: 'Home' }))
    await openJobSearch(user)
    expect(feedCalls(fetchMock)).toBe(3)
  })

  it("opens a job picked on Home straight at its page", async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    const home = await screen.findByRole('region', { name: 'New jobs for you' })
    const first = (await within(home).findAllByRole('listitem'))[0]
    await user.click(within(first).getByRole('button'))
    expect(screen.getByRole('button', { name: 'Job Search' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('button', { name: /Back to recommended jobs/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: FEED.rows[0].jobs[0].title })).toBeInTheDocument()
  })

  it('marks postings from the last three days as New', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    const cards = within(await screen.findByRole('list', { name: 'Latest postings' })).getAllByRole('listitem')
    expect(within(cards[0]).getByText('New')).toBeInTheDocument()
    expect(within(cards[1]).queryByText('New')).not.toBeInTheDocument()
  })

  it('ranks jobs by the profile skills they mention, without repeating cards on screen', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    const fits = await screen.findByRole('list', { name: 'Good fits for your skills' })
    expect(within(fits).getAllByRole('listitem')).toHaveLength(1)
    expect(within(fits).getByRole('button', { name: 'Data Engineering Intern' })).toBeInTheDocument()
    expect(screen.getByText('· Python, Java, React')).toBeInTheDocument()
  })

  it('has no skills row when signed out', async () => {
    mockApi(SIGNED_OUT)
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    await screen.findByRole('list', { name: 'Latest postings' })
    expect(screen.queryByRole('list', { name: 'Good fits for your skills' })).not.toBeInTheDocument()
  })

  it('opens a card on its job page and comes back to the rows', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    const latest = await screen.findByRole('list', { name: 'Latest postings' })
    await user.click(within(latest).getByRole('button', { name: 'Feed Role 1' }))

    expect(await screen.findByRole('article', { name: 'Feed Role 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back to recommended jobs' }))
    expect(screen.getByRole('list', { name: 'Latest postings' })).toBeInTheDocument()
  })

  it('lists a whole row with See all, and a job opened there goes back to that list', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    await user.click(await screen.findByRole('button', { name: 'See all (5) ›' }))

    const list = screen.getByRole('list', { name: 'Latest postings' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    await user.click(within(list).getByRole('button', { name: /Data Engineering Intern/ }))
    await user.click(await screen.findByRole('button', { name: 'Back to Latest postings' }))
    await user.click(screen.getByRole('button', { name: 'Back to recommended jobs' }))
    expect(screen.getByRole('list', { name: 'Remote picks' })).toBeInTheDocument()
  })

  it('swaps the rows for search results, and back', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<App />)
    await searchJobs(user)
    expect(await screen.findByRole('list', { name: 'Job results' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Latest postings' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back to recommended jobs' }))
    expect(screen.getByRole('list', { name: 'Latest postings' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Job results' })).not.toBeInTheDocument()
  })

  it('saves a job from its card', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    const save = await screen.findByRole('button', { name: 'Save Feed Role 1 at Feed Company 1' })
    await user.click(save)
    expect(fetchMock).toHaveBeenCalledWith('/api/saved-jobs', expect.objectContaining({ method: 'POST' }))
    await waitFor(() => expect(save).toHaveAttribute('aria-pressed', 'true'))
  })

  it('says so when the rows cannot be loaded, and search still works', async () => {
    mockApi({ '/api/jobs/feed': new HttpReply(502, 'Bad Gateway', { detail: { message: 'quota used up', code: 'job_api_error' } }) })
    const user = userEvent.setup()
    render(<App />)
    await openJobSearch(user)
    expect(await screen.findByText(/Couldn't load recommended jobs: .*quota used up/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Describe a job you want'), 'Software Engineer Intern')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('list', { name: 'Job results' })).toBeInTheDocument()
  })
})

describe('Profile photo', () => {
  it('shows the account photo in the top bar, and initials without one', async () => {
    mockApi({ '/api/auth/me': { id: 1, username: 'student', avatar_url: '/api/profile/avatar?v=7' } })
    const view = render(<App />)
    const button = await screen.findByRole('button', { name: 'Account menu' })
    await waitFor(() => expect(button.querySelector('img')).toHaveAttribute('src', '/api/profile/avatar?v=7'))
    view.unmount()

    mockApi()
    render(<App />)
    const plain = await screen.findByRole('button', { name: 'Account menu' })
    await waitFor(() => expect(plain).toHaveTextContent('ST'))
    expect(plain.querySelector('img')).toBeNull()
  })
})
