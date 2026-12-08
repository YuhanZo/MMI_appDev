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
const REPORTED = [
  {
    kind: 'post', id: 1, post_id: 1, title: REPORT.title, text: 'Online assessment first...', author: REPORT.author,
    hidden: false, reporters: 2, reasons: { confidential: 1, spam: 1 }, notes: ['Lists the OA problems.'],
    last_reported_at: '2026-12-06T09:00:00Z',
  },
  {
    kind: 'reply', id: 7, post_id: 1, title: REPORT.title, text: 'Buy my course!', author: 'Anonymous',
    hidden: true, reporters: 3, reasons: { spam: 3 }, notes: [], last_reported_at: '2026-12-06T08:00:00Z',
  },
]

function summary(post: Post): PostSummary {
  const { body: _body, mine: _mine, updated_at: _updated, ...rest } = post
  return rest
}

const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status })

/** A small fake of the community API, keeping posts and replies as the server would. */
function mockApi({
  pinned = false,
  reportHides = false,
  moderator = false,
  limited = false,
  marks = {} as Record<number, Pick<Post, 'new' | 'unread' | 'read' | 'hot' | 'featured'>>,
  nothingHot = false,
  quoteRemoved = false, // the first reply answers one that was since removed
} = {}) {
  const posts = new Map<number, Post>([{ ...REPORT, pinned }, QUESTION].map((p) => [p.id, { ...p, ...marks[p.id] }]))
  const first = quoteRemoved ? { ...COMMENT, reply_to: { id: 3, author: null, excerpt: null, removed: true } } : COMMENT
  const comments = new Map<number, Comment[]>([[1, [first]], [2, []]])
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const path = url.split('?')[0]
    if (path === '/api/community/me') return json({ label: ME, moderator })
    if (path === '/api/community/stats') return json({ topics: posts.size, members: 1, this_week: 1 })
    if (path === '/api/community/reports' && method === 'GET') return json(REPORTED)
    if (path === '/api/community/moderate') return json(null, 204)
    if (path === '/api/community/posts' && method === 'GET') {
      const params = new URLSearchParams(url.split('?')[1])
      const view = params.get('view')
      if (nothingHot && params.get('sort') === 'hot') return json({ items: [], total: 0 })
      const shown = [...posts.values()].filter((p) =>
        (view === 'unread' ? !!p.unread : view === 'mine' ? p.mine : view === 'featured' ? !!p.featured : true) &&
        (!params.get('section') || p.section === params.get('section')),
      )
      const items = shown.map(summary)
      return json({ items, total: items.length })
    }
    if (path === '/api/community/posts' && method === 'POST' && limited) {
      return json({ detail: { message: 'You can post 10 topics a day. Try again tomorrow.', code: 'daily_limit' } }, 429)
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
        const quoted = body.reply_to ? comments.get(id)!.find((c) => c.id === body.reply_to) : undefined
        const reply_to = quoted ? { id: quoted.id, author: quoted.author, excerpt: quoted.body, removed: false } : null
        const added = { id: 70, author: ME, body: body.body, mine: true, created_at: '2026-12-06T10:00:00Z', reply_to }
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
    if (path === '/api/community/reports' && method === 'POST') return json({ hidden: reportHides }, 201)
    throw new Error(`unmocked route: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Picks a category from the category menu left of the tabs. */
async function pickCategory(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('button', { name: /^Category:/ }))
  await user.click(screen.getByRole('menuitemradio', { name }))
}

const calls = (fetchMock: ReturnType<typeof mockApi>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === method && String(url).startsWith(path))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('CommunityView', () => {
  it('opens on Latest with every category together, each row naming its category', async () => {
    const fetchMock = mockApi()
    render(<CommunityView />, { wrapper: account() })

    expect(screen.getByRole('button', { name: 'Latest' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Category: All categories' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Topics' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Topic', 'Participants', 'Replies', 'Views', 'Activity'])
    const row = within(table).getByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }).closest('tr')!
    expect(row).toHaveTextContent('Software Engineer Intern · The Ohio State University') // the Profile, not a username
    expect(row).toHaveTextContent('1.2k')
    expect(within(row).getByRole('button', { name: 'Show only Interview Experiences' })).toBeInTheDocument()
    const question = within(table).getByRole('button', { name: 'Is a two-page resume too long?' }).closest('tr')!
    expect(within(question).getByRole('button', { name: 'Show only Questions' })).toBeInTheDocument()
    expect(String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])).not.toContain('section=')
  })

  it("narrows the list to a topic's category from its label", async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    const question = (await screen.findByRole('button', { name: 'Is a two-page resume too long?' })).closest('tr')!
    await user.click(within(question).getByRole('button', { name: 'Show only Questions' }))

    expect(screen.getByRole('button', { name: 'Category: Questions' })).toBeInTheDocument()
    await waitFor(() => expect(String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])).toContain('section=question'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })).not.toBeInTheDocument())
  })

  it('switches categories, Latest and Hot, and searches', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await screen.findByRole('table', { name: 'Topics' })
    const lastList = () => String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])

    await pickCategory(user, 'Questions')
    expect(await screen.findByRole('button', { name: 'Is a two-page resume too long?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Category: Questions' })).toHaveAttribute('aria-expanded', 'false') // closed again

    await user.click(screen.getByRole('button', { name: 'Hot' }))
    expect(screen.getByRole('button', { name: 'Hot' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument() // search is an icon until opened
    await user.click(screen.getByRole('button', { name: 'Search topics' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search topics' }), 'resume{Enter}')
    await waitFor(() => {
      expect(lastList()).toContain('section=question')
      expect(lastList()).toContain('sort=hot')
      expect(lastList()).toContain('q=resume')
    })

    // Escape closes the search and shows the list without it again.
    await user.type(screen.getByRole('searchbox', { name: 'Search topics' }), '{Escape}')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    await waitFor(() => expect(lastList()).not.toContain('q='))
  })

  it('lists featured topics for anyone, each marked', async () => {
    const fetchMock = mockApi({ marks: { 2: { featured: true } } })
    const requireSignIn = vi.fn(async () => false)
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account({ user: null, requireSignIn }) })

    const marked = (await screen.findByRole('button', { name: 'Is a two-page resume too long?' })).closest('tr')!
    expect(within(marked).getByText('★ Featured')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Featured' }))
    expect(screen.getByRole('button', { name: 'Featured' })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })).not.toBeInTheDocument())
    expect(String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0])).toContain('view=featured')
    expect(requireSignIn).not.toHaveBeenCalled() // open to everyone
  })

  it('shows how big the community is under the title', async () => {
    mockApi()
    render(<CommunityView />, { wrapper: account() })
    expect(await screen.findByText('2 topics · 1 member · 1 new this week')).toBeInTheDocument()
  })

  it('marks the hottest topics with a flame', async () => {
    mockApi({ marks: { 1: { hot: true } } })
    render(<CommunityView />, { wrapper: account() })
    const hot = (await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })).closest('tr')!
    expect(within(hot).getByRole('img', { name: 'Hot topic' })).toBeInTheDocument()
    const other = screen.getByRole('button', { name: 'Is a two-page resume too long?' }).closest('tr')!
    expect(within(other).queryByRole('img', { name: 'Hot topic' })).not.toBeInTheDocument()
  })

  it('offers six categories, the old Experience gone', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Category: All categories' }))
    expect(screen.getAllByRole('menuitemradio').map((b) => b.textContent)).toEqual([
      'All categories', 'Interview Experiences', 'Questions', 'Offers', 'Resumes', 'Visa', 'Life',
    ])
  })

  it('closes the category menu on Escape and when clicking elsewhere', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    const button = await screen.findByRole('button', { name: 'Category: All categories' })

    await user.click(button)
    expect(screen.getByRole('menu', { name: 'Categories' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'All categories' })).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(button)
    await user.click(screen.getByRole('heading', { name: 'Community' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('colors busier topics: replies and views warm up in steps', async () => {
    mockApi()
    render(<CommunityView />, { wrapper: account() })
    const row = (await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })).closest('tr')!
    const cells = within(row).getAllByRole('cell')
    expect(cells[3]).toHaveClass('heat-3') // 1,234 views
    expect(cells[2]).not.toHaveClass('heat-1') // 1 reply
    expect(row).toHaveTextContent('Started by Software Engineer Intern · The Ohio State University') // for screen readers
  })

  it('asks for the role, not the company, in an interview experience', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'New topic' }))
    await user.click(screen.getByRole('radio', { name: 'Interview Experiences' }))

    const placeholder = screen.getByLabelText('Your post').getAttribute('placeholder') ?? ''
    expect(placeholder).toMatch(/^The role in the first line/)
    expect(placeholder).not.toMatch(/company/i)
  })

  it("marks topics never opened, unread replies, and ones you've read", async () => {
    mockApi({ marks: { 1: { unread: 2, read: true }, 2: { new: true } } })
    render(<CommunityView />, { wrapper: account() })

    const report = await screen.findByRole('row', { name: /Example Corp SWE intern/ })
    expect(within(report).getByTitle('2 new replies')).toHaveTextContent('2 new replies')
    expect(within(report).getByRole('button', { name: /Example Corp SWE intern/ })).not.toHaveClass('read') // has unread

    const user = userEvent.setup()
    await pickCategory(user, 'Questions')
    const question = await screen.findByRole('row', { name: /two-page resume/ })
    expect(within(question).getByLabelText('New')).toBeInTheDocument()
  })

  it('greys topics you have read with nothing new', async () => {
    mockApi({ marks: { 1: { read: true, unread: 0 } } })
    render(<CommunityView />, { wrapper: account() })
    const title = await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })
    expect(title).toHaveClass('read')
    expect(screen.queryByLabelText('New')).not.toBeInTheDocument()
  })

  it('lists your unread topics and your topics across sections, with the unread count', async () => {
    const fetchMock = mockApi({ marks: { 1: { unread: 2, read: true } } })
    const user = userEvent.setup()
    render(<CommunityView unread={1} />, { wrapper: account() })
    const lastList = () => new URL(String(calls(fetchMock, 'GET', '/api/community/posts?').at(-1)?.[0]), 'http://x')

    const unreadTab = await screen.findByRole('button', { name: /^Unread/ })
    expect(unreadTab).toHaveTextContent('Unread1')
    await user.click(unreadTab)
    expect(unreadTab).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Latest' })).not.toHaveAttribute('aria-current')
    await waitFor(() => expect(lastList().searchParams.get('view')).toBe('unread'))
    expect(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'My topics' }))
    await waitFor(() => expect(lastList().searchParams.get('view')).toBe('mine'))
    expect(await screen.findByRole('button', { name: 'Is a two-page resume too long?' })).toBeInTheDocument() // yours, in Questions

    await user.click(screen.getByRole('button', { name: 'Latest' }))
    await waitFor(() => expect(lastList().searchParams.has('view')).toBe(false))
  })

  it('says so when nothing is hot', async () => {
    mockApi({ nothingHot: true })
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await screen.findByRole('table', { name: 'Topics' })
    await user.click(screen.getByRole('button', { name: 'Hot' }))
    expect(await screen.findByText('Nothing hot in the last two weeks.')).toBeInTheDocument()
  })

  it('makes you pick a category for a new topic written from All', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'New topic' }))

    const form = screen.getByRole('form', { name: 'New topic' })
    expect(form).toHaveTextContent('Pick a category to post in')
    await user.type(within(form).getByLabelText('Your post'), 'Offer deadline question{Enter}Two weeks to decide?')
    await user.click(within(form).getByRole('button', { name: 'Post' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('Pick a category first.')
    expect(calls(fetchMock, 'POST', '/api/community/posts')).toHaveLength(0)

    await user.click(within(form).getByRole('radio', { name: 'Questions' }))
    expect(form).toHaveTextContent('Posting in Questions')
    await user.click(within(form).getByRole('button', { name: 'Post' }))
    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/community/posts')).toHaveLength(1))
    expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/posts')[0][1]?.body))).toMatchObject({ section: 'question' })
  })

  it('says so when nothing is unread', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: /^Unread/ }))
    expect(await screen.findByText(/^No unread replies/)).toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in for Unread and My topics', async () => {
    const fetchMock = mockApi()
    const requireSignIn = vi.fn(async () => false)
    const user = userEvent.setup()
    render(<CommunityView unread={5} />, { wrapper: account({ user: null, requireSignIn }) })

    const unreadTab = await screen.findByRole('button', { name: 'Unread' }) // no count signed out
    await user.click(unreadTab)
    await user.click(screen.getByRole('button', { name: 'My topics' }))
    expect(requireSignIn).toHaveBeenCalledTimes(2)
    expect(calls(fetchMock, 'GET', '/api/community/posts?').every(([url]) => !String(url).includes('view='))).toBe(true)
  })

  it('tells the app when a topic was opened and left, so the unread count can change', async () => {
    mockApi({ marks: { 1: { unread: 2, read: true } } })
    const onActivity = vi.fn()
    const user = userEvent.setup()
    render(<CommunityView onActivity={onActivity} />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))
    await user.click(await screen.findByRole('button', { name: 'Back to topics' }))
    expect(onActivity).toHaveBeenCalled()
  })

  it('answers one reply, quoting it, and goes to the quoted reply', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    const first = await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
    await user.click(within(first).getByRole('button', { name: 'Reply to Anonymous' }))
    expect(screen.getByText(/^Replying to/)).toHaveTextContent('Replying to Anonymous')
    expect(screen.getByLabelText('Reply')).toHaveFocus()

    await user.type(screen.getByLabelText('Reply'), 'Glad it helped!')
    await user.click(screen.getByRole('button', { name: 'Reply' }))
    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/community/posts/1/comments')).toHaveLength(1))
    expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/posts/1/comments')[0][1]?.body))).toEqual({
      body: 'Glad it helped!',
      reply_to: COMMENT.id,
    })
    expect(screen.queryByText(/^Replying to/)).not.toBeInTheDocument()

    const answer = await screen.findByRole('article', { name: /^Reply 2 by/ })
    const quote = within(answer).getByRole('button', { name: /Anonymous: “Thanks, this helps!”/ })
    await user.click(quote)
    expect(first).toHaveClass('highlighted')
  })

  it('replies anonymously when asked to', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    await user.type(await screen.findByLabelText('Reply'), 'Same thing happened to me.')
    await user.click(screen.getByRole('checkbox', { name: 'Reply anonymously' }))
    await user.click(screen.getByRole('button', { name: 'Reply' }))
    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/community/posts/1/comments')).toHaveLength(1))
    expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/posts/1/comments')[0][1]?.body))).toEqual({
      body: 'Same thing happened to me.',
      anonymous: true,
    })
  })

  it('can stop answering a reply, and shows a quote of a removed reply as removed', async () => {
    mockApi({ quoteRemoved: true })
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    const first = await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
    expect(within(first).getByText('↪ In reply to a reply that was removed')).toBeInTheDocument()
    await user.click(within(first).getByRole('button', { name: 'Reply to Anonymous' }))
    await user.click(screen.getByRole('button', { name: "Don't reply to them" }))
    expect(screen.queryByText(/^Replying to/)).not.toBeInTheDocument()
  })

  it('opens a topic from a notification, at the reply it is about', async () => {
    mockApi()
    const onActivity = vi.fn()
    const { rerender } = render(<CommunityView onActivity={onActivity} />, { wrapper: account() })
    await screen.findByRole('table', { name: 'Topics' })
    rerender(<CommunityView onActivity={onActivity} openRequest={{ nonce: 1, postId: 1, commentId: COMMENT.id }} />)

    expect(await screen.findByRole('heading', { name: 'Example Corp SWE intern: OA and two rounds' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('article', { name: 'Reply 1 by Anonymous' })).toHaveClass('highlighted'))
    expect(onActivity).toHaveBeenCalled() // opened: the bell and the unread counts may change
  })

  it('posts in the section that is open, with just a text box', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await pickCategory(user, 'Questions')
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

  it("says so when today's limit is reached, keeping what was written", async () => {
    mockApi({ limited: true })
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'New topic' }))

    const form = screen.getByRole('form', { name: 'New topic' })
    await user.click(within(form).getByRole('radio', { name: 'Interview Experiences' }))
    await user.type(within(form).getByLabelText('Your post'), 'One more report{Enter}Details.')
    await user.click(within(form).getByRole('button', { name: 'Post' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('You can post 10 topics a day. Try again tomorrow.')
    expect(within(form).getByLabelText('Your post')).toHaveValue('One more report\nDetails.')
  })

  it('posts anonymously when asked to, even with a Profile', async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'New topic' }))

    const form = screen.getByRole('form', { name: 'New topic' })
    await user.click(within(form).getByRole('radio', { name: 'Interview Experiences' }))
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
    await pickCategory(user, 'Questions')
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

  it("reports someone else's post with a reason", async () => {
    const fetchMock = mockApi()
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    const post = await screen.findByRole('article', { name: 'Example Corp SWE intern: OA and two rounds' })
    await user.click(within(post).getByRole('button', { name: 'Report' }))
    const dialog = screen.getByRole('dialog', { name: 'Report this post' })
    expect(within(dialog).getByRole('button', { name: 'Report' })).toBeDisabled() // a reason first
    await user.click(within(dialog).getByRole('radio', { name: 'Shares exact interview questions or confidential info' }))
    await user.type(within(dialog).getByLabelText(/Anything the moderators should know/), 'Lists the exact OA problems.')
    await user.click(within(dialog).getByRole('button', { name: 'Report' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Thanks for reporting it.')
    expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/reports')[0][1]?.body))).toEqual({
      post_id: 1,
      reason: 'confidential',
      note: 'Lists the exact OA problems.',
    })
  })

  it('takes a reply away once reports hide it, and offers no Report on your own post', async () => {
    mockApi({ reportHides: true })
    const user = userEvent.setup()
    render(<CommunityView />, { wrapper: account() })
    await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

    const reply = await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
    await user.click(within(reply).getByRole('button', { name: 'Report' }))
    const dialog = screen.getByRole('dialog', { name: 'Report this reply' })
    await user.click(within(dialog).getByRole('radio', { name: 'Spam or advertising' }))
    await user.click(within(dialog).getByRole('button', { name: 'Report' }))
    await waitFor(() => expect(screen.queryByText('Thanks, this helps!')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Topic summary')).toHaveTextContent('0 replies')

    await user.click(screen.getByRole('button', { name: 'Back to topics' }))
    await pickCategory(user, 'Questions')
    await user.click(await screen.findByRole('button', { name: 'Is a two-page resume too long?' }))
    const mine = await screen.findByRole('article', { name: 'Is a two-page resume too long?' })
    expect(within(mine).queryByRole('button', { name: 'Report' })).not.toBeInTheDocument()
  })

  describe('moderators', () => {
    it('review the reports and hide or restore', async () => {
      const fetchMock = mockApi({ moderator: true })
      const user = userEvent.setup()
      render(<CommunityView />, { wrapper: account() })

      await user.click(await screen.findByRole('button', { name: 'Reports' }))
      const queue = await screen.findByRole('list', { name: 'Reported posts and replies' })
      const post = within(queue).getByRole('listitem', { name: `Post: ${REPORT.title}` })
      expect(post).toHaveTextContent('2 reports')
      expect(post).toHaveTextContent('Exact questions or confidential info · Spam')
      expect(post).toHaveTextContent('Lists the OA problems.')
      const reply = within(queue).getByRole('listitem', { name: `Reply: ${REPORT.title}` })
      expect(reply).toHaveTextContent('Hidden until you decide')

      await user.click(within(post).getByRole('button', { name: 'Hide' }))
      await user.click(within(reply).getByRole('button', { name: 'Restore' }))
      expect(await screen.findByText('Nothing to review.')).toBeInTheDocument()
      expect(calls(fetchMock, 'POST', '/api/community/moderate').map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
        { kind: 'post', id: 1, action: 'hide' },
        { kind: 'reply', id: 7, action: 'dismiss' },
      ])
    })

    it('pin a topic and hide a reply from the topic page', async () => {
      const fetchMock = mockApi({ moderator: true })
      const user = userEvent.setup()
      render(<CommunityView />, { wrapper: account() })
      await screen.findByRole('button', { name: 'Reports' })
      await user.click(screen.getByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

      await user.click(await screen.findByRole('button', { name: 'Pin' }))
      expect(await screen.findByRole('button', { name: 'Unpin' })).toBeInTheDocument()
      const reply = await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
      await user.click(within(reply).getByRole('button', { name: 'Hide reply' }))
      await waitFor(() => expect(screen.queryByText('Thanks, this helps!')).not.toBeInTheDocument())
      expect(calls(fetchMock, 'POST', '/api/community/moderate')).toHaveLength(2)
    })

    it('feature a topic from the topic page', async () => {
      const fetchMock = mockApi({ moderator: true })
      const user = userEvent.setup()
      render(<CommunityView />, { wrapper: account() })
      await screen.findByRole('button', { name: 'Reports' })
      await user.click(screen.getByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))

      await user.click(await screen.findByRole('button', { name: 'Feature' }))
      expect(await screen.findByRole('button', { name: 'Unfeature' })).toBeInTheDocument()
      expect(screen.getByText('★ Featured')).toBeInTheDocument()
      expect(JSON.parse(String(calls(fetchMock, 'POST', '/api/community/moderate')[0][1]?.body))).toEqual({
        kind: 'post',
        id: 1,
        action: 'feature',
      })
    })

    it('are the only ones who see these controls', async () => {
      mockApi()
      const user = userEvent.setup()
      render(<CommunityView />, { wrapper: account() })
      await user.click(await screen.findByRole('button', { name: 'Example Corp SWE intern: OA and two rounds' }))
      await screen.findByRole('article', { name: 'Reply 1 by Anonymous' })
      for (const name of ['Pin', 'Feature', 'Hide', 'Hide reply']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back to topics' }))
      await screen.findByRole('table', { name: 'Topics' })
      expect(screen.queryByRole('button', { name: 'Reports' })).not.toBeInTheDocument()
    })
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

      const post = screen.getByRole('article', { name: 'Example Corp SWE intern: OA and two rounds' })
      await user.click(within(post).getByRole('button', { name: 'Report' }))
      expect(requireSignIn).toHaveBeenCalledTimes(4)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
