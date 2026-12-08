import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyMonth } from '../../types'
import CheckInMenu from './CheckInMenu'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 8, 10, 0)) // Tue Dec 8, 2026, local time
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function month(key: string, checked: number[], practice: Record<number, number> = {}, total = checked.length): JourneyMonth {
  const [y, m] = key.split('-').map(Number)
  const length = new Date(y, m, 0).getDate()
  return {
    month: key,
    days: Array.from({ length }, (_, i) => ({
      day: `${key}-${String(i + 1).padStart(2, '0')}`,
      checked_in: checked.includes(i + 1),
      practice: practice[i + 1] ?? 0,
    })),
    checked_in: checked.length,
    total_checked_in: total,
  }
}

function mockApi(months: Record<string, JourneyMonth>, checkIn: 'ok' | 'already' | 'error' = 'ok') {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/journey/days?')) {
      const key = new URL(url, 'http://x').searchParams.get('month')!
      return new Response(JSON.stringify(months[key] ?? month(key, [])), { status: 200 })
    }
    if (url === '/api/journey/checkins' && init?.method === 'POST') {
      if (checkIn === 'error') return new Response('{}', { status: 500 })
      const { day } = JSON.parse(String(init.body))
      return new Response(JSON.stringify({ day, already_checked_in: checkIn === 'already' }), { status: checkIn === 'ok' ? 201 : 200 })
    }
    throw new Error(`unmocked route: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const card = () => screen.getByRole('region', { name: 'Daily check-in' })

/** Renders the top-bar menu and opens it. */
async function openMenu() {
  render(<CheckInMenu />)
  await userEvent.click(screen.getByRole('button', { name: /^Daily check-in/ }))
  return card()
}

describe('CheckInMenu', () => {
  it("shows this month's check-ins, practice days and lit marks", async () => {
    mockApi({ '2026-12': month('2026-12', [1, 2, 3, 4, 5, 7], { 2: 1, 7: 3 }, 40) })
    await openMenu()

    expect(await within(card()).findByText('December 2026')).toBeInTheDocument()
    expect(await screen.findByText(/this month/)).toHaveTextContent('6 days this month · 40 in total')
    expect(screen.getByText('December 7: checked in, 3 practice interviews')).toBeInTheDocument()
    expect(screen.getByText('December 6: not checked in')).toBeInTheDocument()
    const marks = within(screen.getByRole('list', { name: 'Monthly marks' })).getAllByRole('listitem')
    expect(marks.map((m) => m.getAttribute('aria-label'))).toEqual(['5 days, reached', '10 days', '15 days', '20 days', '25 days'])
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled()
  })

  it("checks in today, with the browser's own date", async () => {
    const fetchMock = mockApi({ '2026-12': month('2026-12', [1], {}, 9) })
    await openMenu()

    await userEvent.click(await screen.findByRole('button', { name: 'Check in for today' }))
    expect(await screen.findByText('Checked in today')).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(([url]) => url === '/api/journey/checkins')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ day: '2026-12-08' })
    expect(screen.getByText(/this month/)).toHaveTextContent('2 days this month · 10 in total')
    expect(screen.getByText('December 8: checked in')).toBeInTheDocument()
  })

  it("doesn't count a day twice", async () => {
    mockApi({ '2026-12': month('2026-12', [1], {}, 9) }, 'already')
    await openMenu()
    await userEvent.click(await screen.findByRole('button', { name: 'Check in for today' }))
    expect(await screen.findByText('Checked in today')).toBeInTheDocument()
    expect(screen.getByText(/this month/)).toHaveTextContent('1 day this month · 9 in total')
  })

  it('says so when it was checked in already', async () => {
    mockApi({ '2026-12': month('2026-12', [8]) })
    await openMenu()
    expect(await screen.findByText('Checked in today')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check in for today' })).not.toBeInTheDocument()
  })

  it('shows an earlier month, read only', async () => {
    mockApi({ '2026-11': month('2026-11', [3, 4], {}, 12) })
    await openMenu()
    await screen.findByRole('button', { name: 'Check in for today' })

    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(await within(card()).findByText('November 2026')).toBeInTheDocument()
    expect(await screen.findByText(/this month/)).toHaveTextContent('2 days this month · 12 in total')
    expect(screen.queryByRole('button', { name: 'Check in for today' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled()
  })

  it('says so when checking in fails', async () => {
    mockApi({}, 'error')
    await openMenu()
    await userEvent.click(await screen.findByRole('button', { name: 'Check in for today' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't check in. Please try again.")
    expect(screen.getByRole('button', { name: 'Check in for today' })).toBeEnabled()
  })

  it('marks the icon until today is checked in', async () => {
    mockApi({ '2026-12': month('2026-12', [1]) })
    render(<CheckInMenu />)
    expect(await screen.findByRole('button', { name: 'Daily check-in, not checked in today' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Daily check-in/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Check in for today' }))
    expect(await screen.findByText('Checked in today')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Daily check-in' })).toBeInTheDocument()
  })

  it('carries no mark once today is checked in', async () => {
    const fetchMock = mockApi({ '2026-12': month('2026-12', [8]) })
    render(<CheckInMenu />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Daily check-in' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /not checked in today/ })).not.toBeInTheDocument()
  })

  it('closes on Escape or a click outside', async () => {
    mockApi({})
    await openMenu()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Daily check-in' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Daily check-in/ }))
    expect(card()).toBeInTheDocument()
    await userEvent.click(document.body)
    expect(screen.queryByRole('region', { name: 'Daily check-in' })).not.toBeInTheDocument()
  })
})
