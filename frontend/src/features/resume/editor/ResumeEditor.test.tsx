import { EditorView } from '@codemirror/view'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../../test/account'
import ResumeEditor from './ResumeEditor'
import { inertSvg } from './inertSvg'
import type { CompileFormat, CompileResponse, Diagnostic } from './typstProtocol'

// The real compiler is wasm in a worker, which jsdom can't run: a fake stands in.
const engine = {
  compile: vi.fn<(source: string, format: CompileFormat) => Promise<CompileResponse>>(),
  renderSvg: vi.fn<(vector: Uint8Array) => Promise<string>>(),
}
const loadEngine = vi.fn(async () => engine)
vi.mock('./typstEngine', () => ({ loadTypstEngine: () => loadEngine() }))

const ok = (source: string): CompileResponse => ({ id: 1, artifact: new TextEncoder().encode(source), diagnostics: [] })
const broken = (diagnostics: Diagnostic[]): CompileResponse => ({ id: 1, artifact: null, diagnostics })
const problem = (line: number, message: string): Diagnostic => ({ severity: 'error', message, line, column: 0, endLine: line, endColumn: 1 })

let saved: string[]
let stored: string
let uploads: { file: File; note: string }[]

const UPLOADED = {
  id: 9, source: 'upload', note: 'Made in the editor', file_name: 'resume.pdf', chars: 120,
  created_at: '2026-12-09T00:00:00Z', pdf_version_id: 9, text: 'Demo User', truncated: false,
}

