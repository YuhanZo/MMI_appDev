import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useElapsed } from '../../coding/useElapsed'

const MAX_INSTRUCTION = 2_000

export type EntryStatus = 'working' | 'proposed' | 'accepted' | 'rejected' | 'failed'

/** One instruction given in this visit, and what came of it. */
export interface EditorEntry {
  instruction: string
  status: EntryStatus
  message?: string // why it failed
  startedAt?: number // while working, for the waiting timer
}

const STATUS_LABEL: Record<Exclude<EntryStatus, 'working' | 'failed'>, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

const EXAMPLES = ['Change my name to …', 'Add a bullet to my internship: …', 'Make my project bullet sound stronger']

/**
 * The editor page's AI editor: the student says what to change and it is done (as a proposal
 * to accept or reject). A separate role from the AI Mentor, which reviews and never changes
 * anything. Instructions aren't kept after leaving the page.
 */
export default function EditorPanel({
  entries,
  leftToday,
  dailyLimit,
  onSubmit,
}: {
  entries: EditorEntry[]
  leftToday: number | null
  dailyLimit: number
  onSubmit: (instruction: string) => void
}) {
  const [text, setText] = useState('')
  const last = entries.at(-1)
  const working = last?.status === 'working'
  const waited = useElapsed(working ? (last?.startedAt ?? null) : null)
  const end = useRef<HTMLDivElement>(null)
  const out = leftToday === 0

  // Braces: newer browsers return a Promise from scrollIntoView, which an effect mustn't return.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [entries])

  function submit(e?: FormEvent) {
    e?.preventDefault()
    const instruction = text.trim()
    if (!instruction || working || out) return
    onSubmit(instruction)
    setText('')
  }

  return (
    <div className="editor-panel">
      <h2 className="editor-panel-title">AI editor</h2>
      <ol className="editor-log" aria-label="Your changes">
        {entries.length === 0 && (
          <li className="editor-empty">
            Tell the editor what to change. For example:
            <ul>
              {EXAMPLES.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </li>
        )}
        {entries.map((entry, i) => (
          <li key={i} className={`editor-entry ${entry.status}`}>
            <p className="editor-instruction">{entry.instruction}</p>
            <p className="editor-outcome" role={entry.status === 'failed' ? 'alert' : undefined}>
              {entry.status === 'working'
                ? `Editing… ${waited > 0 ? `${waited} s` : ''}`
                : entry.status === 'failed'
                  ? entry.message
                  : STATUS_LABEL[entry.status]}
            </p>
          </li>
        ))}
        <div ref={end} />
      </ol>
      <form className="editor-form" onSubmit={submit}>
        <textarea
          aria-label="Instruction for the editor"
          rows={3}
          value={text}
          maxLength={MAX_INSTRUCTION}
          placeholder={out ? "That's all for today." : 'Tell the editor what to change…'}
          disabled={out}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="editor-form-actions">
          <span className="resume-muted">{leftToday === null ? '' : `${leftToday} of ${dailyLimit} left today`}</span>
          <button type="submit" className="btn-filled" disabled={working || out || text.trim() === ''}>
            Make change
          </button>
        </div>
      </form>
    </div>
  )
}
