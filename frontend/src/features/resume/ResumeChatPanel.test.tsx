import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResumeChat, ResumeChatMessage } from '../../types'
import ResumeChatPanel from './ResumeChatPanel'

afterEach(() => vi.unstubAllGlobals())

const msg = (role: 'user' | 'assistant', content: string): ResumeChatMessage => ({ role, content, created_at: '2026-12-09T15:00:00Z' })

/** A fake /api/resume/chat. `reply` answers each message (or an error status and detail). */
function mockChat(start: ResumeChat, reply: ((content: string) => string) | { status: number; detail: object } = (c) => `Re: ${c}`) {
  let chat = start
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== '/api/resume/chat') throw new Error(`unmocked route: ${url}`)
    const method = init?.method ?? 'GET'
    if (method === 'DELETE') chat = { ...chat, messages: [] }
    if (method === 'POST') {
      if (typeof reply !== 'function') return new Response(JSON.stringify({ detail: reply.detail }), { status: reply.status })
      const { content } = JSON.parse(String(init?.body))
      chat = { ...chat, messages: [...chat.messages, msg('user', content), msg('assistant', reply(content))], left_today: chat.left_today - 1 }
    }
    return new Response(JSON.stringify(chat), { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const empty: ResumeChat = { messages: [], left_today: 20, daily_limit: 20 }
const box = () => screen.getByRole('textbox', { name: 'Message to Aivana' })

describe('ResumeChatPanel', () => {
  it('sends a message and shows the reply, counting down the day', async () => {
    const fetchMock = mockChat(empty, () => '**Lead with impact.** Before: Wrote tests After: Wrote tests that cut bugs by [number]%')
    render(<ResumeChatPanel hasResume />)
    expect(await screen.findByText('20 of 20 left today')).toBeInTheDocument()

    await userEvent.type(box(), 'How is my resume?{Enter}')
    expect(await screen.findByText('Lead with impact.')).toBeInTheDocument()
    expect(screen.getByText('How is my resume?')).toBeInTheDocument()
    expect(screen.getByText('19 of 20 left today')).toBeInTheDocument()
    expect(box()).toHaveValue('')
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ content: 'How is my resume?' })
  })

  it('asks a quick question in one tap, or fills the box for a role', async () => {
    mockChat(empty)
    render(<ResumeChatPanel hasResume />)
    const quick = await screen.findByRole('group', { name: 'Quick questions' })

    await userEvent.click(within(quick).getByRole('button', { name: 'Tailor it for a role…' }))
    expect(box()).toHaveValue('Help me tailor my resume for this role: ')
    expect(box()).toHaveFocus()

    await userEvent.click(within(quick).getByRole('button', { name: 'Review my resume' }))
    expect(await screen.findByText(/Re: Review my resume/)).toBeInTheDocument()
  })

  it('copies a reply', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    mockChat({ ...empty, messages: [msg('user', 'Hi'), msg('assistant', 'Use stronger verbs.')] })
    render(<ResumeChatPanel hasResume />)
    await userEvent.click(await screen.findByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('Use stronger verbs.')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })

  it('puts the message back when Aivana is busy, so it can be resent', async () => {
    mockChat(empty, { status: 409, detail: { message: 'busy', code: 'busy' } })
    render(<ResumeChatPanel hasResume />)
    await userEvent.type(await screen.findByRole('textbox', { name: 'Message to Aivana' }), 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Aivana is still answering your last message.')
    expect(box()).toHaveValue('Hello')
    expect(screen.queryByText('Hello', { selector: 'p' })).not.toBeInTheDocument()
  })

  it('stops at the daily limit', async () => {
    mockChat({ ...empty, left_today: 0 })
    render(<ResumeChatPanel hasResume />)
    expect(await screen.findByText('0 of 20 left today')).toBeInTheDocument()
    expect(box()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeDisabled()
  })

  it('starts over', async () => {
    mockChat({ ...empty, messages: [msg('user', 'Old question'), msg('assistant', 'Old answer')] })
    render(<ResumeChatPanel hasResume />)
    await userEvent.click(await screen.findByRole('button', { name: 'Start over' }))
    await waitFor(() => expect(screen.queryByText('Old answer')).not.toBeInTheDocument())
  })

  it('waits for a resume', async () => {
    mockChat(empty)
    render(<ResumeChatPanel hasResume={false} />)
    expect(await screen.findByText('Upload your resume first.')).toBeInTheDocument()
    expect(box()).toBeDisabled()
  })
})
