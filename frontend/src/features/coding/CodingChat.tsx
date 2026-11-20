import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../../icons'
import type { CodingMessage } from '../../types'
import { useSpeechToText } from '../interview/useSpeechToText'
import { MAX_MESSAGE_CHARS } from './codingStorage'

/** Seconds since `since`, ticking every second while it is set. */
function useElapsed(since: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (since === null) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000))
}

/**
 * The conversation with the interviewer: messages, a "typing" line while the reply is
 * on its way (Aivana takes a few seconds), and a box to type or speak the next message.
 */
export default function CodingChat({
  messages,
  pending,
  waitingSince,
  error,
  blocked,
  disabled,
  onSend,
}: {
  messages: CodingMessage[]
  pending: string | null // the candidate's message on its way, shown before it's saved
  waitingSince: number | null
  error: string
  blocked: string // why sending isn't possible right now (e.g. the code is too long), or ''
  disabled: boolean
  onSend: (text: string) => Promise<boolean> // false if it failed (the text is kept to resend)
}) {
  const [draft, setDraft] = useState('')
  const speech = useSpeechToText(setDraft)
  const waiting = waitingSince !== null
  const seconds = useElapsed(waitingSince)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [messages.length, pending, waiting])

  async function send() {
    const text = draft.trim()
    if (!text || waiting || disabled || blocked) return
    speech.stop()
    setDraft('')
    if (!(await onSend(text))) setDraft(text)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  return (
    <section className="coding-chat" aria-label="Interviewer chat">
      <ol className="coding-messages" aria-live="polite">
        {messages.map((m, i) => (
          <li key={i} className={`coding-message ${m.role}`}>
            <span className="coding-message-who">{m.role === 'interviewer' ? 'Interviewer' : 'You'}</span>
            <p>{m.content}</p>
          </li>
        ))}
        {pending && (
          <li className="coding-message candidate pending">
            <span className="coding-message-who">You</span>
            <p>{pending}</p>
          </li>
        )}
        {waiting && (
          <li className="coding-message interviewer typing" role="status">
            <span className="coding-message-who">Interviewer</span>
            <p>
              <span className="coding-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              is typing… {seconds > 0 && <span className="coding-muted">{seconds}s</span>}
            </p>
          </li>
        )}
      </ol>
      <div ref={end} />

      {blocked && <p className="coding-error" role="alert">{blocked}</p>}
      {error && <p className="coding-error" role="alert">{error}</p>}
      {speech.error && <p className="coding-error" role="alert">{speech.error}</p>}

      <div className="coding-compose">
        <label className="visually-hidden" htmlFor="coding-draft">
          Message to the interviewer
        </label>
        <textarea
          id="coding-draft"
          value={draft}
          rows={3}
          placeholder="Explain your thinking… (Enter to send, Shift+Enter for a new line)"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={MAX_MESSAGE_CHARS}
          disabled={disabled}
        />
        <div className="coding-compose-actions">
          {speech.listening ? (
            <button type="button" className="interview-mic listening" onClick={speech.stop}>
              <Icon name="stop" size={18} />
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="interview-mic"
              disabled={disabled || !speech.supported}
              title={
                speech.supported
                  ? "Talk instead of typing. Uses your browser's speech recognition (Chrome sends the audio to Google)."
                  : "Voice input isn't supported in this browser. Try Chrome, Edge or Safari."
              }
              onClick={() => speech.start(draft)}
            >
              <Icon name="mic" size={18} />
              Speak
            </button>
          )}
          {speech.listening && (
            <span className="interview-listening" role="status">
              <span aria-hidden="true" /> Listening…
            </span>
          )}
          <button
            type="button"
            className="btn-filled"
            onClick={() => void send()}
            disabled={disabled || waiting || Boolean(blocked) || draft.trim().length === 0}
          >
            Send
          </button>
        </div>
      </div>
    </section>
  )
}
