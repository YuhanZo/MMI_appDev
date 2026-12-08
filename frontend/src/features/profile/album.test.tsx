import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InterviewHistoryItem } from '../../types'
import AlbumCover from './AlbumCover'
import AlbumPage from './AlbumPage'
import { tierOf } from './albumItems'

afterEach(() => vi.unstubAllGlobals())

let next = 0
const interview = (over: Partial<InterviewHistoryItem> = {}): InterviewHistoryItem => {
  next += 1
  return {
    id: `s${next}`,
    started_at: new Date(2026, 5, next, 12).toISOString(),
    company: 'Example Company',
    position: `Role ${next}`,
    mode: 'behavioral',
    answered: 5,
    completed: true,
    scores: [6, 7, 6, 7, 6],
    ...over,
  }
}

const labels = () => within(screen.getByRole('list')).getAllByRole('listitem').map((c) => c.getAttribute('aria-label'))

function mockHistory(reply: InterviewHistoryItem[] | 'error') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (!url.startsWith('/api/interview/history?since=')) throw new Error(`unmocked route: ${url}`)
      if (reply === 'error') return new Response('{}', { status: 500 })
      return new Response(JSON.stringify(reply), { status: 200 })
    }),
  )
}

describe('tierOf', () => {
  it('locks unfinished interviews and grades the rest by their average', () => {
    expect(tierOf(interview({ completed: false, scores: [9, 9] }))).toBe('locked')
    expect(tierOf(interview({ scores: [8, 8, 8, 8, 8] }))).toBe('gold')
    expect(tierOf(interview({ scores: [6, 6, 6, 6, 6] }))).toBe('silver')
    expect(tierOf(interview({ scores: [5, 6, 5, 6, 5] }))).toBe('plain')
    expect(tierOf(interview({ mode: 'coding', scores: [] }))).toBe('plain')
  })
})

describe('AlbumCover', () => {
  it('fans out the latest three cards, newest first, and opens the album', async () => {
    const onOpen = vi.fn()
    const history = [interview(), interview(), interview({ position: 'Data Analyst' })]
    history.push(interview({ position: 'Backend Engineer', company: 'Aivana', completed: false, answered: 1, scores: [7] }))
    render(<AlbumCover history={history} onOpen={onOpen} />)

    const fan = screen.getByRole('region', { name: 'Interview album' }).querySelector('.album-fan')!
    const cards = [...fan.querySelectorAll('.album-card')].map((c) => c.getAttribute('aria-label'))
    expect(cards).toEqual([
      'No. 4: Backend Engineer at Aivana',
      'No. 3: Data Analyst at Example Company',
      `No. 2: ${history[1].position} at Example Company`,
    ])
    expect(fan).toHaveAttribute('aria-hidden', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Open album →' }))
    expect(onOpen).toHaveBeenCalled()
  })

  it('shows blank cards before the first interview', () => {
    render(<AlbumCover history={[]} onOpen={() => {}} />)
    expect(screen.getByText('Your first interview becomes a card.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open album →' })).toBeInTheDocument()
  })
})

describe('AlbumPage', () => {
  it('shows every interview as a card, newest first, with its tier', async () => {
    mockHistory([
      interview({ position: 'Data Analyst', scores: [8, 9, 8, 9, 8] }),
      interview({ mode: 'coding', company: '', position: 'Two Items Within Budget', completed: false, answered: 0, scores: [] }),
      interview({ position: 'Backend Engineer', company: 'Aivana' }),
    ])
    render(<AlbumPage onBack={() => {}} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Interview Album' })).toBeInTheDocument()
    await screen.findByRole('list')
    expect(labels()).toEqual([
      'No. 3: Backend Engineer at Aivana',
      'No. 2: Two Items Within Budget',
      'No. 1: Data Analyst at Example Company',
    ])
    const [silver, locked, gold] = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(gold).toHaveClass('tier-gold')
    expect(within(gold).getByText('Gold card')).toBeInTheDocument()
    expect(within(gold).getByText('8.4')).toBeInTheDocument()
    expect(silver).toHaveClass('tier-silver')
    expect(locked).toHaveClass('tier-locked')
    expect(within(locked).getByText('Unfinished')).toBeInTheDocument()
    expect(within(locked).getByText('Coding problem')).toBeInTheDocument()
  })

  it('filters by interview type and keeps each card its number', async () => {
    mockHistory([interview(), interview({ mode: 'coding', company: '', position: 'Squares' })])
    render(<AlbumPage onBack={() => {}} />)
    await screen.findByRole('list')

    await userEvent.click(screen.getByRole('button', { name: 'Coding' }))
    expect(labels()).toEqual(['No. 2: Squares'])
    await userEvent.click(screen.getByRole('button', { name: 'Technical' }))
    expect(screen.getByText('No interviews of this type yet.')).toBeInTheDocument()
  })

  it('goes back to the overview', async () => {
    mockHistory([])
    const onBack = vi.fn()
    render(<AlbumPage onBack={onBack} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to overview' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('says so when the history cannot be loaded', async () => {
    mockHistory('error')
    render(<AlbumPage onBack={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your interviews")
  })
})
