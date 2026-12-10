import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../../test/account'
import ResumeEditor from './ResumeEditor'
import { inertSvg } from './inertSvg'
import { plainWords } from './plainWords'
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
let uploads: { file: File; note: string; typst: string | null }[]
let instructions: { source: string; instruction: string }[]
let editReply: () => Response

const edited = (source: string) => () =>
  new Response(JSON.stringify({ source, changes: [{ before: '#let name = "Your Name"', after: '#let name = "Nancy"' }], left_today: 19 }))

const UPLOADED = {
  id: 9, source: 'upload', note: 'Made in the editor', file_name: 'resume.pdf', chars: 120,
  created_at: '2026-12-09T00:00:00Z', pdf_version_id: 9, text: 'Demo User', truncated: false,
}

function mockApi() {
  saved = []
  uploads = []
  instructions = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/resume/source' && init?.method === 'PUT') {
      const { source } = JSON.parse(String(init.body))
      saved.push(source)
      return new Response(JSON.stringify({ source, updated_at: '2026-12-09T00:00:00Z' }))
    }
    if (url === '/api/resume/source') return new Response(JSON.stringify({ source: stored, updated_at: null }))
    if (url === '/api/resume/upload') {
      const form = init?.body as FormData
      uploads.push({ file: form.get('file') as File, note: String(form.get('note')), typst: form.get('typst_source') as string | null })
      return new Response(JSON.stringify(UPLOADED), { status: 201 })
    }
    if (url === '/api/resume/chat') return new Response(JSON.stringify({ messages: [], left_today: 20, daily_limit: 20 }))
    if (url === '/api/resume/editor/edit') {
      instructions.push(JSON.parse(String(init?.body)))
      return editReply()
    }
    throw new Error(`unmocked ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
}

const preview = () => screen.queryByRole('img', { name: 'Preview of your resume' })

/** Tells the AI editor what to change. */
async function instruct(text = 'Change my name to Nancy') {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Instruction for the editor' }), text)
  await userEvent.click(screen.getByRole('button', { name: 'Make change' }))
}

const log = () => within(screen.getByRole('list', { name: 'Your changes' }))

beforeEach(() => {
  stored = ''
  engine.compile.mockReset().mockImplementation(async (source) => ok(source))
  engine.renderSvg.mockReset().mockImplementation(async (vector) => `<svg data-src="${new TextDecoder().decode(vector).length}"></svg>`)
  loadEngine.mockClear()
  mockApi()
  editReply = edited('= Changed draft')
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
  it('starts a new draft from the profile, shows its preview and the AI editor, and no code', async () => {
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    const [source, format] = engine.compile.mock.calls[0]
    expect(format).toBe('vector')
    expect(source).toContain('#let name = "Demo User"')
    expect(screen.getByRole('region', { name: 'AI editor' })).toBeInTheDocument()
    expect(await screen.findByText('20 of 20 left today')).toBeInTheDocument()
    expect(document.querySelector('.cm-editor')).toBeNull() // the Typst source is never shown
    expect(saved).toEqual([]) // nothing saved until a change is accepted
  })

  it('opens the saved draft', async () => {
    stored = '= Saved draft'
    renderEditor()
    await waitFor(() => expect(engine.compile).toHaveBeenCalledWith('= Saved draft', 'vector'))
  })

  it('carries out an instruction as a proposal, then accepts it and saves', async () => {
    stored = '#let name = "Your Name"'
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())

    await instruct()
    expect(await screen.findByText('Proposed change')).toBeInTheDocument()
    const changes = screen.getByRole('list', { name: 'Changes' })
    expect(changes).toHaveTextContent('Your Name → Nancy') // the words, not the Typst
    expect(instructions).toEqual([{ source: '#let name = "Your Name"', instruction: 'Change my name to Nancy' }])
    expect(log().getByText('Proposed')).toBeInTheDocument()
    expect(screen.getByText('19 of 20 left today')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Preview with the proposed change' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled() // decide first
    expect(saved).toEqual([])

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(screen.queryByText('Proposed change')).not.toBeInTheDocument()
    expect(log().getByText('Accepted')).toBeInTheDocument()
    await waitFor(() => expect(engine.compile).toHaveBeenLastCalledWith('= Changed draft', 'vector'))
    await waitFor(() => expect(saved).toEqual(['= Changed draft']), { timeout: 2000 })
  })

  it('undoes the last accepted change', async () => {
    stored = '= Before'
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    await instruct()
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }))

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(engine.compile).toHaveBeenLastCalledWith('= Before', 'vector'))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    await waitFor(() => expect(saved.at(-1)).toBe('= Before'), { timeout: 2000 })
  })

  it('leaves the draft alone when a proposal is rejected', async () => {
    stored = '= Before'
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    await instruct()
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    expect(screen.queryByText('Proposed change')).not.toBeInTheDocument()
    expect(log().getByText('Rejected')).toBeInTheDocument()
    expect(preview()).not.toBeNull()
    expect(saved).toEqual([])
  })

  it("doesn't propose a change that won't compile", async () => {
    stored = '= Before'
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    engine.compile.mockImplementation(async (source) => (source === '= Changed draft' ? broken([problem(0, 'oops')]) : ok(source)))
    await instruct()
    expect(await screen.findByRole('alert')).toHaveTextContent("would break the resume's layout")
    expect(log().getByText('Change my name to Nancy')).toBeInTheDocument()
    expect(screen.queryByText('Proposed change')).not.toBeInTheDocument()
  })

  it("says when the editor can't make a change", async () => {
    editReply = () =>
      new Response(JSON.stringify({ detail: { message: "The editor couldn't make that change. Try saying it another way.", code: 'cant_apply' } }), { status: 422 })
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    await instruct()
    expect(await screen.findByRole('alert')).toHaveTextContent("The editor couldn't make that change.")
    expect(screen.queryByText('Proposed change')).not.toBeInTheDocument()
  })

  it('replaces an undecided proposal with the next instruction', async () => {
    renderEditor()
    await waitFor(() => expect(preview()).not.toBeNull())
    await instruct('Change my name to Nancy')
    await screen.findByText('Proposed change')
    await instruct('Change it to Ann')
    await waitFor(() => expect(log().getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Change my name to NancyRejected',
      'Change it to AnnProposed',
    ]))
  })

  it('says so when the compiler cannot load', async () => {
    loadEngine.mockRejectedValueOnce(new Error('wasm blocked'))
    renderEditor()
    expect(await screen.findByText("Couldn't load the Typst compiler: Error: wasm blocked")).toBeInTheDocument()
  })

  it('saves straight away when going back', async () => {
    const onClose = vi.fn()
    renderEditor({ onClose })
    await waitFor(() => expect(preview()).not.toBeNull())
    await instruct()
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back to Resume Studio' }))
    expect(saved).toEqual(['= Changed draft'])
    expect(onClose).toHaveBeenCalled()
  })

  it('downloads the draft as a PDF', async () => {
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
    expect(uploads[0].file.type).toBe('application/pdf')
    expect(uploads[0].typst).toContain('#let name = "Demo User"') // kept, so it can be edited again
    expect(await screen.findByText(/^Version saved/)).toHaveTextContent('Version saved · For Google')
  })

  it('names the version for the editor when no note is given, and Cancel saves nothing', async () => {
    renderEditor()
    const save = await screen.findByRole('button', { name: 'Save as version' })
    await waitFor(() => expect(save).toBeEnabled())

    await userEvent.click(save)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(uploads).toHaveLength(0)

    await userEvent.click(save)
    await userEvent.click(screen.getByRole('button', { name: 'Save version' }))
    await waitFor(() => expect(uploads).toHaveLength(1))
    expect(uploads[0].note).toBe('Made in the editor')
  })
})

describe('plainWords', () => {
  it('shows the words of a change without the Typst around them', () => {
    expect(plainWords('#let name = "Alex \\"AJ\\" Doe"')).toBe('Alex "AJ" Doe')
    expect(plainWords('- Built *fast* _APIs_')).toBe('Built fast APIs')
    expect(plainWords('= Experience')).toBe('Experience')
  })
})
