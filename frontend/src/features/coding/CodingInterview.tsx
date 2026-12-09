import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { CodingLanguage, CodingSession } from '../../types'
import '../interview/interview.css'
import CodeEditor from './CodeEditor'
import CodingChat from './CodingChat'
import CodingFeedbackView from './CodingFeedbackView'
import CodingTree from './CodingTree'
import { LANGUAGES } from './codingLanguages'
import { useAuth } from '../auth/authContext'
import { codeKey, MAX_CODE_CHARS, sessionKey, store, stored } from './codingStorage'
import './coding.css'
import { useElapsed } from './useElapsed'

/** What to tell the user when sending a message failed. */
function sendError(e: unknown): string {
  if (e instanceof api.ApiError) {
    if (e.code === 'busy') return 'The interviewer is still answering your last message. Give it a moment.'
    if (e.retryAfterS !== null) return `Aivana is busy right now. Try again in ${Math.ceil(e.retryAfterS)} s.`
    return `The interviewer couldn't reply: ${e.message}. Your message is still in the box; send it again.`
  }
  return `The interviewer couldn't reply: ${String(e)}. Your message is still in the box; send it again.`
}

/** The coding interview: pick a problem, then the problem and editor beside the chat. */
/**
 * `header` (the page's card) and `tabs` (the Technical Interview's format tabs) are shown
 * on top: the card only while picking a problem; the tabs always, under whatever title is
 * showing.
 */
