import { useEffect, useRef, useState } from 'react'
import * as api from '../../api'
import type { InterviewMode, Job } from '../../types'
import { expandTitle, pickRoles } from './roleMatching'


interface InterviewSetupProps {
  mode: InterviewMode
  company: string
  position: string
  hasResume: boolean
  starting: boolean
  onCompanyChange: (value: string) => void
  onPositionChange: (value: string) => void
  onStart: (company: string, position: string) => void
}

type Lookup =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; roles: Job[]; otherRoles: boolean } // otherRoles: none matched the title
  | { status: 'none' }
  | { status: 'error'; message: string }

// The employer's name without a trailing period, so it can end a sentence ("..., Inc.").
const employer = (job: Job) => job.company.replace(/\.+$/, '')

// Practice starts from a real opening: what was typed is looked up first (JSearch, via
// the job search endpoint), and the interview uses the chosen posting's own company and
// title. If nothing matches, the user has to change what they typed.
export default function InterviewSetup({
  mode,
  company,
  position,
  hasResume,
  starting,
  onCompanyChange,
  onPositionChange,
  onStart,
}: InterviewSetupProps) {
  const label = mode === 'behavioral' ? 'Behavioral' : 'Technical'
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' })
  const [chosen, setChosen] = useState<string | null>(null)
  // Bumped by every new lookup and every edit: a lookup whose number is no longer current
  // was overtaken, so whatever it brings back (results, a second search, an error) is dropped.
  const lookupNumber = useRef(0)
  // Leaving the setup (e.g. an interview launched from a job's page replaces it) drops a
  // lookup in progress too, so it can't still make its second JSearch request.
  useEffect(() => {
    const number = lookupNumber
    return () => {
      number.current += 1
    }
  }, [])
  const ready = company.trim().length > 0 && position.trim().length > 0

  async function findRoles() {
    const typedCompany = company.trim()
    const typedPosition = position.trim()
    const mine = ++lookupNumber.current
    const current = () => mine === lookupNumber.current
    setLookup({ status: 'searching' })
    try {
      const search = (query: string) =>
        api.searchJobs({ location: '', job_functions: [query], experience_levels: [], job_types: [], work_models: [] })
      // Abbreviations spelled out ("swe" -> "software engineer"), as postings are titled.
      let picked = pickRoles(
        await search(`${expandTitle(typedPosition) || typedPosition} at ${typedCompany}`),
        typedCompany,
        typedPosition,
      )
      // Nothing at all from that company for this title: look for its openings in general,
      // so its other roles can still be offered. (A second JSearch request, only here.)
      if (!current()) return
      if (picked.roles.length === 0) picked = pickRoles(await search(`jobs at ${typedCompany}`), typedCompany, typedPosition)
      if (!current()) return
      const { roles, otherRoles } = picked
      setChosen(roles[0]?.id ?? null)
      setLookup(roles.length > 0 ? { status: 'found', roles, otherRoles } : { status: 'none' })
    } catch (e) {
      if (!current()) return
      setLookup({ status: 'error', message: `Couldn't look up roles: ${String(e)}` })
    }
  }

  // Changing what was typed makes the last lookup stale.
  function edit(change: (value: string) => void, value: string) {
    lookupNumber.current += 1
    change(value)
    setLookup({ status: 'idle' })
    setChosen(null)
  }

  const role = lookup.status === 'found' ? lookup.roles.find((r) => r.id === chosen) : undefined

  return (
    <section className="interview-panel interview-setup-panel" aria-label={`${label} Interview Setup`}>
      <div className={`interview-resume-status${hasResume ? ' uploaded' : ''}`} aria-label="Resume status">
        <strong>{hasResume ? 'Resume Uploaded' : 'No Resume Uploaded'}</strong>
      </div>
      <form
        className="interview-setup-grid"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && lookup.status !== 'searching') void findRoles()
        }}
      >
        <div className="interview-field">
          <label htmlFor={`${mode}-company`}>Company</label>
          <input
            id={`${mode}-company`}
            value={company}
            onChange={(event) => edit(onCompanyChange, event.target.value)}
            placeholder="Example: Microsoft"
          />
        </div>
        <div className="interview-field">
          <label htmlFor={`${mode}-position`}>Position / Job Title</label>
          <input
            id={`${mode}-position`}
            value={position}
            onChange={(event) => edit(onPositionChange, event.target.value)}
            placeholder="Example: Software Engineer Intern"
          />
        </div>
        {/* Lets Enter in either field run the lookup. */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>

      {lookup.status === 'found' ? (
        <fieldset className="interview-roles">
          <legend>
            {lookup.otherRoles
              ? `No “${position.trim()}” roles open at ${employer(lookup.roles[0])} right now. Other open roles there:`
              : `Found ${lookup.roles.length} open ${lookup.roles.length === 1 ? 'role' : 'roles'} at ${employer(lookup.roles[0])}. Pick one to practice for:`}
          </legend>
          {lookup.roles.map((r) => (
            <label key={r.id} className={chosen === r.id ? 'selected' : ''}>
              <input
                type="radio"
                name={`${mode}-role`}
                checked={chosen === r.id}
                onChange={() => setChosen(r.id)}
              />
              <span>
                <strong>{r.title}</strong>
                <span className="interview-role-meta">
                  {[r.location, r.posted_at].filter(Boolean).join(' · ')}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : lookup.status === 'none' ? (
        <p className="interview-role-none" role="alert">
          This search found no openings at “{company.trim()}”. Check the spelling of the company name, or try again
          later.
        </p>
      ) : lookup.status === 'error' ? (
        <p className="error" role="alert">
          {lookup.message}
        </p>
      ) : null}

      <div className="interview-actions">
        {role ? (
          <button
            className="interview-primary-button"
            type="button"
            disabled={starting}
            onClick={() => onStart(role.company, role.title)}
          >
            {starting ? 'Generating Questions...' : 'Start interview for this role'}
          </button>
        ) : (
          <button
            className="interview-primary-button"
            type="button"
            disabled={!ready || lookup.status === 'searching'}
            onClick={() => void findRoles()}
          >
            {lookup.status === 'searching' ? 'Looking for this role…' : 'Find this role'}
          </button>
        )}
      </div>
    </section>
  )
}
