import type { InterviewMode, InterviewSummary as InterviewSummaryData } from '../../types'

interface InterviewSummaryProps {
  mode: InterviewMode
  summary: InterviewSummaryData
  onTryOtherMode: () => void
}

export default function InterviewSummary({ mode, summary, onTryOtherMode }: InterviewSummaryProps) {
  const otherModeLabel = mode === 'behavioral' ? 'Technical' : 'Behavioral'

  return (
    <section className="interview-panel interview-summary-panel" aria-label="Interview summary">
      <h2>Interview Summary</h2>
      <p>{summary.overall_evaluation}</p>

      <div className="interview-summary-grid">
        <section className="interview-summary-section full">
          <h3>Scores</h3>
          <p><strong>{summary.total_score}/50</strong> Total Score</p>
          <p><strong>{summary.average_score}/10</strong> Average Score</p>
        </section>
        <section className="interview-summary-section">
          <h3>Strong Areas</h3>
          <ul>{summary.strong_areas.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
        <section className="interview-summary-section">
          <h3>Areas to Improve</h3>
          <ul>{summary.areas_to_improve.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
        <section className="interview-summary-section full">
          <h3>Question-by-Question Results</h3>
          <ul className="interview-result-list">
            {summary.question_results.map((item) => (
              <li key={item.question}>
                <strong>{item.question}</strong>
                <span>Your Answer</span>
                <span>{item.answer}</span>
                <span>Score: {item.score}/10</span>
                <span>Feedback</span>
                <span>{item.feedback}</span>
              </li>
            ))}
          </ul>
        </section>
        {summary.resume_based_feedback && (
          <section className="interview-summary-section full">
            <h3>Resume-Based Feedback</h3>
            <ul>{summary.resume_based_feedback.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        )}
        <section className="interview-summary-section full">
          <h3>Suggested Next Steps</h3>
          <ul>{summary.suggested_next_steps.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      </div>

      <div className="interview-actions interview-summary-actions">
        <button type="button" className="interview-primary-button" onClick={onTryOtherMode}>
          Try {otherModeLabel} Interview
        </button>
        {/* opens the browser print window, which has a Save as PDF option */}
        <button type="button" className="interview-secondary-button" onClick={() => window.print()}>
          Save as PDF
        </button>
      </div>
    </section>
  )
}
