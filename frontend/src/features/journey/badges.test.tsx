import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Badge, BadgeId, JourneySummary, WeekStats } from '../../types'
import BadgesEntry from './BadgesEntry'
import BadgesPage from './BadgesPage'
import { progressText, weekLine } from './badges'

afterEach(() => vi.unstubAllGlobals())

const IDS: BadgeId[] = [
  'first_steps', 'ten_down', 'gold_standard', 'all_rounder', 'perfect_answer', 'week_of_habit',
  'thirty_days', 'first_application', 'ten_applications', 'got_the_call', 'offer', 'first_post',
]
const week = (over: Partial<WeekStats> = {}): WeekStats => ({ interviews: 0, average_score: null, check_ins: 0, applications: 0, ...over })

function summary(earned: Partial<Record<BadgeId, string>>, over: Partial<JourneySummary> = {}): JourneySummary {
  return {
    badges: IDS.map((id): Badge => ({ id, earned_on: earned[id] ?? null, progress: earned[id] ? 1 : 0, goal: 1 })),
    this_week: week(),
    last_week: week(),
    ...over,
  }
}

function mockSummary(reply: JourneySummary | 'error') {
  const fetchMock = vi.fn(async (url: string) => {
    if (!url.startsWith('/api/journey/summary?tz=')) throw new Error(`unmocked route: ${url}`)
    if (reply === 'error') return new Response('{}', { status: 500 })
    return new Response(JSON.stringify(reply), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('weekLine', () => {
  it('compares this week with last', () => {
    expect(weekLine(week(), week({ interviews: 3 }))).toBe('A fresh week. One interview gets it going.')
    expect(weekLine(week({ interviews: 3 }), week({ interviews: 1 }))).toBe('2 more interviews than last week.')
    expect(weekLine(week({ interviews: 2, average_score: 8 }), week({ interviews: 2, average_score: 7 }))).toBe('Your scores are up on last week.')
    expect(weekLine(week({ interviews: 2, average_score: 6 }), week({ interviews: 2, average_score: 7 }))).toBe('Keeping pace with last week.')
    expect(weekLine(week({ check_ins: 1 }), week({ interviews: 4 }))).toBe('Every session counts. Keep going.')
  })
})

describe('progressText', () => {
  it('says how far along a locked badge is', () => {
    expect(progressText({ id: 'ten_applications', earned_on: null, progress: 6, goal: 10 })).toBe('6 / 10')
    expect(progressText({ id: 'week_of_habit', earned_on: null, progress: 2, goal: 7 })).toBe('2 / 7 this month')
    expect(progressText({ id: 'perfect_answer', earned_on: null, progress: 9, goal: 10 })).toBe('best 9 / 10')
    expect(progressText({ id: 'perfect_answer', earned_on: null, progress: 0, goal: 10 })).toBe('no scores yet')
  })
})

describe('BadgesEntry', () => {
  it('shows how many badges are earned and opens the page', async () => {
    mockSummary(summary({ first_steps: '2026-11-18', offer: '2026-12-09' }))
    const onOpen = vi.fn()
    render(<BadgesEntry onOpen={onOpen} />)
    const entry = await screen.findByRole('button', { name: /Badges 2 \/ 12/ })
    await userEvent.click(entry)
    expect(onOpen).toHaveBeenCalled()
  })
})

describe('BadgesPage', () => {
  it('shows this week against last and every badge, earned or how far along', async () => {
    mockSummary(
      summary(
        { first_steps: '2026-11-18', got_the_call: '2026-12-09' },
        { this_week: week({ interviews: 4, average_score: 7.6, check_ins: 2 }), last_week: week({ interviews: 2, average_score: 7.2, check_ins: 2 }) },
      ),
    )
    render(<BadgesPage onBack={() => {}} />)

    const thisWeek = await screen.findByRole('region', { name: 'This week' })
    expect(within(thisWeek).getByText('Interviews').parentElement).toHaveTextContent('Interviews4↑up 2')
    expect(within(thisWeek).getByText('Average score').parentElement).toHaveTextContent('Average score7.6↑up 0.4')
    expect(within(thisWeek).getByText('Check-ins').parentElement).toHaveTextContent('Check-ins2—')
    expect(within(thisWeek).getByText('2 more interviews than last week.')).toBeInTheDocument()

    const wall = screen.getByRole('region', { name: 'Badges' })
    expect(within(wall).getByText('2 of 12 earned')).toBeInTheDocument()
    const items = within(wall).getAllByRole('listitem')
    expect(items).toHaveLength(12)
    expect(items[0]).toHaveTextContent('First Steps')
    expect(items[0]).toHaveTextContent('Earned.')
    expect(items[1]).toHaveTextContent('Ten Down')
    expect(items[1]).toHaveTextContent('Locked. Finish 10 practice interviews.')
  })

  it('goes back, and says so when it cannot load', async () => {
    mockSummary('error')
    const onBack = vi.fn()
    render(<BadgesPage onBack={onBack} />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your badges")
    await userEvent.click(screen.getByRole('button', { name: 'Back to overview' }))
    expect(onBack).toHaveBeenCalled()
  })
})
