import { useEffect, useRef, useState } from 'react'
import type {
  InterviewAnswerType,
  InterviewFeedbackDetail,
  InterviewMode,
  InterviewQuestion,
} from '../../types'
import { Icon } from '../../icons'
import type { StoredInterviewAnswer } from './sessionState'
import InterviewFeedback from './InterviewFeedback'
import InterviewProgress from './InterviewProgress'
import { useSpeechToText } from './useSpeechToText'
import { useElapsed } from '../coding/useElapsed'

interface InterviewSessionProps {
  mode: InterviewMode
  company: string
  position: string
  questions: InterviewQuestion[]
  questionIndex: number
  answers: Record<string, StoredInterviewAnswer>
  feedback: Record<string, InterviewFeedbackDetail>
  answer: string
  answerType: InterviewAnswerType
  language: string
  error: string
  submitting: boolean
  completed?: boolean
  onAnswerChange: (value: string) => void
  onAnswerTypeChange: (value: InterviewAnswerType) => void
  onLanguageChange: (value: string) => void
  onSubmit: () => void
}

export default function InterviewSession({
  mode,
  company,
  position,
  questions,
  questionIndex,
  answers,
  feedback,
  answer,
  answerType,
  language,
  error,
  submitting,
  completed = false,
  onAnswerChange,
  onAnswerTypeChange,
  onLanguageChange,
  onSubmit,
}: InterviewSessionProps) {
  const question = questions[questionIndex]
  const endRef = useRef<HTMLDivElement>(null)
  const modeLabel = mode === 'behavioral' ? 'Behavioral Interview' : 'Technical Interview'
  const isCode = mode === 'technical' && answerType === 'code'

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [feedback, questionIndex, submitting])

  // Answering by voice: the browser's speech recognition types into the answer.
  const speech = useSpeechToText(onAnswerChange)
  const { stop } = speech
  // A new question or switching to a code answer ends the dictation.
  useEffect(() => stop(), [questionIndex, isCode]) // eslint-disable-line react-hooks/exhaustive-deps

  const trimmed = answer.trim()
  const wordCount = trimmed === '' ? 0 : trimmed.split(/\s+/).length

  function send() {
    stop()
    onSubmit()
  }

  return (
    <section className="interview-session-layout" aria-label="Interview session">
      <div className="interview-panel interview-main-panel interview-chat-panel">
        <div className="interview-context-row">
          <span className="interview-pill">{company} · {position}</span>
          <span className="interview-pill">{modeLabel}</span>
        </div>

        <div className="interview-conversation" aria-label="Interview conversation">
          {questions.slice(0, questionIndex + 1).map((item, index) => {
            const storedAnswer = answers[item.id]
            const storedFeedback = feedback[item.id]
            const showSubmittedAnswer = index < questionIndex || Boolean(storedFeedback) || (index === questionIndex && submitting)
            return (
              <div className="interview-turn" key={item.id}>
                <article className="interview-message interview-message-ai">
                  <strong>Question {index + 1}</strong>
                  <p>{item.question}</p>
                </article>
                {showSubmittedAnswer && storedAnswer && (
                  <article className="interview-message interview-message-user">
                    <strong>Your Answer</strong>
                    {storedAnswer.answerType === 'code' ? <pre>{storedAnswer.value}</pre> : <p>{storedAnswer.value}</p>}
                  </article>
                )}
                {storedFeedback && (
                  <article className="interview-message interview-message-ai interview-feedback-message">
                    <InterviewFeedback feedback={storedFeedback} />
                  </article>
                )}
              </div>
            )
          })}
          {submitting && <p className="interview-muted" role="status">Aivana is evaluating your answer...</p>}
          <div ref={endRef} />
        </div>

        {!completed && mode === 'technical' && (
          <div className="interview-answer-controls">
            <span className="interview-control-label">Answer Type</span>
            <div className="interview-answer-type-group" role="group" aria-label="Answer type">
              <button
                type="button"
                className={`interview-answer-type-button${answerType === 'text' ? ' active' : ''}`}
                aria-pressed={answerType === 'text'}
                disabled={submitting}
                onClick={() => onAnswerTypeChange('text')}
              >
                {answerType === 'text' && <Icon name="check" size={18} />}
                Text / Explanation
              </button>
              <button
                type="button"
                className={`interview-answer-type-button${answerType === 'code' ? ' active' : ''}`}
                aria-pressed={answerType === 'code'}
                disabled={submitting}
                onClick={() => onAnswerTypeChange('code')}
              >
                {answerType === 'code' && <Icon name="check" size={18} />}
                Code
              </button>
            </div>
          </div>
        )}

        {!completed && isCode && (
          <div className="interview-technical-toolbar">
            <p className="interview-assessment-note">AI Assessment Only — Code has not been executed against real test cases.</p>
            <div className="interview-field">
              <label htmlFor={`${question.id}-language`}>Programming Language</label>
              <select
                id={`${question.id}-language`}
                value={language}
                disabled={submitting}
                onChange={(event) => onLanguageChange(event.target.value)}
              >
                <option>Python</option>
                <option>Java</option>
                <option>C++</option>
                <option>JavaScript</option>
              </select>
            </div>
          </div>
        )}

        {!completed && (
          <>
            <div className="interview-field interview-answer-field interview-chat-composer">
              <label htmlFor={`${question.id}-answer`}>{isCode ? 'Code Answer' : 'Your Answer'}</label>
              <textarea
                id={`${question.id}-answer`}
                className={isCode ? 'interview-code-editor' : undefined}
                value={answer}
                disabled={submitting}
                onChange={(event) => onAnswerChange(event.target.value)}
                onKeyDown={(event) => {
                  // Ctrl+Enter (or Cmd+Enter on Mac) sends the answer
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !submitting && trimmed) {
                    event.preventDefault()
                    send()
                  }
                }}
                spellCheck={!isCode}
                placeholder={isCode ? 'Write your solution or pseudocode here.' : 'Type your response here.'}
              />
              <p className="interview-muted">
                Time on this question: <QuestionTimer key={questionIndex} />
                {!isCode && ` · ${wordCount} ${wordCount === 1 ? 'word' : 'words'}`}
                {' · Ctrl+Enter to send'}
              </p>
            </div>

            {error && <p className="interview-error" role="alert">{error}</p>}
            {speech.error && <p className="interview-error" role="alert">{speech.error}</p>}

            <div className="interview-actions">
              {!isCode &&
                (speech.listening ? (
                  <button type="button" className="interview-mic listening" onClick={speech.stop}>
                    <Icon name="stop" size={18} />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    className="interview-mic"
                    disabled={submitting || !speech.supported}
                    title={
                      speech.supported
                        ? "Answer by voice. Uses your browser's speech recognition (Chrome sends the audio to Google)."
                        : "Voice input isn't supported in this browser. Try Chrome, Edge or Safari."
                    }
                    onClick={() => speech.start(answer)}
                  >
                    <Icon name="mic" size={18} />
                    Speak
                  </button>
                ))}
              <button
                type="button"
                className="interview-primary-button"
                onClick={send}
                disabled={submitting || answer.trim().length === 0}
              >
                {submitting ? 'Evaluating...' : 'Send'}
              </button>
              {speech.listening && (
                <span className="interview-listening" role="status">
                  <span aria-hidden="true" /> Listening…
                </span>
              )}
            </div>
          </>
        )}
      </div>
      <InterviewProgress
        questions={questions}
        questionIndex={questionIndex}
        feedback={feedback}
      />
    </section>
  )
}

// shows m:ss since this question appeared; key={questionIndex} restarts it for each question
function QuestionTimer() {
  const [startedAt] = useState(() => Date.now())
  const seconds = useElapsed(startedAt)
  return <>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</>
}