import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../test/account'
import type { Comment, Post, PostSummary } from '../../types'
import CommunityView from './CommunityView'

const REPORT: Post = {
  id: 1,
  section: 'interview',
  title: 'Example Corp SWE intern: OA and two rounds',
  excerpt: 'Online assessment first, then two rounds.',
  body: 'Example Corp SWE intern: OA and two rounds\nOnline assessment first, then two rounds.',
  author: 'Software Engineer Intern · The Ohio State University',
  votes: 4,
  comments: 1,
  views: 1234,
  voted: false,
  pinned: false,
  participants: ['Software Engineer Intern · The Ohio State University', 'Anonymous'],
  created_at: '2026-12-01T12:00:00Z',
  updated_at: '2026-12-01T12:00:00Z',
  last_activity_at: '2026-12-02T09:00:00Z',
  mine: false,
}
const QUESTION: Post = {
  ...REPORT,
  id: 2,
  section: 'question',
  title: 'Is a two-page resume too long?',
  excerpt: 'For an internship?',
  body: 'Is a two-page resume too long?\nFor an internship?',
  author: 'Computer Science and Engineering',
  votes: 0,
  comments: 0,
  views: 12,
  participants: ['Computer Science and Engineering'],
  mine: true,
}
const COMMENT: Comment = { id: 7, author: 'Anonymous', body: 'Thanks, this helps!', mine: false, created_at: '2026-12-02T09:00:00Z' }
const ME = 'Data Analyst Intern · Purdue University'

function summary(post: Post): PostSummary {
  const { body: _body, mine: _mine, updated_at: _updated, ...rest } = post
  return rest
}

const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status })

