import type { CodingFeedback, CodingSession } from '../../types'
import { languageLabel } from './codingLanguages'

const AREAS: { key: keyof Pick<CodingFeedback, 'understanding' | 'approach' | 'correctness' | 'complexity' | 'communication'>; label: string; hint: string }[] = [
  { key: 'understanding', label: 'Understanding', hint: 'Clarified the problem and its edge cases' },
  { key: 'approach', label: 'Approach', hint: 'Chose and explained a sound approach' },
  { key: 'correctness', label: 'Correctness', hint: 'The final code would work' },
  { key: 'complexity', label: 'Complexity', hint: 'Analysed time and space correctly' },
  { key: 'communication', label: 'Communication', hint: 'Thought out loud and used hints' },
]

/** The interviewer's assessment once the interview has ended. */
export default function CodingFeedbackView({
  session,
  feedback,
  onAnother,
}: {
  session: CodingSession
  feedback: CodingFeedback
  onAnother: () => void
}) {
  return (
    <section className="coding-feedback" aria-label="Interview feedback">
      <p className="coding-muted">
        {session.problem.title} · {languageLabel(session.language)}
      </p>
      <div className="coding-feedback-head">
        <div className="coding-overall" aria-label={`Overall score ${feedback.overall} out of 10`}>
          <span className="coding-overall-value">{feedback.overall}</span>
          <span className="coding-overall-of">/10</span>
        </div>
        <div>
          <h1>Interview feedback</h1>
          <p className="coding-feedback-summary">{feedback.summary}</p>
        </div>
      </div>

      <ul className="coding-areas" aria-label="Scores by area">
        {AREAS.map((a) => (
          <li key={a.key}>
            <span className="coding-area-label">
              {a.label}
              <span className="coding-muted">{a.hint}</span>
            </span>
            <span
              className="coding-area-meter"
              role="meter"
              aria-label={a.label}
              aria-valuemin={1}
              aria-valuemax={10}
              aria-valuenow={feedback[a.key]}
            >
              <span style={{ width: `${feedback[a.key] * 10}%` }} />
            </span>
            <span className="coding-area-score">{feedback[a.key]}/10</span>
          </li>
        ))}
      </ul>

      <div className="coding-feedback-lists">
        <div>
          <h2>Strengths</h2>
          <ul>
            {feedback.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2>To improve</h2>
          <ul>
            {feedback.improvements.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>

      <details className="coding-transcript">
        <summary>Conversation and final code</summary>
        <ol className="coding-messages">
          {session.messages.map((m, i) => (
            <li key={i} className={`coding-message ${m.role}`}>
              <span className="coding-message-who">{m.role === 'interviewer' ? 'Interviewer' : 'You'}</span>
              <p>{m.content}</p>
            </li>
          ))}
        </ol>
        <pre className="coding-final-code">{session.code || '(no code)'}</pre>
      </details>

      <button type="button" className="btn-filled" onClick={onAnother}>
        Try another problem
      </button>
    </section>
  )
}
