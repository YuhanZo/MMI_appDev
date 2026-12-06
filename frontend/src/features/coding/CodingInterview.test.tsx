import { render as renderPlain, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CodingSession } from '../../types'
import CodingInterview from './CodingInterview'
import { account, TEST_USER } from '../../test/account'
import { codeKey, MAX_CODE_CHARS, sessionKey } from './codingStorage'

const SESSION_KEY = sessionKey(TEST_USER.id) // where the signed-in account's open interview is kept
const render = (ui: Parameters<typeof renderPlain>[0]) => renderPlain(ui, { wrapper: account() })

// CodeMirror needs a real browser layout; a textarea stands in for it here.
vi.mock('./CodeEditor', () => ({
  default: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
    <textarea aria-label={label} defaultValue={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

const PROBLEMS = [
  { id: 'budget-pair', title: 'Two Items Within Budget', difficulty: 'Easy', topic_id: 'arrays-hashing', topic: 'Arrays & Hashing', statement: 'Find two prices.', best_score: null, solved: false },
  { id: 'fewest-coins', title: 'Fewest Coins for an Amount', difficulty: 'Medium', topic_id: 'dp-1d', topic: '1-D Dynamic Programming', statement: 'Fewest coins.', best_score: null, solved: false },
]

const SESSION: CodingSession = {
  session_id: 's1',
  problem: PROBLEMS[1],
  language: 'java',
  status: 'active',
  code: '',
  messages: [{ role: 'interviewer', content: 'Hi, read the problem first.', created_at: '2026-11-20T15:00:00Z' }],
  feedback: null,
}

const FEEDBACK = {
  understanding: 6,
  approach: 8,
  correctness: 7,
  complexity: 5,
  communication: 9,
  overall: 7,
  summary: 'Good approach; complexity needed prompting.',
  strengths: ['Explained the DP state clearly'],
  improvements: ['State the time complexity unprompted'],
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** Routes the coding API; `reply` answers the next message (a function for errors). */
function mockApi(options: { session?: CodingSession; sessionReply?: () => Response; reply?: () => Response; finish?: () => Response } = {}) {
  const calls: { url: string; body: unknown }[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, body })
    if (url === '/api/coding/problems') return json(PROBLEMS)
    if (url === '/api/coding/sessions') return json(SESSION, 201)
    if (url === '/api/coding/sessions/s1') return options.sessionReply ? options.sessionReply() : json(options.session ?? SESSION)
    if (url === '/api/coding/sessions/s1/messages') {
      return options.reply ? options.reply() : json({ role: 'interviewer', content: 'What is the brute force?', created_at: '2026-11-20T15:01:00Z' })
    }
    if (url === '/api/coding/sessions/s1/finish') return options.finish ? options.finish() : json(FEEDBACK)
    throw new Error(`unmocked route: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function startInterview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^1-D Dynamic Programming,/ }))
  await user.click(screen.getByRole('radio', { name: /Fewest Coins for an Amount/ }))
  await user.click(screen.getByRole('button', { name: 'Start interview' }))
  await screen.findByRole('heading', { name: 'Fewest Coins for an Amount' })
}

describe('CodingInterview', () => {
  it('asks to sign in before starting, and starts nothing if that is dismissed', async () => {
    const calls = mockApi()
    const requireSignIn = vi.fn(async () => false)
    const user = userEvent.setup()
    renderPlain(<CodingInterview />, { wrapper: account({ user: null, requireSignIn }) })

    await user.click(await screen.findByRole('button', { name: /^1-D Dynamic Programming,/ }))
    await user.click(screen.getByRole('radio', { name: /Fewest Coins for an Amount/ }))
    await user.click(screen.getByRole('button', { name: 'Start interview' }))

    expect(requireSignIn).toHaveBeenCalled()
    expect(calls.some((c) => c.url === '/api/coding/sessions')).toBe(false)
    expect(Object.keys(localStorage)).toEqual([]) // nothing remembered signed out
  })

  it("does not resume another account's open interview", async () => {
    localStorage.setItem(sessionKey(99), 's1')
    const calls = mockApi()
    render(<CodingInterview />)
    expect(await screen.findByRole('button', { name: /^1-D Dynamic Programming,/ })).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/coding/sessions/s1')).toBe(false)
  })

  it('starts on the chosen problem and language with the interviewer greeting', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)

    await startInterview(user)

    expect(calls.find((c) => c.url === '/api/coding/sessions')?.body).toEqual({ problem_id: 'fewest-coins', language: 'python' })
    expect(screen.getByRole('region', { name: 'Problem' })).toHaveTextContent('Fewest coins.')
    expect(within(screen.getByRole('region', { name: 'Interviewer chat' })).getByText('Hi, read the problem first.')).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_KEY)).toBe('s1')
  })

  it('sends a message with the current code and shows the reply', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.type(screen.getByLabelText('Your code'), 'int best = 0;')
    await user.type(screen.getByLabelText('Message to the interviewer'), 'I would try DP.{Enter}')

    expect(await screen.findByText('What is the brute force?')).toBeInTheDocument()
    expect(screen.getByText('I would try DP.')).toBeInTheDocument()
    expect(calls.find((c) => c.url.endsWith('/messages'))?.body).toEqual({ content: 'I would try DP.', code: 'int best = 0;', language: 'java' })
    expect(screen.getByLabelText('Message to the interviewer')).toHaveValue('')
    expect(localStorage.getItem(codeKey('s1'))).toBe('int best = 0;')
  })

  it('shows the interviewer typing while the reply is on its way', async () => {
    let answer: (r: Response) => void = () => {}
    mockApi({ reply: () => new Promise<Response>((resolve) => (answer = resolve)) as unknown as Response })
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.type(screen.getByLabelText('Message to the interviewer'), 'Thinking out loud{Enter}')

    expect(await screen.findByRole('status')).toHaveTextContent('is typing')
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    answer(json({ role: 'interviewer', content: 'Go on.', created_at: '2026-11-20T15:01:00Z' }))
    expect(await screen.findByText('Go on.')).toBeInTheDocument()
    expect(screen.queryByText('is typing', { exact: false })).not.toBeInTheDocument()
  })

  it('keeps the message to resend when the interviewer cannot reply', async () => {
    mockApi({ reply: () => json({ detail: { message: 'Too many requests', code: 'rate_limit_exceeded', retry_after_s: 7.2 } }, 429) })
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.type(screen.getByLabelText('Message to the interviewer'), 'My idea{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 8 s')
    expect(screen.getByLabelText('Message to the interviewer')).toHaveValue('My idea')
    expect(screen.queryByText('My idea', { selector: 'p' })).not.toBeInTheDocument()
  })

  it('says so when the previous message is still being answered', async () => {
    mockApi({ reply: () => json({ detail: { message: 'busy', code: 'busy' } }, 409) })
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.type(screen.getByLabelText('Message to the interviewer'), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('still answering your last message')
  })

  it('resumes the open interview and its unsent code after a reload', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    localStorage.setItem(codeKey('s1'), 'draft code')
    mockApi({ session: { ...SESSION, code: 'sent code' } })
    render(<CodingInterview />)

    expect(await screen.findByRole('heading', { name: 'Fewest Coins for an Amount' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your code')).toHaveValue('draft code')
    expect(screen.getByLabelText('Language')).toHaveValue('java')
  })

  it('starts fresh when the stored interview has ended', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    mockApi({ session: { ...SESSION, status: 'completed' } })
    render(<CodingInterview />)

    expect(await screen.findByRole('button', { name: 'Start interview' })).toBeInTheDocument()
    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull())
  })

  it('starts fresh when the server no longer has the interview', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    mockApi({ sessionReply: () => json({ detail: { message: 'Coding interview not found', code: 'not_found' } }, 404) })
    render(<CodingInterview />)

    expect(await screen.findByRole('button', { name: 'Start interview' })).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('keeps the interview after a temporary failure, and can retry', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    let fail = true
    mockApi({ sessionReply: () => (fail ? json({}, 500) : json(SESSION)) })
    const user = userEvent.setup()
    render(<CodingInterview />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your interview")
    expect(localStorage.getItem(SESSION_KEY)).toBe('s1')
    fail = false
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Fewest Coins for an Amount' })).toBeInTheDocument()
  })

  it('can give up on an interview that will not load', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    mockApi({ sessionReply: () => json({}, 500) })
    const user = userEvent.setup()
    render(<CodingInterview />)

    await user.click(await screen.findByRole('button', { name: 'Start a new interview' }))
    expect(await screen.findByRole('button', { name: 'Start interview' })).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('will not send while the code is over the length limit', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    const editor = screen.getByLabelText('Your code')
    await user.click(editor)
    await user.paste('x'.repeat(MAX_CODE_CHARS + 1))
    await user.type(screen.getByLabelText('Message to the interviewer'), 'Done{Enter}')

    expect(screen.getByRole('alert')).toHaveTextContent('Shorten it to send a message')
    expect(screen.getByText(`${(MAX_CODE_CHARS + 1).toLocaleString()} / ${MAX_CODE_CHARS.toLocaleString()} characters`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    expect(calls.some((c) => c.url.endsWith('/messages'))).toBe(false)
  })

  it('goes back to the problem list', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.click(screen.getByRole('button', { name: 'All problems' }))
    expect(await screen.findByRole('button', { name: 'Start interview' })).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('ends the interview after confirming and shows the score', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)
    await user.type(screen.getByLabelText('Your code'), 'int[[] best;') // [[ types a [

    await user.click(screen.getByRole('button', { name: 'End interview' }))
    await user.click(within(screen.getByRole('group', { name: 'End the interview' })).getByRole('button', { name: 'End and score' }))

    expect(await screen.findByRole('heading', { name: 'Interview feedback' })).toBeInTheDocument()
    expect(calls.find((c) => c.url.endsWith('/finish'))?.body).toEqual({ code: 'int[] best;', language: 'java' })
    expect(screen.getByLabelText('Overall score 7 out of 10')).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Communication' })).toHaveAttribute('aria-valuenow', '9')
    expect(screen.getByText('Good approach; complexity needed prompting.')).toBeInTheDocument()
    expect(screen.getByText('State the time complexity unprompted')).toBeInTheDocument()
    expect(localStorage.getItem(codeKey('s1'))).toBeNull()
  })

  it('can keep going instead of ending', async () => {
    const calls = mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.click(screen.getByRole('button', { name: 'End interview' }))
    await user.click(screen.getByRole('button', { name: 'Keep going' }))
    expect(screen.queryByRole('group', { name: 'End the interview' })).not.toBeInTheDocument()
    expect(calls.some((c) => c.url.endsWith('/finish'))).toBe(false)
  })

  it('stays in the interview when scoring fails', async () => {
    mockApi({ finish: () => json({ detail: { message: 'busy', code: 'busy' } }, 409) })
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.click(screen.getByRole('button', { name: 'End interview' }))
    await user.click(screen.getByRole('button', { name: 'End and score' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('End the interview in a moment')
    expect(screen.getByLabelText('Message to the interviewer')).toBeEnabled()
    expect(screen.getByRole('button', { name: 'End interview' })).toBeEnabled()
  })

  it('shows a finished interview again after a reload, then moves on', async () => {
    localStorage.setItem(SESSION_KEY, 's1')
    mockApi({ session: { ...SESSION, status: 'completed', code: 'final', feedback: FEEDBACK } })
    const user = userEvent.setup()
    render(<CodingInterview />)

    expect(await screen.findByRole('heading', { name: 'Interview feedback' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try another problem' }))
    expect(await screen.findByRole('button', { name: 'Start interview' })).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('will not end while the code is over the length limit', async () => {
    mockApi()
    const user = userEvent.setup()
    render(<CodingInterview />)
    await startInterview(user)

    await user.click(screen.getByLabelText('Your code'))
    await user.paste('x'.repeat(MAX_CODE_CHARS + 1))
    expect(screen.getByRole('button', { name: 'End interview' })).toBeDisabled()
  })
})