export default function CodingInterview({ header = null, tabs = null }: { header?: ReactNode; tabs?: ReactNode } = {}) {
  // The open interview is remembered for the signed-in account (none signed out).
  const { user, requireSignIn } = useAuth()
  const userId = user?.id ?? null
  const keyRef = useRef<string | null>(null)
  keyRef.current = userId === null ? null : sessionKey(userId)
  const storedSession = () => (keyRef.current ? stored(keyRef.current) : null)
  const storeSession = (id: string | null) => keyRef.current && store(keyRef.current, id)

  const [session, setSession] = useState<CodingSession | null>(null)
  const [restoring, setRestoring] = useState(() => storedSession() !== null)
  const [restoreError, setRestoreError] = useState('')
  const [starting, setStarting] = useState(false)
  const [setupError, setSetupError] = useState('')
  const [code, setCode] = useState('')
  const [language, setLanguage] = useState<CodingLanguage>('python')
  const [pending, setPending] = useState<string | null>(null)
  const [waitingSince, setWaitingSince] = useState<number | null>(null)
  const [chatError, setChatError] = useState('')
  const [confirmingEnd, setConfirmingEnd] = useState(false)
  const [scoringSince, setScoringSince] = useState<number | null>(null)
  const [endError, setEndError] = useState('')
  const scoringSeconds = useElapsed(scoringSince)
  const codeRef = useRef(code)

  function open(s: CodingSession) {
    const draft = stored(codeKey(s.session_id))
    codeRef.current = draft ?? s.code
    setCode(codeRef.current)
    setLanguage(s.language)
    setSession(s)
    storeSession(s.session_id)
  }

  // Resume the interview that was open before a reload. It is forgotten only when the
  // server says it is gone or over; a network hiccup keeps it, with a way to retry.
  function restore(id: string) {
    api
      .getCodingSession(id)
      .then((s) => {
        if (s.status === 'active' || s.feedback) open(s)
        else storeSession(null)
      })
      .catch((e) => {
        if (e instanceof api.ApiError && e.code === 'not_found') storeSession(null)
        else setRestoreError(`Couldn't load your interview: ${String(e)}`)
      })
      .finally(() => setRestoring(false))
  }

  useEffect(() => {
    const id = storedSession()
    if (id) restore(id)
    // On opening the page, and once signed in if that came later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  function retryRestore() {
    const id = storedSession()
    if (!id) return
    setRestoreError('')
    setRestoring(true)
    restore(id)
  }

  function abandonRestore() {
    storeSession(null)
    setRestoreError('')
  }

  async function start(problemId: string | null, lang: CodingLanguage) {
    // Practice is saved to an account (and the interviewer is an Aivana call).
    if (!(await requireSignIn())) return
    setStarting(true)
    setSetupError('')
    try {
      open(await api.startCodingInterview(problemId, lang))
    } catch (e) {
      setSetupError(`Couldn't start the interview: ${String(e)}`)
    } finally {
      setStarting(false)
    }
  }

  function editCode(next: string) {
    codeRef.current = next
    setCode(next)
    if (session) store(codeKey(session.session_id), next)
  }

  async function send(text: string): Promise<boolean> {
    if (!session) return false
    setPending(text)
    setChatError('')
    setWaitingSince(Date.now())
    try {
      const reply = await api.sendCodingMessage(session.session_id, text, codeRef.current, language)
      const mine = { role: 'candidate' as const, content: text, created_at: new Date().toISOString() }
      setSession((s) => (s ? { ...s, code: codeRef.current, language, messages: [...s.messages, mine, reply] } : s))
      return true
    } catch (e) {
      setChatError(sendError(e))
      return false
    } finally {
      setPending(null)
      setWaitingSince(null)
    }
  }

  async function finish() {
    if (!session) return
    setConfirmingEnd(false)
    setEndError('')
    setScoringSince(Date.now())
    try {
      const feedback = await api.finishCodingInterview(session.session_id, codeRef.current, language)
      setSession((s) => (s ? { ...s, status: 'completed', feedback, code: codeRef.current, language } : s))
      store(codeKey(session.session_id), null)
    } catch (e) {
      if (e instanceof api.ApiError && e.code === 'busy') {
        setEndError('The interviewer is still answering your last message. End the interview in a moment.')
      } else if (e instanceof api.ApiError && e.retryAfterS !== null) {
        setEndError(`Aivana is busy right now. Try again in ${Math.ceil(e.retryAfterS)} s.`)
      } else {
        setEndError(`Couldn't score the interview: ${String(e)}. You can keep going or try ending it again.`)
      }
    } finally {
      setScoringSince(null)
    }
  }

  function leave() {
    if (session) store(codeKey(session.session_id), null)
    storeSession(null)
    setSession(null)
    setChatError('')
    setEndError('')
    setConfirmingEnd(false)
  }

  if (restoring)
    return (
      <>
        {tabs}
        <p className="coding-muted">Loading your interview…</p>
      </>
    )
  if (restoreError) {
    return (
      <>
        {tabs}
        <div className="coding-restore">
          <p className="coding-error" role="alert">{restoreError}</p>
          <button type="button" className="btn-filled" onClick={retryRestore}>
            Retry
          </button>
          <button type="button" className="btn-outline" onClick={abandonRestore}>
            Start a new interview
          </button>
        </div>
      </>
    )
  }
  if (!session) {
    return (
      <CodingTree
        starting={starting}
        error={setupError}
        onStart={start}
        header={
          <>
            {header}
            {tabs}
          </>
        }
      />
    )
  }

  if (session.status === 'completed' && session.feedback) {
    return (
      <>
        {tabs}
        <CodingFeedbackView session={session} feedback={session.feedback} onAnother={leave} />
      </>
    )
  }

  const { problem } = session
  const scoring = scoringSince !== null
  const tooLong = code.length > MAX_CODE_CHARS
  return (
    <div className="coding-workspace">
      <header className="coding-header">
        <button type="button" className="interview-back" onClick={leave}>
          <Icon name="back" size={18} />
          All problems
        </button>
        <h1>{problem.title}</h1>
        <span className={`coding-difficulty ${problem.difficulty.toLowerCase()}`}>{problem.difficulty}</span>
        <span className="coding-muted">{problem.topic}</span>
        <label className="coding-language">
          Language
          <select value={language} onChange={(e) => setLanguage(e.target.value as CodingLanguage)}>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn-outline"
          onClick={() => setConfirmingEnd(true)}
          disabled={scoring || waitingSince !== null || confirmingEnd || tooLong}
        >
          End interview
        </button>
      </header>
      {tabs}

      {confirmingEnd && (
        <div className="coding-confirm" role="group" aria-label="End the interview">
          <span>End the interview and get your score? You won't be able to send more messages.</span>
          <button type="button" className="btn-filled" onClick={() => void finish()}>
            End and score
          </button>
          <button type="button" className="btn-outline" onClick={() => setConfirmingEnd(false)}>
            Keep going
          </button>
        </div>
      )}
      {scoring && (
        <p className="coding-scoring" role="status">
          Scoring your interview… {scoringSeconds > 0 && <span className="coding-muted">{scoringSeconds}s</span>}
          <span className="coding-muted"> (this usually takes about half a minute)</span>
        </p>
      )}
      {endError && <p className="coding-error" role="alert">{endError}</p>}

      <div className="coding-panes">
        <div className="coding-left">
          <section className="coding-problem-statement" aria-label="Problem">
            <pre>{problem.statement}</pre>
          </section>
          <div className="coding-editor-frame">
            <CodeEditor key={session.session_id} value={code} language={language} onChange={editCode} label="Your code" />
          </div>
          <p className={`coding-code-count${tooLong ? ' over' : ''}`} id="coding-code-count">
            {code.length.toLocaleString()} / {MAX_CODE_CHARS.toLocaleString()} characters
          </p>
        </div>
        <CodingChat
          messages={session.messages}
          pending={pending}
          waitingSince={waitingSince}
          error={chatError}
          blocked={tooLong ? `Your code is over ${MAX_CODE_CHARS.toLocaleString()} characters. Shorten it to send a message.` : ''}
          disabled={scoring}
          onSend={send}
        />
      </div>
    </div>
  )
}
