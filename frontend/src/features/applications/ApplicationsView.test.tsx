import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../test/account'
import type { Application } from '../../types'
import ApplicationsView from './ApplicationsView'

afterEach(() => vi.unstubAllGlobals())

let nextId = 100
const app = (over: Partial<Application> = {}): Application => ({
  id: (nextId += 1),
  company: 'Aivana',
  role: 'Backend Engineer',
  status: 'applied',
  applied_on: '2026-12-01',
  link: '',
  notes: '',
  pinned_at: null,
  position: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})

/** A fake /api/applications that keeps its list; `fail` makes changes answer 500. */
function mockApi(initial: Application[], { fail = false } = {}) {
  let list = [...initial]
  let pins = 0 // later pins get later times, even within the same millisecond
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    if (fail && method !== 'GET') return new Response('{}', { status: 500 })
    if (url === '/api/applications' && method === 'GET') return new Response(JSON.stringify(list), { status: 200 })
    if (url === '/api/applications' && method === 'POST') {
      const created = app({ applied_on: null, ...body })
      list = [created, ...list]
      return new Response(JSON.stringify(created), { status: 201 })
    }
    if (url === '/api/applications/order' && method === 'PUT') {
      const ids: number[] = body.ids
      list = list.map((a) => ({ ...a, position: ids.indexOf(a.id) }))
      return new Response(JSON.stringify(ids.map((i) => list.find((a) => a.id === i))), { status: 200 })
    }
    const id = Number(url.split('/').pop())
    if (method === 'PATCH') {
      // Like the server: `pinned` sets or clears pinned_at (pinning again keeps the first time).
      const { pinned, ...changes } = body
      const pinnedAt = (a: Application) =>
        pinned === undefined ? a.pinned_at : pinned ? (a.pinned_at ?? new Date(Date.now() + (pins += 1)).toISOString()) : null
      list = list.map((a) => (a.id === id ? { ...a, ...changes, pinned_at: pinnedAt(a) } : a))
      return new Response(JSON.stringify(list.find((a) => a.id === id)), { status: 200 })
    }
    if (method === 'DELETE') {
      list = list.filter((a) => a.id !== id)
      return new Response(null, { status: 204 })
    }
    throw new Error(`unmocked route: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
const cells = (column: number) => rows().map((r) => within(r).getAllByRole('cell')[column].textContent)
const numbers = () => cells(0)
const companies = () => cells(1)

const handle = (company: string) => screen.getByRole('button', { name: new RegExp(`^Move .* at ${company}$`) })
const savedOrders = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => url === '/api/applications/order' && init?.method === 'PUT')
    .map(([, init]) => JSON.parse(String(init?.body)).ids as number[])

/** jsdom lays nothing out: rows 50 px tall, one under another, and a pointer that can be captured. */
function layOutRows() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const index = [...(this.parentElement?.children ?? [])].indexOf(this)
    return { top: index * 50, height: 50, bottom: index * 50 + 50, left: 0, right: 0, width: 0, x: 0, y: index * 50, toJSON() {} } as DOMRect
  })
  HTMLElement.prototype.setPointerCapture = () => {}
}

describe('ApplicationsView reordering', () => {
  afterEach(() => vi.restoreAllMocks())

  it('drags a row to a new place, renumbers, and saves the order', async () => {
    const [a, b, c] = [app({ company: 'A', applied_on: '2026-12-03' }), app({ company: 'B', applied_on: '2026-12-02' }), app({ company: 'C', applied_on: '2026-12-01' })]
    const fetchMock = mockApi([a, b, c])
    layOutRows()
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')
    expect(companies()).toEqual(['A', 'B', 'C'])

    fireEvent.pointerDown(handle('A'), { button: 0, clientY: 25, pointerId: 1 })
    fireEvent.pointerMove(handle('A'), { clientY: 130, pointerId: 1 }) // past C's middle (125)
    fireEvent.pointerUp(handle('A'), { clientY: 130, pointerId: 1 })

    await waitFor(() => expect(companies()).toEqual(['B', 'C', 'A']))
    expect(numbers()).toEqual(['1', '2', '3'])
    expect(savedOrders(fetchMock)).toEqual([[b.id, c.id, a.id]])
  })

  it('moves a row with the arrow keys', async () => {
    const [a, b] = [app({ company: 'A', applied_on: '2026-12-03' }), app({ company: 'B', applied_on: '2026-12-02' })]
    const fetchMock = mockApi([a, b])
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')
    fireEvent.keyDown(handle('A'), { key: 'ArrowDown' })
    await waitFor(() => expect(companies()).toEqual(['B', 'A']))
    expect(savedOrders(fetchMock)).toEqual([[b.id, a.id]])
    fireEvent.keyDown(handle('A'), { key: 'ArrowDown' }) // already last: nothing happens
    expect(savedOrders(fetchMock)).toHaveLength(1)
  })

  it('keeps unpinned rows below the pinned ones', async () => {
    const pinned = app({ company: 'Pinned', pinned_at: '2026-12-05T00:00:00Z' })
    const other = app({ company: 'Other' })
    const fetchMock = mockApi([pinned, other])
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')
    fireEvent.keyDown(handle('Other'), { key: 'ArrowUp' })
    expect(companies()).toEqual(['Pinned', 'Other'])
    expect(savedOrders(fetchMock)).toEqual([])
  })

  it('reorders only in All', async () => {
    mockApi([app({ company: 'A', status: 'applied' }), app({ company: 'B', status: 'applied' })])
    const user = userEvent.setup()
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Applied 2' }))
    expect(handle('A')).toBeDisabled()
    expect(handle('A')).toHaveAttribute('title', 'Show All to reorder')
  })

  it('puts the order back when saving it fails', async () => {
    mockApi([app({ company: 'A', applied_on: '2026-12-03' }), app({ company: 'B', applied_on: '2026-12-02' })], { fail: true })
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')
    fireEvent.keyDown(handle('A'), { key: 'ArrowDown' })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save the new order.")
    expect(companies()).toEqual(['A', 'B'])
  })
})

describe('ApplicationsView', () => {
  it('lists applications by date, newest first, undated last, with counts per status', async () => {
    mockApi([
      app({ company: 'Old', applied_on: '2026-10-01' }),
      app({ company: 'Undated', applied_on: null, status: 'wishlist' }),
      app({ company: 'New', applied_on: '2026-12-05', status: 'interview' }),
    ])
    render(<ApplicationsView />, { wrapper: account() })

    await screen.findByRole('table')
    expect(companies()).toEqual(['New', 'Old', 'Undated'])
    expect(screen.getByRole('button', { name: 'All 3' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Interview 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Offer 0' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Wishlist 1' }))
    expect(companies()).toEqual(['Undated'])
    await userEvent.click(screen.getByRole('button', { name: 'Offer 0' }))
    expect(screen.getByText('No applications with this status.')).toBeInTheDocument()
  })

  it('numbers the rows as shown, again after filtering or deleting', async () => {
    mockApi([
      app({ company: 'A', applied_on: '2026-12-03', status: 'offer' }),
      app({ company: 'B', applied_on: '2026-12-02' }),
      app({ company: 'C', applied_on: '2026-12-01', status: 'offer' }),
    ])
    render(<ApplicationsView />, { wrapper: account() })

    await screen.findByRole('table')
    expect(numbers()).toEqual(['1', '2', '3'])
    await userEvent.click(screen.getByRole('button', { name: 'Offer 2' }))
    expect(companies()).toEqual(['A', 'C'])
    expect(numbers()).toEqual(['1', '2'])

    await userEvent.click(screen.getByRole('button', { name: 'All 3' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete Backend Engineer at A' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(companies()).toEqual(['B', 'C']))
    expect(numbers()).toEqual(['1', '2'])
  })

  it('pins an application to the top, and back to its place when unpinned', async () => {
    const fetchMock = mockApi([
      app({ company: 'A', applied_on: '2026-12-03' }),
      app({ company: 'B', applied_on: '2026-12-02', status: 'offer' }),
      app({ company: 'C', applied_on: '2026-12-01', status: 'offer' }),
    ])
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')

    await userEvent.click(screen.getByRole('button', { name: 'Pin Backend Engineer at C' }))
    expect(companies()).toEqual(['C', 'A', 'B'])
    expect(numbers()).toEqual(['1', '2', '3'])
    const unpin = screen.getByRole('button', { name: 'Unpin Backend Engineer at C' })
    expect(unpin).toHaveAttribute('aria-pressed', 'true')
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ pinned: true })

    // The most recently pinned comes first, also within a status.
    await userEvent.click(screen.getByRole('button', { name: 'Pin Backend Engineer at B' }))
    expect(companies()).toEqual(['B', 'C', 'A'])
    await userEvent.click(screen.getByRole('button', { name: 'Offer 2' }))
    expect(companies()).toEqual(['B', 'C'])

    await userEvent.click(screen.getByRole('button', { name: 'All 3' }))
    await userEvent.click(screen.getByRole('button', { name: 'Unpin Backend Engineer at B' }))
    await userEvent.click(screen.getByRole('button', { name: 'Unpin Backend Engineer at C' }))
    await waitFor(() => expect(companies()).toEqual(['A', 'B', 'C']))
  })

  it('puts the pin back when pinning fails', async () => {
    mockApi([app({ company: 'A', applied_on: '2026-12-03' }), app({ company: 'B', applied_on: '2026-12-01' })], { fail: true })
    render(<ApplicationsView />, { wrapper: account() })
    await screen.findByRole('table')

    await userEvent.click(screen.getByRole('button', { name: 'Pin Backend Engineer at B' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't pin Backend Engineer at B.")
    expect(companies()).toEqual(['A', 'B'])
    expect(screen.getByRole('button', { name: 'Pin Backend Engineer at B' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('changes a status right in the table', async () => {
    const fetchMock = mockApi([app({ company: 'Nvidia', role: 'SWE Intern' })])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Status of SWE Intern at Nvidia' }), 'OA')
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ status: 'oa' })
    expect(screen.getByRole('button', { name: 'OA 1' })).toBeInTheDocument()
  })

  it('puts the status back when the change fails', async () => {
    mockApi([app({ company: 'Nvidia', role: 'SWE Intern' })], { fail: true })
    render(<ApplicationsView />, { wrapper: account() })

    const select = await screen.findByRole('combobox', { name: 'Status of SWE Intern at Nvidia' })
    await userEvent.selectOptions(select, 'Offer')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't change the status of SWE Intern at Nvidia.")
    expect(select).toHaveValue('applied')
  })

  it('adds an application from the dialog', async () => {
    const fetchMock = mockApi([])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: '+ Add your first application' }))
    const dialog = screen.getByRole('dialog', { name: 'Add an application' })
    const add = within(dialog).getByRole('button', { name: 'Add' })
    expect(add).toBeDisabled() // company and role first
    await userEvent.type(within(dialog).getByLabelText('Company'), ' Stripe ')
    await userEvent.type(within(dialog).getByLabelText('Role'), 'Full Stack Engineer')
    await userEvent.type(within(dialog).getByLabelText('Link'), 'stripe.com')
    expect(within(dialog).getByText('Start the link with http:// or https://')).toBeInTheDocument()
    expect(add).toBeDisabled()
    await userEvent.clear(within(dialog).getByLabelText('Link'))
    await userEvent.click(add)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      company: 'Stripe', role: 'Full Stack Engineer', status: 'wishlist', applied_on: null, link: '', notes: '',
    })
    expect(companies()).toEqual(['Stripe'])
  })

  it('says when the same company and role are already tracked, and still lets it be added', async () => {
    mockApi([
      app({ company: 'Google', role: 'Associate Product Manager', status: 'rejected', applied_on: '2026-10-14' }),
      app({ company: 'Google', role: 'Software Engineer' }),
    ])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: '+ Add application' }))
    const dialog = screen.getByRole('dialog', { name: 'Add an application' })
    await userEvent.type(within(dialog).getByLabelText('Company'), ' google ')
    await userEvent.type(within(dialog).getByLabelText('Role'), 'Data Scientist')
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument() // same company, other role: fine
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeEnabled()

    await userEvent.clear(within(dialog).getByLabelText('Role'))
    await userEvent.type(within(dialog).getByLabelText('Role'), 'associate  product manager')
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      /You already have Google · Associate Product Manager \(Rejected, applied Oct 14, 2026\)/,
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add anyway' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(companies()).toHaveLength(3)
  })

  it('does not count an application being edited as its own duplicate', async () => {
    mockApi([app({ company: 'Meta', role: 'MLE' }), app({ company: 'Meta', role: 'SWE' })])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit MLE at Meta' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit application' })
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument()
    await userEvent.clear(within(dialog).getByLabelText('Role'))
    await userEvent.type(within(dialog).getByLabelText('Role'), 'SWE')
    expect(within(dialog).getByRole('status')).toHaveTextContent('You already have Meta · SWE')
    expect(within(dialog).getByRole('button', { name: 'Save anyway' })).toBeEnabled()
  })

  it('edits an application', async () => {
    mockApi([app({ company: 'Meta', role: 'MLE', notes: 'Referral' })])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit MLE at Meta' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit application' })
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('Referral')
    await userEvent.clear(within(dialog).getByLabelText('Role'))
    await userEvent.type(within(dialog).getByLabelText('Role'), 'Machine Learning Engineer')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Machine Learning Engineer')).toBeInTheDocument()
  })

  it('deletes only after asking', async () => {
    mockApi([app({ company: 'Google', role: 'PM' })])
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete PM at Google' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(companies()).toEqual(['Google'])

    await userEvent.click(screen.getByRole('button', { name: 'Delete PM at Google' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete this application?' })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Track every job you apply to, from wishlist to offer.')).toBeInTheDocument()
  })

  it('links the company to the posting', async () => {
    mockApi([app({ company: 'Apple', link: 'https://example.com/jobs/9' })])
    render(<ApplicationsView />, { wrapper: account() })
    const link = await screen.findByRole('link', { name: 'Apple' })
    expect(link).toHaveAttribute('href', 'https://example.com/jobs/9')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('exports what is shown as CSV', async () => {
    mockApi([app({ company: 'Aivana' })])
    const blobs: Blob[] = []
    vi.stubGlobal('URL', { ...URL, createObjectURL: (b: Blob) => (blobs.push(b), 'blob:x'), revokeObjectURL: () => {} })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<ApplicationsView />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }))
    expect(click).toHaveBeenCalled()
    expect(await blobs[0].text()).toContain('Aivana,Backend Engineer,Applied,2026-12-01')
    click.mockRestore()
  })

  it('asks to sign in when signed out, and loads nothing', async () => {
    const fetchMock = mockApi([])
    const requireSignIn = vi.fn(async () => false)
    render(<ApplicationsView />, { wrapper: account({ user: null, requireSignIn }) })

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(requireSignIn).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
