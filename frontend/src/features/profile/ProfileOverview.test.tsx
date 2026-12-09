import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InterviewHistoryItem } from '../../types'
import { account } from '../../test/account'
import ProfileOverview from './ProfileOverview'
import ProfilePage from './ProfilePage'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// The badges entry and page: nothing earned, a quiet week.
const QUIET = { interviews: 0, average_score: null, check_ins: 0, applications: 0 }
const NO_BADGES = { badges: [{ id: 'first_steps', earned_on: null, progress: 0, goal: 1 }], this_week: QUIET, last_week: QUIET }

function mockHistory(reply: InterviewHistoryItem[] | 'error') {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith('/api/journey/summary?')) return new Response(JSON.stringify(NO_BADGES), { status: 200 })
    if (!url.startsWith('/api/interview/history?since=')) throw new Error(`unmocked route: ${url}`)
    if (reply === 'error') return new Response('{}', { status: 500 })
    return new Response(JSON.stringify(reply), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const daysAgo = (n: number, scores: number[] = []): InterviewHistoryItem => {
  const at = new Date()
  at.setHours(12, 0, 0, 0)
  at.setDate(at.getDate() - n)
  return { id: `s${n}`, started_at: at.toISOString(), company: 'Example Company', position: 'Software Engineer Intern', mode: 'behavioral', answered: scores.length, completed: false, scores }
}

describe('ProfileOverview', () => {
  it('shows who the student is, their practice streaks and their scores', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 5, 15, 18, 0))
    mockHistory([daysAgo(2, [6, 8]), daysAgo(1, [4]), daysAgo(0), daysAgo(0)])
    render(<ProfileOverview onOpenAlbum={() => {}} onOpenBadges={() => {}} onEdit={() => {}} />, { wrapper: account() })

    expect(within(screen.getByRole('region', { name: 'About you' })).getByText('Demo User')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '4 practice sessions in 2026' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Current streak' })).getByText('3 days')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Best streak' })).getByText('3 days')).toBeInTheDocument()
    expect(screen.getByText('Avg 6.0/10')).toBeInTheDocument()
    expect(screen.getByText('3 answers')).toBeInTheDocument()
  })

  it('opens the full profile from Edit Profile', async () => {
    mockHistory([])
    const onEdit = vi.fn()
    const user = userEvent.setup()
    render(<ProfileOverview onEdit={onEdit} onOpenAlbum={() => {}} onOpenBadges={() => {}} />, { wrapper: account() })

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('No scores yet')).toBeInTheDocument()
  })

  it('says so when the history cannot be loaded', async () => {
    mockHistory('error')
    render(<ProfileOverview onOpenAlbum={() => {}} onOpenBadges={() => {}} onEdit={() => {}} />, { wrapper: account() })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your practice history")
  })

  it('celebrates the 10th completed interview once', async () => {
    const done = Array.from({ length: 10 }, (_, i) => ({ ...daysAgo(i, [7]), id: `d${i}`, completed: true }))
    mockHistory(done)
    const { unmount } = render(<ProfileOverview onOpenAlbum={() => {}} onOpenBadges={() => {}} onEdit={() => {}} />, { wrapper: account() })
    const dialog = await screen.findByRole('dialog', { name: '10 interviews completed' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Thanks' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    render(<ProfileOverview onOpenAlbum={() => {}} onOpenBadges={() => {}} onEdit={() => {}} />, { wrapper: account() })
    expect(await screen.findByRole('region', { name: 'Interview album' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('ProfilePage', () => {
  it('opens the interview album from the overview and comes back', async () => {
    mockHistory([daysAgo(1, [7])])
    render(<ProfilePage />, { wrapper: account() })
    await userEvent.click(await screen.findByRole('button', { name: 'Open album →' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Interview Album' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to overview' }))
    expect(await screen.findByRole('region', { name: 'Interview album' })).toBeInTheDocument()
  })

  it('opens the badges from the overview and comes back', async () => {
    mockHistory([daysAgo(1, [7])])
    render(<ProfilePage />, { wrapper: account() })
    await userEvent.click(await screen.findByRole('button', { name: /^Badges/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Badges' })).toBeInTheDocument()
    expect(await screen.findByText('A fresh week. One interview gets it going.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to overview' }))
    expect(await screen.findByRole('region', { name: 'Interview album' })).toBeInTheDocument()
  })
})
