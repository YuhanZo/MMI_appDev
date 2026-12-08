import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type {
  InterviewAnswerType,
  InterviewMode,
  InterviewQuestion,
  InterviewSummary as InterviewSummaryData,
} from '../../types'
import { useAuth } from '../auth/authContext'
import { useProfile } from '../profile/profileContext'
import InterviewSession from './InterviewSession'
import InterviewSetup from './InterviewSetup'
import InterviewSummary from './InterviewSummary'
import {
  createCrossModeSessionState,
  createSetupResetState,
  type InterviewSessionState,
} from './sessionState'
import './interview.css'
import { startOfWeek, WEEKLY_GOAL } from './weeklyGoal'

export interface InterviewLaunchRequest {
  nonce: number
  company: string
  position: string
}

interface InterviewWorkspaceProps {
  mode: InterviewMode
  launchRequest?: InterviewLaunchRequest | null
  // Changes when this interview should go back to an empty setup (e.g. opened from the
  // sidebar after an interview that was started from a job).
  resetRequest?: number
  // Set when the interview was started from a job: a way back to that job's page.
  back?: { label: string; onClick: () => void } | null
  onTryOtherMode: (mode: InterviewMode, company: string, position: string) => void
}

export default function InterviewWorkspace({
  mode,
  launchRequest = null,
  resetRequest = 0,
  back = null,
  onTryOtherMode,
}: InterviewWorkspaceProps) {
  const [session, setSession] = useState<InterviewSessionState>(() => createSetupResetState(mode))
  const [questions, setQuestions] = useState<InterviewQuestion[]>([])
  const [summary, setSummary] = useState<InterviewSummaryData | null>(null)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const lastLaunchNonce = useRef<number | null>(null)
  const { user, requireSignIn } = useAuth()
  const userId = user?.id ?? null
  const resumeText = useProfile().profile?.resumeText.trim() ?? ''
  const hasResume = resumeText.length > 0
  // The signed-in account's completed interviews; none shown signed out.
  const [loadedStats, setStats] = useState<{ userId: number; week: number; total: number } | null>(null)
  const stats = loadedStats && loadedStats.userId === userId ? loadedStats : null

  const beginInterview = useCallback(async (company: string, position: string) => {
    // Practice is saved to an account (and each question is an Aivana call).
    if (!(await requireSignIn())) return
    setSummary(null)
    setStarting(true)
    setSession((current) => ({ ...current, error: '' }))
    try {
      const result = await api.createInterviewSession({
        company: company.trim(),
        position: position.trim(),
        mode,
        ...(resumeText ? { resume_text: resumeText } : {}),
      })
      setQuestions(result.questions)
      setSession({
        ...createCrossModeSessionState(
          result.company,
          result.position,
          result.mode,
          result.session_id,
        ),
        currentQuestion: result.current_question_index,
      })
    } catch (error) {
      setSession((current) => ({
        ...current,
        company,
        position,
        stage: 'setup',
        error: String(error),
      }))
    } finally {
      setStarting(false)
    }
  }, [mode, resumeText, requireSignIn])

  useEffect(() => {
    if (!launchRequest || launchRequest.nonce === lastLaunchNonce.current) return
    lastLaunchNonce.current = launchRequest.nonce
    void beginInterview(launchRequest.company, launchRequest.position)
  }, [beginInterview, launchRequest])

  const lastResetRequest = useRef(resetRequest)
  useEffect(() => {
    if (resetRequest === lastResetRequest.current) return
    lastResetRequest.current = resetRequest
    setSummary(null)
    setQuestions([])
    setSession(createSetupResetState(mode))
  }, [mode, resetRequest])

  // Completed interviews (this week and ever): loaded on opening, and again when one finishes.
  const finished = session.stage === 'complete'
  useEffect(() => {
    if (userId === null) return
    let current = true
    api
      .getInterviewStats(mode, startOfWeek())
      .then((s) => current && setStats({ userId, week: s.completed, total: s.total }))
      .catch(() => current && setStats(null))
    return () => {
      current = false
    }
  }, [mode, finished, userId])

  const question = questions[session.currentQuestion]
  const currentAnswer = question ? session.answers[question.id]?.value ?? '' : ''
  const modeLabel = mode === 'behavioral' ? 'Behavioral' : 'Technical'

  function updateSession(patch: Partial<InterviewSessionState>) {
    setSession((current) => ({ ...current, ...patch }))
  }

  // Started from a real posting chosen in the setup, using its own company and title.
  function startInterview(company: string, position: string) {
    updateSession({ company, position, error: '' })
    void beginInterview(company, position)
  }

  function updateAnswer(value: string) {
    if (!question) return
    setSession((current) => ({
      ...current,
      error: '',
      answers: {
        ...current.answers,
        [question.id]: {
          value,
          answerType: current.answerType,
          language: current.answerType === 'code' && mode === 'technical' ? current.language : null,
        },
      },
    }))
  }

  function updateAnswerType(answerType: InterviewAnswerType) {
    setSession((current) => {
      if (!question) return { ...current, answerType }
      const stored = current.answers[question.id]
      return {
        ...current,
        answerType,
        answers: stored
          ? {
              ...current.answers,
              [question.id]: {
                ...stored,
                answerType,
                language: answerType === 'code' ? current.language : null,
              },
            }
          : current.answers,
      }
    })
  }

  function updateLanguage(language: string) {
    setSession((current) => {
      if (!question || !current.answers[question.id]) return { ...current, language }
      return {
        ...current,
        language,
        answers: {
          ...current.answers,
          [question.id]: { ...current.answers[question.id], language },
        },
      }
    })
  }

  async function submitAnswer() {
    if (submitting || !session.sessionId || !question || !currentAnswer.trim()) return
    setSubmitting(true)
    updateSession({ error: '' })
    try {
      const result = await api.submitInterviewAnswer(session.sessionId, {
        question_index: session.currentQuestion,
        answer: currentAnswer,
        answer_type: session.answerType,
        language: mode === 'technical' && session.answerType === 'code' ? session.language : null,
      })
      setSession((current) => ({
        ...current,
        feedback: { ...current.feedback, [question.id]: result },
        currentQuestion: result.current_question_index,
        stage: result.current_question_index >= questions.length ? 'complete' : 'session',
      }))
    } catch (error) {
      updateSession({ error: String(error) })
    } finally {
      setSubmitting(false)
    }
  }

  async function showSummary() {
    if (!session.sessionId) return
    updateSession({ error: '' })
    try {
      const result = await api.getInterviewSummary(session.sessionId)
      setSummary(result)
      updateSession({ stage: 'summary' })
    } catch (error) {
      updateSession({ error: String(error) })
    }
  }

  function resetToSetup() {
    setSummary(null)
    setQuestions([])
    setSession(createSetupResetState(mode))
  }

  function restartInterview() {
    void beginInterview(session.company, session.position)
  }

  const otherMode: InterviewMode = mode === 'behavioral' ? 'technical' : 'behavioral'

  return (
    <div className="interview-workspace">
      <header className="interview-page-header">
        <div>
          {back && (
            <button type="button" className="interview-back" onClick={back.onClick}>
              <Icon name="back" size={18} />
              {back.label}
            </button>
          )}
          {session.stage === 'setup' ? (
            <div className={`interview-hero ${mode}`}>
              <div>
                <h1>
                  {modeLabel}
                  <br />
                  Interview<span aria-hidden="true">.</span>
                </h1>
              </div>
              <div className="interview-stats">
                <div className="interview-stat" aria-label="Completed this week">
                  <p>
                    <Icon name="check" size={16} />
                    This week
                  </p>
                  <strong className={stats && stats.week >= WEEKLY_GOAL ? 'met' : undefined}>
                    {stats ? `${stats.week}/${WEEKLY_GOAL}` : '—'}
                  </strong>
                </div>
                <div className="interview-stat" aria-label="Solved in total">
                  <p>
                    <Icon name="sparkle" size={16} />
                    Solved
                  </p>
                  <strong>{stats ? stats.total : '—'}</strong>
                </div>
              </div>
            </div>
          ) : (
            <h1>{modeLabel} Interview</h1>
          )}
        </div>
        {/* Nothing to show beside the setup's header card, so it gets the full width. */}
        {session.stage !== 'setup' && (
          <div className="interview-header-meta">
            <button type="button" className="interview-ghost-button" onClick={resetToSetup}>
              Back to Interview Setup
            </button>
          </div>
        )}
      </header>

      {session.stage === 'setup' && (
        <>
          {session.error && <p className="interview-error" role="alert">{session.error}</p>}
          <InterviewSetup
            mode={mode}
            company={session.company}
            position={session.position}
            hasResume={hasResume}
            starting={starting}
            onCompanyChange={(company) => updateSession({ company, error: '' })}
            onPositionChange={(position) => updateSession({ position, error: '' })}
            onStart={startInterview}
          />
        </>
      )}

      {session.stage === 'session' && question && (
        <InterviewSession
          mode={mode}
          company={session.company}
          position={session.position}
          questions={questions}
          questionIndex={session.currentQuestion}
          answers={session.answers}
          feedback={session.feedback}
          answer={currentAnswer}
          answerType={session.answerType}
          language={session.language}
          error={session.error}
          submitting={submitting}
          onAnswerChange={updateAnswer}
          onAnswerTypeChange={updateAnswerType}
          onLanguageChange={updateLanguage}
          onSubmit={submitAnswer}
        />
      )}

      {session.stage === 'session' && !question && (
        <section className="interview-panel interview-completion-panel">
          <h2>Loading interview questions...</h2>
        </section>
      )}

      {session.stage === 'complete' && (
        <>
          <InterviewSession
            mode={mode}
            company={session.company}
            position={session.position}
            questions={questions}
            questionIndex={questions.length - 1}
            answers={session.answers}
            feedback={session.feedback}
            answer=""
            answerType={session.answerType}
            language={session.language}
            error=""
            submitting={false}
            completed
            onAnswerChange={updateAnswer}
            onAnswerTypeChange={updateAnswerType}
            onLanguageChange={updateLanguage}
            onSubmit={submitAnswer}
          />
          <section className="interview-panel interview-completion-panel" aria-label="Interview complete">
            <h2>Interview Complete</h2>
            <p>You completed five interview questions for {session.company} · {session.position}.</p>
            {session.error && <p className="interview-error" role="alert">{session.error}</p>}
            <div className="interview-actions">
              <button type="button" className="interview-primary-button" onClick={restartInterview}>
                Generate 5 More Questions
              </button>
              <button type="button" className="interview-secondary-button" onClick={showSummary}>
                View Interview Summary
              </button>
            </div>
          </section>
        </>
      )}

      {session.stage === 'summary' && summary && (
        <InterviewSummary
          mode={mode}
          summary={summary}
          onTryOtherMode={() => onTryOtherMode(otherMode, session.company, session.position)}
        />
      )}
    </div>
  )
}
