import { useEffect, useState } from 'react'
import * as api from '../../api'
import type { CodingLanguage, CodingProblemInfo } from '../../types'
import { LANGUAGES } from './codingLanguages'

/** Pick a problem (or let it pick one) and a language, then start. */
export default function CodingSetup({
  starting,
  error,
  onStart,
}: {
  starting: boolean
  error: string
  onStart: (problemId: string | null, language: CodingLanguage) => void
}) {
  const [problems, setProblems] = useState<CodingProblemInfo[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [chosen, setChosen] = useState<string | null>(null) // null: random
  const [language, setLanguage] = useState<CodingLanguage>('python')

  useEffect(() => {
    let current = true
    api
      .getCodingProblems()
      .then((list) => current && setProblems(list))
      .catch((e) => current && setLoadError(`Couldn't load the problems: ${String(e)}`))
    return () => {
      current = false
    }
  }, [])

  return (
    <section className="coding-setup" aria-label="Coding Interview Setup">
      <div className="coding-setup-intro">
        <h1>Coding Interview</h1>
        <p>
          Solve a problem in the editor while you talk it through with an AI interviewer, as in a real interview: explain
          your approach, write the code, then discuss edge cases and complexity. The code isn't run.
        </p>
      </div>

      {loadError && <p className="coding-error" role="alert">{loadError}</p>}
      {problems === null && !loadError && <p className="coding-muted">Loading problems…</p>}

      {problems && (
        <fieldset className="coding-problems">
          <legend>Problem</legend>
          <label className={`coding-problem${chosen === null ? ' selected' : ''}`}>
            <input type="radio" name="coding-problem" checked={chosen === null} onChange={() => setChosen(null)} />
            <span className="coding-problem-title">Surprise me</span>
            <span className="coding-problem-meta">A random problem from the list</span>
          </label>
          {problems.map((p) => (
            <label key={p.id} className={`coding-problem${chosen === p.id ? ' selected' : ''}`}>
              <input type="radio" name="coding-problem" checked={chosen === p.id} onChange={() => setChosen(p.id)} />
              <span className="coding-problem-title">{p.title}</span>
              <span className="coding-problem-meta">
                <span className={`coding-difficulty ${p.difficulty.toLowerCase()}`}>{p.difficulty}</span> · {p.topic}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="coding-setup-actions">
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
          className="btn-filled"
          disabled={!problems || starting}
          onClick={() => onStart(chosen, language)}
        >
          {starting ? 'Starting…' : 'Start interview'}
        </button>
      </div>
      {error && <p className="coding-error" role="alert">{error}</p>}
    </section>
  )
}
