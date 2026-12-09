import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from '../../api'
import { Icon } from '../../icons'
import type { ResumeVersion, ResumeVersionInfo, ResumeVersions } from '../../types'
import { useAuth } from '../auth/authContext'
import { useProfile } from '../profile/profileContext'
import { lineDiff } from './lineDiff'
import ResumeChatPanel, { MENTOR_HINT } from './ResumeChatPanel'
import './resume.css'

// The editor and its Typst compiler load only when it's opened.
const ResumeEditor = lazy(() => import('./editor/ResumeEditor'))

const MAX_CHARS = 15_000
const MAX_NOTE = 120

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

function sourceLabel(v: ResumeVersionInfo) {
  // No file name: the resume an account had before versions were kept, as text only.
  if (v.source === 'upload') return v.file_name ? `Uploaded ${v.file_name}` : 'Earlier resume'
  return v.source === 'edit' ? 'Edited' : 'Restored'
}

/** A toggle between views of one resume, e.g. PDF / Text. */
function Views<T extends string>({
  value,
  options,
  onChange,
  label = 'Show',
}: {
  value: T
  options: { id: T; label: string; hint?: string }[]
  onChange: (v: T) => void
  label?: string
}) {
  return (
    <div className="resume-view-toggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} title={o.hint} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A version's PDF in the browser's own viewer, or why there isn't one. */
function PdfPane({ version, action }: { version: ResumeVersionInfo; action?: ReactNode }) {
  if (version.pdf_version_id === null) {
    const why = /\.docx?$/i.test(version.file_name)
      ? "This one came from a Word file, which browsers can't show. Export it as a PDF and upload that to see it as it looks."
      : version.source === 'upload' && !version.file_name
        ? 'This resume was saved before files were kept, so only its text is here. Upload it as a PDF to see it as it looks.'
        : 'There is no PDF for this version. Upload your resume as a PDF to see it as it looks.'
    return (
      <div className="resume-no-pdf">
        <Icon name="file" size={28} />
        <p>{why}</p>
        {action}
      </div>
    )
  }
  return (
    <>
      {version.pdf_version_id !== version.id && version.source === 'edit' && (
        <p className="resume-pdf-note">This PDF is from before the text was edited; it doesn't show those edits.</p>
      )}
      {/* Fit the page to the width, without the page thumbnails beside it */}
      <iframe
        className="resume-pdf"
        src={`${api.resumePdfUrl(version.pdf_version_id)}#view=FitH&navpanes=0`}
        title={`${sourceLabel(version)} (PDF)`}
      />
      {/* Phones often can't show a PDF inside a page */}
      <a className="btn-outline resume-pdf-open" href={api.resumePdfUrl(version.pdf_version_id)} target="_blank" rel="noopener noreferrer">
        Open the PDF in a new tab
      </a>
    </>
  )
}

function ConfirmRestore({ version, onConfirm, onClose }: { version: ResumeVersionInfo; onConfirm: () => void; onClose: () => void }) {
  const titleId = useId()
  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Restore this version?</h2>
        <p>
          The version from {when(version.created_at)} becomes your resume again, used in fit analysis and interviews. It's
          saved as a new version, so you can go back.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn-filled" onClick={onConfirm}>
            Restore
          </button>
        </div>
      </div>
    </div>
  )
}

/** An earlier version: its PDF, its text, or how the resume in use differs from it. */
function VersionView({
  version,
  current,
  isCurrent,
  onRestore,
  onClose,
}: {
  version: ResumeVersion
  current: string
  isCurrent: boolean
  onRestore: () => void
  onClose: () => void
}) {
  type View = 'pdf' | 'text' | 'compare'
  // The same views for every version; one without a PDF says why in the PDF view.
  const options: { id: View; label: string }[] = [
    { id: 'pdf', label: 'PDF' },
    { id: 'text', label: 'Text' },
    ...(isCurrent ? [] : [{ id: 'compare' as const, label: 'Compare with current' }]),
  ]
  const [view, setView] = useState<View>('pdf')
  const diff = useMemo(() => lineDiff(version.text, current), [version.text, current])
  const added = diff.filter((d) => d.kind === 'added').length
  const removed = diff.filter((d) => d.kind === 'removed').length

  return (
    <section className="resume-card resume-version-view" aria-label="Version">
      <div className="resume-card-head">
        <button type="button" className="career-profile-back" onClick={onClose}>
          <Icon name="back" size={18} />
          Back to your resume
        </button>
        <h2>
          {sourceLabel(version)} · {when(version.created_at)}
        </h2>
        {version.note && <p className="resume-note">“{version.note}”</p>}
      </div>
      <div className="resume-view-bar">
        <Views value={view} options={options} onChange={setView} />
        {isCurrent ? (
          <span className="resume-current-tag">In use</span>
        ) : (
          <button type="button" className="btn-filled" onClick={onRestore}>
            Restore this version
          </button>
        )}
      </div>
      {view === 'pdf' && <PdfPane version={version} />}
      {view === 'text' && <pre className="resume-text">{version.text}</pre>}
      {view === 'compare' && (
        <>
          <p className="resume-diff-summary">
            From this version to the resume in use: <span className="added">+{added}</span>{' '}
            <span className="removed">−{removed}</span> lines
          </p>
          <ol className="resume-diff" aria-label="Changes since this version">
            {diff.map((d, i) => (
              <li key={i} className={d.kind}>
                <span className="resume-diff-mark" aria-hidden="true">
                  {d.kind === 'added' ? '+' : d.kind === 'removed' ? '−' : ''}
                </span>
                <span className="visually-hidden">{d.kind === 'same' ? '' : `${d.kind}: `}</span>
                {d.text || ' '}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

/**
 * The Resume Studio: the resume in use as its PDF looks, and as the text fit analysis and
 * interviews read (which can be corrected and saved); upload a new version; look back through
 * every earlier one, compare it with the resume in use, or restore it.
 */
export default function ResumeStudio() {
  const { user, requireSignIn } = useAuth()
  const { reloadProfile } = useProfile()
  const noteId = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [list, setList] = useState<ResumeVersions | null>(null)
  const [saved, setSaved] = useState('') // the resume in use
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState('')
  const [pane, setPane] = useState<'pdf' | 'text' | null>(null) // null: whichever suits the resume in use
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<ResumeVersion | null>(null)
  const [restoring, setRestoring] = useState<ResumeVersionInfo | null>(null)
  const [side, setSide] = useState<'versions' | 'ai'>('versions')
  const [editing, setEditing] = useState(false) // the Typst editor replaces the page

  const load = useCallback(async () => {
    const versions = await api.listResumeVersions()
    const text = versions.current_id === null ? '' : (await api.getResumeVersion(versions.current_id)).text
    return { versions, text }
  }, [])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    load()
      .then(({ versions, text }) => {
        if (cancelled) return
        setList(versions)
        setSaved(text)
        setDraft(text)
      })
      .catch(() => !cancelled && setLoadError(true))
    return () => {
      cancelled = true
    }
  }, [user, load])

  if (!user) {
    return (
      <div className="resume-studio">
        <div className="page-head">
          <h1>Resume Studio</h1>
        </div>
        <div className="resume-empty">
          <p>Sign in to keep your resume and every version of it.</p>
          <button type="button" className="btn-filled" onClick={() => void requireSignIn()}>
            Sign in
          </button>
        </div>
      </div>
    )
  }

  if (editing) {
    return (
      <Suspense fallback={<p className="resume-muted">Opening the editor…</p>}>
        <ResumeEditor onClose={() => setEditing(false)} onSavedVersion={afterChange} />
      </Suspense>
    )
  }

  const current = list?.versions.find((v) => v.id === list.current_id) ?? null
  const shownPane = pane ?? 'pdf'
  const changed = draft !== saved
  const tooLong = draft.length > MAX_CHARS

  async function afterChange(version: ResumeVersion) {
    setSaved(version.text)
    setDraft(version.text)
    setNote('')
    setViewing(null)
    setPane(null)
    setList(await api.listResumeVersions())
    await reloadProfile() // fit analysis and interviews read the profile's copy
  }

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (e) {
      setError(`${failure} ${e instanceof Error ? e.message : ''}`.trim())
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File) =>
    run(async () => {
      const version = await api.uploadResumeVersion(file)
      await afterChange(version)
      if (version.truncated) setNotice('Your resume is long, so only the first part of its text was kept.')
    }, "Couldn't upload it:")

  const save = () => run(async () => afterChange(await api.saveResumeVersion({ text: draft, note: note.trim() })), "Couldn't save it:")

  async function open(v: ResumeVersionInfo) {
    setError('')
    try {
      setViewing(await api.getResumeVersion(v.id))
    } catch {
      setError("Couldn't open that version.")
    }
  }

  function restore(v: ResumeVersionInfo) {
    setRestoring(null)
    return run(async () => afterChange(await api.restoreResumeVersion(v.id)), "Couldn't restore that version.")
  }

  const uploadButton = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.docx,.txt"
        aria-label="Resume file to upload"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}
      />
      <button type="button" className="btn-filled" onClick={() => setEditing(true)} disabled={busy}>
        <Icon name="code" size={16} />
        Edit online
      </button>
      <button type="button" className="btn-outline" onClick={() => fileInput.current?.click()} disabled={busy}>
        <Icon name="upload" size={16} />
        {busy ? 'Working…' : 'Upload new version'}
      </button>
    </>
  )

  return (
    <div className="resume-studio">
      <div className="page-head">
        <h1>Resume Studio</h1>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="resume-notice" role="status">
          {notice}
        </p>
      )}

      {loadError ? (
        <p className="error" role="alert">
          Couldn't load your resume. Is the backend running?
        </p>
      ) : list === null ? (
        <p className="resume-muted">Loading your resume…</p>
      ) : (
        <div className="resume-layout">
          {viewing ? (
            <VersionView
              key={viewing.id}
              version={viewing}
              current={saved}
              isCurrent={viewing.id === list.current_id}
              onRestore={() => setRestoring(viewing)}
              onClose={() => setViewing(null)}
            />
          ) : (
            <section className="resume-card resume-editor" aria-label="Your resume">
              <div className="resume-card-head resume-editor-head">
                <div>
                  <h2>Your resume</h2>
                  <p className="resume-muted">The one fit analysis and resume-aware interviews use.</p>
                </div>
                <div className="resume-upload">{uploadButton}</div>
              </div>
              <div className="resume-view-bar">
                <Views
                  value={shownPane}
                  options={[
                    { id: 'pdf', label: 'PDF' },
                    { id: 'text', label: 'Text the AI reads' },
                  ]}
                  onChange={setPane}
                />
                {changed && <span className="resume-unsaved">Unsaved changes</span>}
              </div>

              {shownPane === 'pdf' ? (
                current ? (
                  <PdfPane version={current} />
                ) : (
                  <div className="resume-no-pdf">
                    <Icon name="file" size={28} />
                    <p>No resume yet. Upload one (a PDF shows as it looks), or paste its text under Text the AI reads.</p>
                  </div>
                )
              ) : (
                <>
                  <p className="resume-muted resume-text-hint">
                    Read from your file. If something came out wrong (a garbled line, a missing section), fix it here and save.
                  </p>
                  <textarea
                    aria-label="Resume text"
                    value={draft}
                    placeholder="Paste your resume here, or upload one."
                    onChange={(e) => setDraft(e.target.value)}
                    spellCheck
                  />
                  <div className="resume-save">
                    <span className={`resume-count${tooLong ? ' over' : ''}`}>
                      {draft.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                    </span>
                    <label htmlFor={noteId} className="visually-hidden">
                      Note for this version
                    </label>
                    <input
                      id={noteId}
                      value={note}
                      maxLength={MAX_NOTE}
                      placeholder="Note, e.g. Fixed the skills line"
                      onChange={(e) => setNote(e.target.value)}
                    />
                    {changed && (
                      <button type="button" className="btn-outline" onClick={() => setDraft(saved)} disabled={busy}>
                        Discard
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-filled"
                      onClick={() => void save()}
                      disabled={!changed || tooLong || draft.trim() === '' || busy}
                    >
                      Save version
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          <aside className="resume-card resume-side" aria-label={side === 'versions' ? 'Versions' : 'AI Mentor'}>
            <Views
              value={side}
              options={[
                { id: 'versions', label: 'Versions' },
                { id: 'ai', label: 'AI Mentor', hint: MENTOR_HINT },
              ]}
              onChange={setSide}
              label="Side panel"
            />
            {side === 'ai' ? (
              <ResumeChatPanel hasResume={saved.trim() !== ''} />
            ) : (
              <div className="resume-versions">
                {list.versions.length === 0 ? (
                  <p className="resume-muted">Each resume you upload or save shows up here.</p>
                ) : (
                  <ol>
                    {list.versions.map((v) => (
                      <li key={v.id}>
                        <button
                          type="button"
                          className={`resume-version${viewing?.id === v.id ? ' open' : ''}`}
                          aria-current={viewing?.id === v.id ? 'true' : undefined}
                          onClick={() => void open(v)}
                        >
                          <span className="resume-version-top">
                            <span className={`resume-source ${v.source}`}>{sourceLabel(v)}</span>
                            {v.id === list.current_id && <span className="resume-current-tag">In use</span>}
                          </span>
                          {v.note && <span className="resume-version-note">{v.note}</span>}
                          <span className="resume-muted">
                            {when(v.created_at)} · {v.pdf_version_id !== null ? 'PDF' : 'Text only'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {restoring && <ConfirmRestore version={restoring} onConfirm={() => void restore(restoring)} onClose={() => setRestoring(null)} />}
    </div>
  )
}