/** A small fake of the community API, keeping posts and replies as the server would. */
function mockApi({ pinned = false } = {}) {
  const posts = new Map<number, Post>([{ ...REPORT, pinned }, QUESTION].map((p) => [p.id, { ...p }]))
  const comments = new Map<number, Comment[]>([[1, [COMMENT]], [2, []]])
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const path = url.split('?')[0]
    if (path === '/api/community/me') return json({ label: ME })
    if (path === '/api/community/posts' && method === 'GET') {
      const params = new URLSearchParams(url.split('?')[1])
      const items = [...posts.values()].filter((p) => p.section === params.get('section')).map(summary)
      return json({ items, total: items.length })
    }
    if (path === '/api/community/posts' && method === 'POST') {
      const [title] = body.body.split('\n')
      const created: Post = { ...REPORT, ...body, title, id: 3, author: ME, mine: true, votes: 0, comments: 0, participants: [ME] }
      posts.set(3, created)
      comments.set(3, [])
      return json(created, 201)
    }
    const match = path.match(/^\/api\/community\/posts\/(\d+)(\/\w+)?$/)
    if (match) {
      const id = Number(match[1])
      const post = posts.get(id)!
      if (match[2] === '/comments' && method === 'GET') return json(comments.get(id))
      if (match[2] === '/comments' && method === 'POST') {
        const added = { id: 70, author: ME, body: body.body, mine: true, created_at: '2026-12-06T10:00:00Z' }
        comments.set(id, [...comments.get(id)!, added])
        return json(added, 201)
      }
      if (match[2] === '/vote') {
        const voted = method === 'POST'
        post.votes += voted === post.voted ? 0 : voted ? 1 : -1
        post.voted = voted
        return json({ votes: post.votes, voted })
      }
      if (method === 'PUT') {
        posts.set(id, { ...post, body: body.body, title: body.body.split('\n')[0] })
        return json(posts.get(id))
      }
      if (method === 'DELETE') {
        posts.delete(id)
        return json(null, 204)
      }
      return json(post)
    }
    if (url.startsWith('/api/community/comments/') && method === 'DELETE') return json(null, 204)
    throw new Error(`unmocked route: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const calls = (fetchMock: ReturnType<typeof mockApi>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === method && String(url).startsWith(path))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('CommunityView', () => {
  it("opens on Interview reports and lists that section's topics in a table", async () => {
    const fetchMock = mockApi()
    render(<CommunityView />, { wrapper: account() })

    expect(screen.getByRole('button', { name: 'Interview reports' })).toHaveAttribute('aria-current', 'page')
    const table = await screen.findByRole('table', { name: 'Topics' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Topic', 'Participants', 'Replies', 'Views', 'Activity'])
    const row = within(table).getByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }).closest('tr')!
    expect(row).toHaveTextContent('Software Engineer Intern · The Ohio State University') // the Profile, not a username
    expect(row).toHaveTextContent('1.2k')
    expect(within(table).queryByText('Is a two-page resume too long?')).not.toBeInTheDocument() // another section
    expect(String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])).toContain('section=interview')
  })

  it('switches sections, sorts, and searches', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await screen.findByRole('table', { name: 'Topics' })
    const lastList = () => String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])

    await user.click(screen.getByRole('button', { name: 'Questions' }))
    expect(await screen.findByRole('button', { name: 'Is a two-page resume too long?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Questions' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('button', { name: 'Top' }))
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument() // one field, Enter searches
    await user.type(screen.getByRole('searchbox', { name: 'Search topics' }), 'resume{Enter}')
    await waitFor(() => {
      expect(lastList()).toContain('section=question')
      expect(lastList()).toContain('sort=top')
      expect(lastList()).toContain('q=resume')
    })
  })

  it('posts in the section that is open, with just a text box', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Questions' }))
    await user.click(screen.getByRole('button', { name: 'New topic' }))

    const form = screen.getByRole('form', { name: 'New topic' })
    expect(form).toHaveTextContent('Posting in Questions')
    expect(await within(form).findByText(ME)).toBeInTheDocument() // posting as, from the Profile
    expect(within(form).queryByRole('radio')).not.toBeInTheDocument() // no section to choose
    expect(within(form).getAllByRole('textbox')).toHaveLength(1) // nothing else to fill in

    expect(within(form).getByRole('button', { name: 'Post' })).toBeDisabled()
    await user.type(within(form).getByLabelText('Your post'), 'How early should I apply?{Enter}For summer internships.')
    await user.click(within(form).getByRole('button', { name: 'Post' }))

    expect(await screen.findByRole('heading', { name: 'How early should I apply?' })).toBeInTheDocument()
    const sent = JSON.parse(String(calls(fetchMock, 'POST', '/api/community/posts')[0][1]?.body))
    expect(sent).toEqual({ section: 'question', body: 'How early should I apply?\nFor summer internships.', anonymous: false })
  })

  it('posts anonymously when asked to, even with a Profile', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'New topic' }))

    const form = screen.getByRole('form', { name: 'New topic' })
    expect(await within(form).findByText(ME)).toBeInTheDocument()
    await user.click(within(form).getByRole('checkbox', { name: 'Post anonymously' }))
    expect(form).toHaveTextContent('as Anonymous')
    expect(within(form).queryByText(ME)).not.toBeInTheDocument()

    await user.type(within(form).getByLabelText('Your post'), 'Acme loop, rejected{Enter}Four rounds in one day.')
    await user.click(within(form).getByRole('button', { name: 'Post' }))
    await screen.findByRole('heading', { name: 'Acme loop, rejected' })
    expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/posts')[0][1]?.body))).toMatchObject({ anonymous: true })
  })

  it('opens a topic as a stream: the post, a summary, the replies', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    const post = await screen.findByRole('article', { name: 'Example Corp SWE intern: OA and two rounds' })
    expect(within(post).getByText('Software Engineer Intern · The Ohio State University')).toBeInTheDocument()
    expect(within(post).getByText(/Online assessment first, then two rounds\./)).toBeInTheDocument()
    const summary = screen.getByLabelText('Topic summary')
    expect(summary).toHaveTextContent('1 replies')
    expect(summary).toHaveTextContent('1.2k views')
    const reply = await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
    expect(within(reply).getByText('Thanks, this helps!')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back to topics' }))
    expect(await screen.findByRole('table', { name: 'Topics' })).toBeInTheDocument()
  })

  it('marks a post helpful and takes it back', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    await user.click(await screen.findByRole('button', { name: 'Helpful, 4' }))
    expect(await screen.findByRole('button', { name: 'Helpful, 5' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Helpful, 5' }))
    expect(await screen.findByRole('button', { name: 'Helpful, 4' })).toHaveAttribute('aria-pressed', 'false')
    expect(calls(fetchMock, 'DELETE', '/api/community/posts/1/vote')).toHaveLength(1)
  })

  it('replies, and deletes your own reply', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    await user.type(await screen.findByLabelText('Reply'), 'Which OA platform was it?')
    await user.click(screen.getByRole('button', { name: 'Reply' }))
    const mine = await screen.findByRole('article', { name: `Reply 2 by ${ME}` })
    expect(within(mine).getByText('Which OA platform was it?')).toBeInTheDocument()
    expect(screen.getByLabelText('Topic summary')).toHaveTextContent('2 replies')

    await user.click(within(mine).getByRole('button', { name: 'Delete reply' }))
    await waitFor(() => expect(screen.queryByText('Which OA platform was it?')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Topic summary')).toHaveTextContent('1 replies')
  })

  it('edits and deletes your own topic, and cannot mark it helpful', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Questions' }))
    await user.click(await screen.findByRole('button', { name: 'Is a two-page resume too long?' }))

    expect(await screen.findByRole('button', { name: 'Helpful, 0' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const form = screen.getByRole('form', { name: 'Edit topic' })
    expect(form).toHaveTextContent('Posting in Questions')
    expect(within(form).queryByRole('checkbox')).not.toBeInTheDocument() // how it was signed stays
    const box = within(form).getByLabelText('Your post')
    expect(box).toHaveValue('Is a two-page resume too long?\nFor an internship?')
    await user.clear(box)
    await user.type(box, 'Is two pages too long?')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { name: 'Is two pages too long?' })).toBeInTheDocument()
    expect(JSON.parse(String(calls(fetchMock, 'PUT', '/api/community/posts/2')[0][1]?.body))).toEqual({ body: 'Is two pages too long?' })

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('group', { name: 'Delete this topic?' })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No topics here yet. Start one with New topic.')).toBeInTheDocument() // it was the only one
    expect(calls(fetchMock, 'DELETE', '/api/community/posts/2')).toHaveLength(1)
  })

  it('shows a pinned topic with its excerpt', async () => {
    mockApi({ pinned: true })
    render(<CommunityView />, { wrapper: account() })
    const table = await screen.findByRole('table', { name: 'Topics' })
    const first = within(table).getAllByRole('row')[1]
    expect(within(first).getByLabelText('Pinned')).toBeInTheDocument()
    expect(first).toHaveTextContent('Online assessment first, then two rounds.')
  })

  describe('signed out', () => {
    it('reads freely, and asks to sign in to post, mark helpful or reply', async () => {
      const fetchMock = mockApi()
      const requireSignIn = vi.fn(async () => false)
      const user = userEvent.setup()
      render(<CommunityView />, { wrapper: account({ user: null, requireSignIn }) })

      await user.click(await screen.findByRole('button', { name: 'New topic' }))
      expect(requireSignIn).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('form')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))
      await user.click(await screen.findByRole('button', { name: 'Helpful, 4' }))
      expect(requireSignIn).toHaveBeenCalledTimes(2)
      expect(calls(fetchMock, 'POST', '/api/community/posts/1/vote')).toHaveLength(0)

      expect(screen.queryByLabelText('Reply')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Sign in to reply' }))
      expect(requireSignIn).toHaveBeenCalledTimes(3)
    })
  })
})
