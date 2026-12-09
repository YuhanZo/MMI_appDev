import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as api from '../../api'
import { Markdown } from '../../markdown'
import type { ResumeChat } from '../../types'
import { useElapsed } from '../coding/useElapsed'

const MAX_MESSAGE = 2_000
/** Shown on hover over the AI Mentor tab, which leaves the panel to the conversation. */
export const MENTOR_HINT =
  "Aivana reads your saved resume text and suggests changes. It won't invent anything, and it never changes your resume: copy what you like."
const now = () => Date.now() // when a message went out, for the waiting timer

/** One tap asks; "Tailor it for a role" fills the box for the role to be added. */
const QUICK: { label: string; ask: string; send: boolean }[] = [
  { label: 'Review my resume', ask: 'Review my resume. What are the three changes that would help most?', send: true },
  { label: 'Tailor it for a role…', ask: 'Help me tailor my resume for this role: ', send: false },
  { label: 'Strengthen my experience bullets', ask: 'Go through my experience bullets one by one and make them stronger.', send: true },
  { label: 'Check wording and consistency', ask: 'Check my wording, tense and formatting for consistency.', send: true },
]

function failure(e: unknown): string {
  if (e instanceof api.ApiError) {
    if (e.code === 'busy') return 'Aivana is still answering your last message. Give it a moment.'
    if (e.code === 'daily_limit' || e.code === 'no_resume') return e.message
    if (e.retryAfterS !== null) return `Aivana is busy right now. Try again in ${Math.ceil(e.retryAfterS)} s.`
  }
  return `Couldn't get an answer: ${e instanceof Error ? e.message : String(e)}`
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="resume-chat-copy"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied(true))
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/**
 * The Resume Studio's AI Mentor tab: talk the resume in use through with Aivana. It never changes
 * the resume; its suggestions are there to copy. A few messages a day.
 */
export default function ResumeChatPanel({ hasResume }: { hasResume: boolean }) {
  const [chat, setChat] = useState<ResumeChat | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [waitingSince, setWaitingSince] = useState<number | null>(null)
  const waited = useElapsed(waitingSince)
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getResumeChat()
      .then((c) => !cancelled && setChat(c))
      .catch(() => !cancelled && setError("Couldn't load the conversation."))
    return () => {
      cancelled = true
    }
  }, [])

  // Braces: newer browsers return a Promise from scrollIntoView, which an effect mustn't return.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [chat, waitingSince])

  async function send(content: string) {
    const text = content.trim()
    if (!text || waitingSince !== null) return
    setError('')
    setWaitingSince(now())
    setChat((c) => c && { ...c, messages: [...c.messages, { role: 'user', content: text, created_at: new Date().toISOString() }] })
    setDraft('')
    try {
      setChat(await api.sendResumeChat(text))
    } catch (e) {
      setError(failure(e))
      setDraft(text) // nothing was saved: put it back to resend
      setChat((c) => c && { ...c, messages: c.messages.slice(0, -1) })
    } finally {
      setWaitingSince(null)
    }
  }

  async function startOver() {
    setError('')
    try {
      setChat(await api.clearResumeChat())
    } catch {
      setError("Couldn't clear the conversation.")
    }
  }

  function quick(q: (typeof QUICK)[number]) {
    if (q.send) void send(q.ask)
    else {
      setDraft(q.ask)
      input.current?.focus()
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(draft)
  }

  const out = chat !== null && chat.left_today === 0
  const blocked = !hasResume || out || waitingSince !== null

  return (
    <div className="resume-chat">
      <div className="resume-chat-log" aria-live="polite">
        {chat?.messages.length === 0 && (
          <p className="resume-muted">{hasResume ? 'Ask anything about your resume, or start with one of these:' : 'Upload your resume first.'}</p>
        )}
        {chat?.messages.map((m, i) => (
          <div key={i} className={`resume-chat-message ${m.role}`}>
            {m.role === 'assistant' ? (
              <>
                <span className="resume-chat-who">Aivana</span>
                <Markdown text={m.content} />
                <CopyButton text={m.content} />
              </>
            ) : (
              <p>{m.content}</p>
            )}
          </div>
        ))}
        {waitingSince !== null && (
          <p className="resume-chat-thinking" role="status">
            Aivana is thinking… {waited > 0 && <span>{waited} s</span>}
          </p>
        )}
        <div ref={end} />
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {chat !== null && (
        <>
          <div className="resume-chat-quick" role="group" aria-label="Quick questions">
            {QUICK.map((q) => (
              <button key={q.label} type="button" onClick={() => quick(q)} disabled={blocked}>
                {q.label}
              </button>
            ))}
          </div>
          <form className="resume-chat-form" onSubmit={submit}>
            <textarea
              ref={input}
              aria-label="Message to Aivana"
              rows={3}
              value={draft}
              maxLength={MAX_MESSAGE}
              placeholder={out ? "That's all for today." : 'Ask about your resume…'}
              disabled={!hasResume || out}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send(draft)
                }
              }}
            />
            <div className="resume-chat-actions">
              <span className="resume-muted">
                {chat.left_today} of {chat.daily_limit} left today
              </span>
              {chat.messages.length > 0 && (
                <button type="button" className="btn-outline" onClick={() => void startOver()} disabled={waitingSince !== null}>
                  Start over
                </button>
              )}
              <button type="submit" className="btn-filled" disabled={blocked || draft.trim() === ''}>
                Send
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
