import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NotificationItem } from '../../types'
import { describeNotification } from './labels'
import NotificationsMenu from './NotificationsMenu'

const BASE: NotificationItem = {
  id: 1,
  kind: 'replied',
  post_id: 12,
  post_title: 'Amazon SDE intern: OA, then one final',
  comment_id: 31,
  actor: 'Data Analyst Intern · Purdue University',
  count: 1,
  read: false,
  at: new Date().toISOString(),
}
const ITEMS: NotificationItem[] = [
  BASE,
  { ...BASE, id: 2, kind: 'replied_to_you', post_id: 13, post_title: 'Is a two-page resume too long?', comment_id: 40, actor: 'Anonymous' },
  { ...BASE, id: 3, kind: 'helpful', count: 2, actor: null, comment_id: null, read: true },
]

function mockApi(items: NotificationItem[] = ITEMS) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/community/notifications') return new Response(JSON.stringify(items))
    if (url === '/api/community/notifications/read' && init?.method === 'POST') return new Response(null, { status: 204 })
    throw new Error(`unmocked route: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('describeNotification', () => {
  it('says who replied, or how many, and keeps Helpful anonymous', () => {
    expect(describeNotification(BASE)).toBe('Data Analyst Intern · Purdue University replied to your topic')
    expect(describeNotification({ ...BASE, count: 3 })).toBe('3 new replies to your topic')
    expect(describeNotification({ ...BASE, kind: 'replied_to_you', actor: 'Anonymous' })).toBe('Anonymous replied to you')
    expect(describeNotification({ ...BASE, kind: 'replied_to_you', count: 2 })).toBe('2 replies to your reply')
    expect(describeNotification({ ...BASE, kind: 'helpful', actor: null })).toBe('Someone found your topic helpful')
    expect(describeNotification({ ...BASE, kind: 'helpful', count: 4 })).toBe('4 people found your topic helpful')
  })
})

describe('NotificationsMenu', () => {
  it('shows the unread count on the bell, and lists the latest when opened', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<NotificationsMenu unread={2} onOpen={vi.fn()} onChanged={vi.fn()} />)

    const bell = screen.getByRole('button', { name: 'Notifications, 2 unread' })
    expect(bell).toHaveTextContent('2')
    await user.click(bell)
    const panel = screen.getByRole('region', { name: 'Notifications' })
    const rows = await within(panel).findAllByRole('button', { name: /your topic|replied to you/ })
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Data Analyst Intern · Purdue University replied to your topic')
    expect(rows[0]).toHaveTextContent('Amazon SDE intern: OA, then one final')
    expect(rows[0]).toHaveClass('unread')
    expect(rows[2]).not.toHaveClass('unread')
  })

  it('opens the topic at its reply when one is chosen, and closes', async () => {
    mockApi()
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<NotificationsMenu unread={2} onOpen={onOpen} onChanged={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    await user.click(await screen.findByRole('button', { name: /Anonymous replied to you/ }))
    expect(onOpen).toHaveBeenCalledWith(13, 40)
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument()
  })

  it('marks all read', async () => {
    const fetchMock = mockApi()
    const onChanged = vi.fn()
    const user = userEvent.setup()
    render(<NotificationsMenu unread={2} onOpen={vi.fn()} onChanged={onChanged} />)
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    await user.click(await screen.findByRole('button', { name: 'Mark all read' }))

    expect(fetchMock).toHaveBeenCalledWith('/api/community/notifications/read', expect.objectContaining({ method: 'POST' }))
    expect(onChanged).toHaveBeenCalled()
    for (const row of screen.getAllByRole('button', { name: /your topic|replied to you/ })) expect(row).not.toHaveClass('unread')
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })

  it('says when there is nothing yet, shows no count at 0, and closes on Escape', async () => {
    mockApi([])
    const user = userEvent.setup()
    render(<NotificationsMenu unread={0} onOpen={vi.fn()} onChanged={vi.fn()} />)
    const bell = screen.getByRole('button', { name: 'Notifications' })
    expect(bell).not.toHaveTextContent(/\d/)
    await user.click(bell)
    expect(await screen.findByText('No notifications yet.')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument()
  })
})
