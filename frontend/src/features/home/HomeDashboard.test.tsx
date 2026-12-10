import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../test/account'
import type { Job } from '../../types'
import { greeting } from './greeting'
import HomeDashboard from './HomeDashboard'

const job = (id: string, company: string, title: string): Job => ({
  id,
  company,
  title,
  location: 'Columbus, OH',
  description: '',
  url: '',
  company_logo: '',
  posted_at: '2 days ago',
})

const JOBS = [job('j1', 'Teradata', 'Software Engineering Intern'), job('j2', 'OCLC', 'Software Engineer Summer Intern')]

const now = new Date()
const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * 24 * 3600 * 1000).toISOString()

function mockApi(personal: 'filled' | 'empty' = 'filled') {
  const filled = personal === 'filled'
  const routes: Record<string, unknown> = {
    '/api/jobs/feed': { rows: [{ key: 'latest', title: 'Latest postings', subtitle: '', jobs: [...JOBS, JOBS[0]] }] },
    '/api/interview/history': filled
      ? [
          { id: 's1', started_at: iso(0), company: 'Google', position: 'Software Engineer Intern', mode: 'behavioral', answered: 5, completed: true, scores: [8, 8, 8, 8, 8] },
        ]
      : [],
    '/api/journey/summary': {
      badges: [],
      this_week: { interviews: filled ? 3 : 0, average_score: filled ? 7.6 : null, check_ins: 1, applications: 0 },
      last_week: { interviews: 1, average_score: filled ? 7.2 : null, check_ins: 0, applications: 0 },
    },
    '/api/applications': filled
      ? [
          { id: 1, company: 'Google', role: 'SWE Intern', status: 'interview', applied_on: null, link: '', notes: '', pinned_at: iso(1), created_at: iso(5), updated_at: iso(2) },
          { id: 2, company: 'Meta', role: 'PM Intern', status: 'applied', applied_on: null, link: '', notes: '', pinned_at: null, created_at: iso(4), updated_at: iso(0) },
        ]
      : [],
    '/api/resume/versions': filled
      ? {
          current_id: 7,
          versions: [
            { id: 7, source: 'upload', note: 'For Google', file_name: 'resume.pdf', chars: 900, created_at: iso(1), pdf_version_id: 7 },
            { id: 6, source: 'upload', note: '', file_name: 'old.pdf', chars: 800, created_at: iso(9), pdf_version_id: 6 },
          ],
        }
      : { current_id: null, versions: [] },
    '/api/community/posts': {
      items: [{ id: 42, section: 'questions', title: 'Is a two-page resume too long?', comments: 3, views: 140 }],
      total: 1,
    },
  }
  const fetchMock = vi.fn(async (url: string) => {
    const path = url.split('?')[0]
    if (path === '/api/journey/days') {
      const today = new Date()
      const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      return Response.json({ month: day.slice(0, 7), days: [{ day, checked_in: filled, practice: 0 }], checked_in: 1, total_checked_in: 1 })
    }
    if (!(path in routes)) throw new Error(`unmocked route: ${url}`)
    return Response.json(routes[path])
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('greeting', () => {
  it('follows the time of day', () => {
    const at = (hour: number) => greeting(new Date(2026, 11, 10, hour, 30))
    expect(at(7)).toBe('Good morning')
    expect(at(13)).toBe('Good afternoon')
    expect(at(21)).toBe('Good evening')
    expect(at(2)).toBe('Good morning')
  })
})

describe('HomeDashboard', () => {
  it("greets the student and shows this week, applications, jobs, the resume and the community", async () => {
    mockApi()
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<HomeDashboard active onOpen={onOpen} />, { wrapper: account() })

    expect(screen.getByRole('heading', { level: 1, name: /, Demo$/ })).toBeInTheDocument()
    expect(await screen.findByText('Checked in today')).toBeInTheDocument()
    expect(screen.getByText('1-day')).toBeInTheDocument()

    const week = screen.getByRole('region', { name: 'This week' })
    expect(await within(week).findByText('3')).toBeInTheDocument()
    expect(within(week).getByText('↑ 0.4')).toBeInTheDocument()

    const apps = screen.getByRole('region', { name: 'Applications' })
    expect(await within(apps).findByText('All 2 ›')).toBeInTheDocument()
    // The pinned one, though Meta changed more recently.
    expect(within(apps).getByText('Google')).toBeInTheDocument()

    const jobs = screen.getByRole('region', { name: 'New jobs for you' })
    const cards = await within(jobs).findAllByRole('listitem')
    expect(cards).toHaveLength(2) // the repeat is left out
    await user.click(within(cards[0]).getByRole('button'))
    expect(onOpen).toHaveBeenLastCalledWith({ to: 'job', job: JOBS[0] })

    const resume = screen.getByRole('region', { name: 'Resume' })
    expect(await within(resume).findByText('For Google')).toBeInTheDocument()
    await user.click(within(resume).getByRole('button', { name: 'Ask AI Mentor' }))
    expect(onOpen).toHaveBeenLastCalledWith({ to: 'resume', open: 'mentor' })

    const community = screen.getByRole('region', { name: 'From the community' })
    await user.click(await within(community).findByRole('button', { name: /two-page resume/ }))
    expect(onOpen).toHaveBeenLastCalledWith({ to: 'post', postId: 42 })
  })

  it('shows short empty states for a new student', async () => {
    mockApi('empty')
    render(<HomeDashboard active onOpen={vi.fn()} />, { wrapper: account() })
    expect(await screen.findByText(/No practice yet/)).toBeInTheDocument()
    expect(await screen.findByText(/No applications yet/)).toBeInTheDocument()
    expect(await screen.findByText(/No resume yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask AI Mentor' })).not.toBeInTheDocument()
    expect(screen.queryByText('Checked in today')).not.toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in, and loads only the public cards', async () => {
    const fetchMock = mockApi()
    const requireSignIn = vi.fn(async () => false)
    const user = userEvent.setup()
    render(<HomeDashboard active onOpen={vi.fn()} />, { wrapper: account({ user: null, requireSignIn }) })

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome to Career Assistant' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(requireSignIn).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /two-page resume/ })).toBeInTheDocument()
    const asked = fetchMock.mock.calls.map(([url]) => String(url).split('?')[0])
    expect(asked.sort()).toEqual(['/api/community/posts', '/api/jobs/feed'])
  })

  it('loads nothing while Home is hidden', () => {
    const fetchMock = mockApi()
    render(<HomeDashboard active={false} onOpen={vi.fn()} />, { wrapper: account() })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
