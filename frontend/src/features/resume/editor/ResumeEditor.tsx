import { useCallback, useEffect, useId, useRef, useState } from 'react'
import * as api from '../../../api'
import { Icon } from '../../../icons'
import { useProfile } from '../../profile/profileContext'
import { starterTemplate } from './template'
import { loadTypstEngine, type TypstEngine } from './typstEngine'
import type { UploadedResumeVersion } from '../../../types'
import type { Diagnostic } from './typstProtocol'
import SvgPreview from './SvgPreview'
import TypstSourceEditor from './TypstSourceEditor'
import './editor.css'

const COMPILE_AFTER_MS = 300 // after typing stops
const SAVE_AFTER_MS = 1000
const PROBLEMS_SHOWN = 5
const DEFAULT_NOTE = 'Made in the editor'
const SAVED_BANNER_MS = 5000
const MAX_NOTE = 120 // as the versions API allows // one slip often causes many follow-on errors; the first ones matter

type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed'

/**
 * The Resume Studio's editor: Typst source on the left, a live preview on the right.
 * The browser compiles it (typst.ts in a worker); the draft is saved to the account as
 * you type. The preview keeps the last version that compiled while there are errors.
 */
export default function ResumeEditor({
  onClose,
  onSavedVersion,
}: {
  onClose: () => void
  /** A PDF from the editor became the resume in use (so the studio can refresh). */
  onSavedVersion: (version: UploadedResumeVersion) => Promise<void>
}) {
  const { profile, loading: profileLoading } = useProfile()
  const [stored, setStored] = useState<string | null>(null) // the saved draft; null while loading
  const [edited, setEdited] = useState<string | null>(null) // set once the student types
  const [loadError, setLoadError] = useState(false)
  const [engine, setEngine] = useState<TypstEngine | null>(null)
  const [engineError, setEngineError] = useState('')
  const [svg, setSvg] = useState('')
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])
  const [compiling, setCompiling] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [exporting, setExporting] = useState<'download' | 'version' | null>(null)
  const [exportError, setExportError] = useState('')
  const [savedNote, setSavedNote] = useState('') // shows the "Version saved" banner
  const [naming, setNaming] = useState(false) // the Save as version dialog is open

  useEffect(() => {
    let cancelled = false
    api.getResumeSource().then(
      (draft) => !cancelled && setStored(draft.source),
      () => !cancelled && setLoadError(true),
    )
    return () => {
      cancelled = true
    }
  }, [])

  // The draft, or the first time a new one filled in from the profile (once it has loaded).
  const starting = stored === null || (stored === '' && profileLoading) ? null : stored || starterTemplate(profile)
  const source = edited ?? starting

  useEffect(() => {
    let cancelled = false
    loadTypstEngine().then(
      (e) => !cancelled && setEngine(e),
      (e) => !cancelled && setEngineError(`Couldn't load the Typst compiler: ${String(e)}`),
    )
    return () => {
      cancelled = true
    }
  }, [])

  // Compile a moment after typing stops; only the newest compile updates the page.
  const run = useRef(0)
  useEffect(() => {
    if (!engine || source === null) return
    const mine = (run.current += 1)
    const timer = setTimeout(async () => {
      setCompiling(true)
      const reply = await engine.compile(source, 'vector')
      if (run.current !== mine) return
      if (reply.failure) setEngineError(`The Typst compiler stopped: ${reply.failure}`)
      setDiagnostics(reply.diagnostics)
      if (reply.artifact) {
        const page = await engine.renderSvg(reply.artifact)
        if (run.current === mine) setSvg(page)
      }
      if (run.current === mine) setCompiling(false)
    }, COMPILE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [engine, source])

  // Save the draft a second after typing stops (and right away when leaving).
  const pending = useRef<string | null>(null)
  const flush = useCallback(async () => {
    const text = pending.current
    if (text === null) return
    pending.current = null
    setSaveState('saving')
    try {
      await api.saveResumeSource(text)
      setSaveState(pending.current === null ? 'saved' : 'unsaved')
    } catch {
      pending.current ??= text // keep it for the next try
      setSaveState('failed')
    }
  }, [])

  useEffect(() => {
    if (pending.current === null) return
    const timer = setTimeout(() => void flush(), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [source, flush])

  function edit(text: string) {
    pending.current = text
    setSaveState('unsaved')
    setEdited(text)
  }

  async function close() {
    await flush()
    onClose()
  }

  const errors = diagnostics.filter((d) => d.severity === 'error')

  /** The current source as a PDF, or null (with the reason shown) if it can't be made. */
  async function makePdf(): Promise<Uint8Array | null> {
    if (!engine || source === null) return null
    const reply = await engine.compile(source, 'pdf')
    if (!reply.artifact) {
      setDiagnostics(reply.diagnostics)
      setExportError(reply.failure ? `The Typst compiler stopped: ${reply.failure}` : 'Fix the problems in the source first.')
      return null
    }
    return reply.artifact
  }

  async function exportPdf(kind: 'download' | 'version', note = '') {
    setExporting(kind)
    setExportError('')
    setSavedNote('')
    try {
      const pdf = await makePdf()
      if (!pdf) return
      const file = new File([pdf as BlobPart], 'resume.pdf', { type: 'application/pdf' })
      if (kind === 'download') {
        const url = URL.createObjectURL(file)
        const link = Object.assign(document.createElement('a'), { href: url, download: 'resume.pdf' })
        link.click()
        URL.revokeObjectURL(url)
      } else {
        await flush()
        const label = note.trim() || DEFAULT_NOTE
        const version = await api.uploadResumeVersion(file, label)
        await onSavedVersion(version)
        setSavedNote(label)
      }
    } catch (e) {
      setExportError(`Couldn't ${kind === 'download' ? 'make the PDF' : 'save it as a version'}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setExporting(null)
    }
  }

  // The "Version saved" banner goes away on its own after a few seconds.
  useEffect(() => {
    if (!savedNote) return
    const timer = setTimeout(() => setSavedNote(''), SAVED_BANNER_MS)
    return () => clearTimeout(timer)
  }, [savedNote])

  const canExport = Boolean(engine) && source !== null && errors.length === 0 && exporting === null

  return (
    <div className="resume-editor-page">
      <button type="button" className="career-profile-back" onClick={() => void close()}>
        <Icon name="back" size={18} />
        Back to Resume Studio
      </button>
      <div className="page-head resume-editor-page-head">
        <h1>Resume editor</h1>
        <div className="typst-actions">
          <span className={`typst-save-state ${saveState}`} role="status">
          {saveState === 'saving'
            ? 'Saving…'
            : saveState === 'unsaved'
              ? 'Unsaved changes'
              : saveState === 'failed'
                ? "Couldn't save the draft; it will retry as you type."
                : 'Draft saved'}
          </span>
          <button type="button" className="btn-outline" disabled={!canExport} onClick={() => void exportPdf('download')}>
            <Icon name="file" size={18} />
            {exporting === 'download' ? 'Making the PDF…' : 'Download PDF'}
          </button>
          <button type="button" className="btn-filled" disabled={!canExport} onClick={() => setNaming(true)}>
            {exporting === 'version' ? 'Saving…' : 'Save as version'}
          </button>
        </div>
      </div>
      {naming && (
        <NameVersion
          onSave={(note) => {
            setNaming(false)
            void exportPdf('version', note)
          }}
          onClose={() => setNaming(false)}
        />
      )}
      {exportError && (
        <p className="error" role="alert">
          {exportError}
        </p>
      )}
      {savedNote && (
        <div className="typst-saved" role="status">
          <Icon name="check" size={16} />
          <span>
            Version saved <span className="typst-saved-note">· {savedNote}</span>
          </span>
        </div>
      )}

      {loadError ? (
        <p className="error" role="alert">
          Couldn't load your draft. Is the backend running?
        </p>
      ) : source === null ? (
        <p className="resume-muted">Loading your draft…</p>
      ) : (
        <div className="typst-workspace">
          <section className="typst-pane" aria-label="Source">
            <TypstSourceEditor value={source} onChange={edit} diagnostics={diagnostics} />
            {errors.length > 0 && (
              <ul className="typst-problems" aria-label="Problems">
                {errors.slice(0, PROBLEMS_SHOWN).map((d, i) => (
                  <li key={i}>
                    <span className="typst-problem-at">Line {d.line + 1}</span> {d.message}
                  </li>
                ))}
                {errors.length > PROBLEMS_SHOWN && (
                  <li className="typst-problems-more">
                    {errors.length - PROBLEMS_SHOWN} more, often caused by the first one
                  </li>
                )}
              </ul>
            )}
          </section>
          <section className="typst-pane typst-preview" aria-label="Preview" aria-busy={compiling}>
            {engineError ? (
              <p className="error" role="alert">
                {engineError}
              </p>
            ) : !svg ? (
              <p className="resume-muted typst-preview-note">
                {engine ? 'Compiling…' : 'Loading the Typst compiler (about 11 MB, once)…'}
              </p>
            ) : (
              <div className={`typst-pages${errors.length ? ' stale' : ''}`}>
                <SvgPreview svg={svg} label="Preview of your resume" />
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

/** Asks for a note to tell this version apart in the list, e.g. "Fall 2026" or "For Google". */
function NameVersion({ onSave, onClose }: { onSave: (note: string) => void; onClose: () => void }) {
  const titleId = useId()
  const [note, setNote] = useState('')
  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(e) => {
          e.preventDefault()
          onSave(note)
        }}
      >
        <h2 id={titleId}>Save as a new version</h2>
        <p className="resume-muted">
          The PDF becomes the resume fit analysis and interviews use. Earlier versions stay in the list.
        </p>
        <label className="typst-note-field">
          Note (optional)
          <input
            autoFocus
            value={note}
            maxLength={MAX_NOTE}
            placeholder={`e.g. Fall 2026, For Google (default: ${DEFAULT_NOTE})`}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-filled">
            Save version
          </button>
        </div>
      </form>
    </div>
  )
}