function mockApi() {
  saved = []
  uploads = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/resume/source' && init?.method === 'PUT') {
      const { source } = JSON.parse(String(init.body))
      saved.push(source)
      return new Response(JSON.stringify({ source, updated_at: '2026-12-09T00:00:00Z' }))
    }
    if (url === '/api/resume/source') return new Response(JSON.stringify({ source: stored, updated_at: null }))
    if (url === '/api/resume/upload') {
      const form = init?.body as FormData
      uploads.push({ file: form.get('file') as File, note: String(form.get('note')) })
      return new Response(JSON.stringify(UPLOADED), { status: 201 })
    }
    throw new Error(`unmocked ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
}

/** Types into the CodeMirror editor as a user would (replacing everything). */
function typeSource(text: string) {
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }))
}

beforeEach(() => {
  stored = ''
  engine.compile.mockReset().mockImplementation(async (source) => ok(source))
  engine.renderSvg.mockReset().mockImplementation(async (vector) => `<svg data-src="${new TextDecoder().decode(vector).length}"></svg>`)
  loadEngine.mockClear()
  mockApi()
  URL.createObjectURL = vi.fn(() => 'blob:pdf') // jsdom has none; the download uses one
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function renderEditor(props: Partial<Parameters<typeof ResumeEditor>[0]> = {}) {
  const onSavedVersion = vi.fn(async () => {})
  render(<ResumeEditor onClose={() => {}} onSavedVersion={onSavedVersion} {...props} />, { wrapper: account() })
  return { onSavedVersion }
}

describe('inertSvg', () => {
  it('keeps the drawing and drops anything that could run', () => {
    const svg = inertSvg('<svg onload="alert(1)"><script>alert(2)</script><path d="M0 0" onclick="x()"/><text>Hi</text></svg>')
    const box = document.createElement('div')
    box.append(svg)
    expect(box.innerHTML).toBe('<svg><path d="M0 0"></path><text>Hi</text></svg>')
  })
})

describe('ResumeEditor', () => {
  it('starts a new draft from the profile and shows its preview', async () => {
    renderEditor()

    await waitFor(() => expect(screen.queryByRole('img', { name: 'Preview of your resume' })).not.toBeNull())
    const [source, format] = engine.compile.mock.calls[0]
    expect(format).toBe('vector')
    expect(source).toContain('#let name = "Demo User"')
    expect(screen.getByLabelText('Resume source (Typst)')).toHaveTextContent('#let name = "Demo User"')
    expect(saved).toEqual([]) // nothing saved until the student types
  })

  it('opens the saved draft', async () => {
    stored = '= Saved draft'
    renderEditor()
    await waitFor(() => expect(engine.compile).toHaveBeenCalledWith('= Saved draft', 'vector'))
  })

  it('recompiles as you type and saves the draft a moment later', async () => {
    renderEditor()
    await waitFor(() => expect(engine.compile).toHaveBeenCalled())

    typeSource('= Edited')
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes')
    await waitFor(() => expect(engine.compile).toHaveBeenLastCalledWith('= Edited', 'vector'))
    await waitFor(() => expect(saved).toEqual(['= Edited']), { timeout: 2000 })
    expect(screen.getByRole('status')).toHaveTextContent('Draft saved')
  })

  it('lists problems, keeps the last good preview dimmed, and caps the list', async () => {
    renderEditor()
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Preview of your resume' })).not.toBeNull())

    engine.compile.mockResolvedValue(broken([1, 2, 3, 4, 5, 6, 7].map((n) => problem(n - 1, `problem ${n}`))))
    typeSource('#let x = (')
    const problems = await screen.findByRole('list', { name: 'Problems' })
    expect(within(problems).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Line 1 problem 1',
      'Line 2 problem 2',
      'Line 3 problem 3',
      'Line 4 problem 4',
      'Line 5 problem 5',
      '2 more, often caused by the first one',
    ])
    expect(document.querySelector('.typst-pages')).toHaveClass('stale')
    const preview = screen.getByRole('img', { name: 'Preview of your resume' })
    const lastGood = engine.compile.mock.calls[0][0].length // the length the fake renderer drew
    expect(preview.shadowRoot?.querySelector('svg')).toHaveAttribute('data-src', String(lastGood))
  })

  it('says so when the compiler cannot load', async () => {
    loadEngine.mockRejectedValueOnce(new Error('wasm blocked'))
    renderEditor()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the Typst compiler: Error: wasm blocked")
  })

  it('saves straight away when going back', async () => {
    const onClose = vi.fn()
    renderEditor({ onClose })
    await waitFor(() => expect(engine.compile).toHaveBeenCalled())

    typeSource('= Leaving now')
    await userEvent.click(screen.getByRole('button', { name: 'Back to Resume Studio' }))
    expect(saved).toEqual(['= Leaving now'])
    expect(onClose).toHaveBeenCalled()
  })

  it('downloads the source as a PDF', async () => {
    const clicks: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download)
    })
    renderEditor()
    const download = await screen.findByRole('button', { name: 'Download PDF' })
    await waitFor(() => expect(download).toBeEnabled())

    await userEvent.click(download)
    await waitFor(() => expect(clicks).toEqual(['resume.pdf']))
    expect(engine.compile).toHaveBeenLastCalledWith(expect.stringContaining('Demo User'), 'pdf')
  })

  it('saves the PDF as a new resume version, with the note the student gives', async () => {
    const { onSavedVersion } = renderEditor()
    const save = await screen.findByRole('button', { name: 'Save as version' })
    await waitFor(() => expect(save).toBeEnabled())

    await userEvent.click(save)
    const dialog = screen.getByRole('dialog', { name: 'Save as a new version' })
    await userEvent.type(within(dialog).getByLabelText('Note (optional)'), ' For Google ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save version' }))

    await waitFor(() => expect(onSavedVersion).toHaveBeenCalledWith(UPLOADED))
    expect(uploads).toHaveLength(1)
    expect(uploads[0].note).toBe('For Google')
    expect(uploads[0].file.name).toBe('resume.pdf')
    expect(uploads[0].file.type).toBe('application/pdf')
    expect(await screen.findByText(/^Version saved/)).toHaveTextContent('Version saved · For Google')
    await waitFor(() => expect(screen.queryByText(/^Version saved/)).not.toBeInTheDocument(), { timeout: 6000 }) // after 5 s
  }, 10_000) // waits out the 5 s banner

  it('names the version for the editor when no note is given, and Cancel saves nothing', async () => {
    renderEditor()
    const save = await screen.findByRole('button', { name: 'Save as version' })
    await waitFor(() => expect(save).toBeEnabled())

    await userEvent.click(save)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(uploads).toHaveLength(0)

    await userEvent.click(save)
    await userEvent.click(screen.getByRole('button', { name: 'Save version' }))
    await waitFor(() => expect(uploads).toHaveLength(1))
    expect(uploads[0].note).toBe('Made in the editor')
    expect(await screen.findByText(/^Version saved/)).toHaveTextContent('Version saved · Made in the editor')
  })

  it('needs the problems fixed before making a PDF', async () => {
    renderEditor()
    await waitFor(() => expect(engine.compile).toHaveBeenCalled())
    engine.compile.mockResolvedValue(broken([problem(0, 'unclosed delimiter')]))
    typeSource('#let x = (')
    await screen.findByRole('list', { name: 'Problems' })
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save as version' })).toBeDisabled()
  })
})
