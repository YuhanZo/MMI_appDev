import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../test/account'
import type { ResumeVersion } from '../../types'
import ResumeStudio from './ResumeStudio'

afterEach(() => vi.unstubAllGlobals())

// The editor's compiler is wasm, which jsdom can't run.
vi.mock('./editor/typstEngine', () => ({
  loadTypstEngine: async () => ({
    compile: async () => ({ id: 1, artifact: new Uint8Array([1]), diagnostics: [] }),
    renderSvg: async () => '<svg></svg>',
  }),
}))

const version = (id: number, text: string, over: Partial<ResumeVersion> = {}): ResumeVersion => ({
  id,
  source: 'upload',
  note: '',
  file_name: 'resume.pdf',
  chars: text.length,
  created_at: `2026-12-0${id}T12:00:00Z`,
  pdf_version_id: null,
  text,
  ...over,
})

/** A fake /api/resume that keeps its versions; a new one, or one used again, is in use. */
function mockApi(initial: ResumeVersion[]) {
  let versions = [...initial] // newest first
  let currentId: number | null = versions[0]?.id ?? null
  let draft = '= Draft'
  let nextId = 100
  const info = (v: ResumeVersion) => ({ id: v.id, source: v.source, note: v.note, file_name: v.file_name, chars: v.chars, created_at: v.created_at, pdf_version_id: v.pdf_version_id, editable: Boolean(v.typst_source) })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/resume/versions' && method === 'GET') {
      return new Response(JSON.stringify({ current_id: currentId, versions: versions.map(info) }), { status: 200 })
    }
    if (url === '/api/resume/versions' && method === 'POST') {
      const { text, note } = JSON.parse(String(init?.body))
      const created = version((nextId += 1), text, { source: 'edit', note, created_at: '2026-12-09T15:00:00Z' })
      versions = [created, ...versions]
      currentId = created.id
      return new Response(JSON.stringify(created), { status: 201 })
    }
    if (url === '/api/resume/upload') {
      const file = (init!.body as FormData).get('file') as File
      const created = version((nextId += 1), `Text of ${file.name}`, { file_name: file.name, created_at: '2026-12-09T17:00:00Z' })
      created.pdf_version_id = file.name.endsWith('.pdf') ? created.id : null
      versions = [created, ...versions]
      currentId = created.id
      return new Response(JSON.stringify({ ...created, truncated: false }), { status: 201 })
    }
    const restore = url.match(/^\/api\/resume\/versions\/(\d+)\/restore$/)
    if (restore) {
      const used = versions.find((v) => v.id === Number(restore[1]))!
      currentId = used.id // nothing copied
      return new Response(JSON.stringify(used), { status: 200 })
    }
    if (url === '/api/resume/source' && method === 'PUT') {
      draft = JSON.parse(String(init?.body)).source
      return new Response(JSON.stringify({ source: draft, updated_at: '2026-12-09T00:00:00Z' }), { status: 200 })
    }
    if (url === '/api/resume/source') return new Response(JSON.stringify({ source: draft, updated_at: null }), { status: 200 })
    if (url === '/api/resume/chat') return new Response(JSON.stringify({ messages: [], left_today: 20, daily_limit: 20 }), { status: 200 })
    const one = url.match(/^\/api\/resume\/versions\/(\d+)$/)
    if (one && method === 'DELETE') {
      versions = versions.filter((v) => v.id !== Number(one[1]))
      return new Response(null, { status: 204 })
    }
    if (one) return new Response(JSON.stringify(versions.find((v) => v.id === Number(one[1]))), { status: 200 })
    throw new Error(`unmocked route: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const versionsList = () => within(within(screen.getByRole('complementary', { name: 'Versions' })).getByRole('list')).getAllByRole('button')

describe('ResumeStudio', () => {
  it('opens the Typst editor and comes back', async () => {
    mockApi([version(1, 'First')])
    render(<ResumeStudio />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit online' }))
    expect(await screen.findByRole('heading', { name: 'Resume editor' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'AI editor' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Preview of your resume' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to Resume Studio' }))
    expect(await screen.findByRole('heading', { name: 'Resume Studio' })).toBeInTheDocument()
  })

  it('opens on the resume in use, as its PDF only, with its versions', async () => {
    mockApi([version(2, 'Second', { pdf_version_id: 2 }), version(1, 'First', { file_name: 'old.pdf' })])
    render(<ResumeStudio />, { wrapper: account() })

    expect(await screen.findByTitle('Uploaded resume.pdf (PDF)')).toHaveAttribute('src', '/api/resume/versions/2/pdf#view=FitH&navpanes=0')
    expect(versionsList().map((b) => b.textContent)).toEqual([
      expect.stringContaining('Uploaded resume.pdfIn use'),
      expect.stringContaining('Uploaded old.pdf'),
    ])
    // The text the AI reads isn't shown or edited here.
    expect(screen.queryByRole('button', { name: 'Text the AI reads' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })



  it('compares an earlier version with the resume in use, and uses it again after asking', async () => {
    mockApi([version(2, 'Name\nPython, Go'), version(1, 'Name\nPython', { file_name: 'fall26.pdf', note: 'Fall 2026' })])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })

    await userEvent.click(versionsList()[1])
    await userEvent.click(await screen.findByRole('button', { name: 'Compare with current' }))
    const changes = await screen.findByRole('list', { name: 'Changes since this version' })
    expect(within(changes).getAllByRole('listitem').map((li) => li.className)).toEqual(['same', 'removed', 'added'])
    expect(screen.getByText(/From this version to the resume in use/)).toHaveTextContent('+1 −1 lines')

    expect(screen.queryByRole('button', { name: 'Text' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Use this version' }))
    const dialog = screen.getByRole('dialog', { name: 'Use this version?' })
    expect(dialog).toHaveTextContent('Uploaded fall26.pdf from')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this version' }))
    // The same two versions; In use moved to the earlier one, which keeps its name and note
    // and now comes first.
    await waitFor(() => expect(versionsList()[0]).toHaveTextContent('Uploaded fall26.pdfIn useFall 2026'))
    expect(versionsList()).toHaveLength(2)
    expect(versionsList()[1]).not.toHaveTextContent('In use')
    expect(screen.getByRole('region', { name: 'Your resume' })).toBeInTheDocument()
  })

  it('opens a version made in the editor in the editor again, after asking', async () => {
    const fetchMock = mockApi([version(2, 'Now'), version(1, 'Made in the editor', { typst_source: '= For Google' })])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })

    await userEvent.click(versionsList()[0])
    expect(await screen.findByRole('button', { name: 'PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument() // no source kept
    await userEvent.click(screen.getByRole('button', { name: 'Back to your resume' }))

    await userEvent.click(versionsList()[1])
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Open this version in the editor?' })).getByRole('button', { name: 'Cancel' }))
    expect(fetchMock.mock.calls.some(([url, init]) => url === '/api/resume/source' && init?.method === 'PUT')).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await userEvent.click(screen.getByRole('button', { name: 'Open in editor' }))
    expect(await screen.findByRole('heading', { name: 'Resume editor' })).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([url, init]) => url === '/api/resume/source' && init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ source: '= For Google' })
  })

  it('deletes an earlier version after asking', async () => {
    const fetchMock = mockApi([version(2, 'Now'), version(1, 'Before', { file_name: 'old.pdf' })])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })

    await userEvent.click(versionsList()[1])
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this version?' })
    expect(dialog).toHaveTextContent('Uploaded old.pdf from')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete this version?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(versionsList()).toHaveLength(1))
    expect(fetchMock).toHaveBeenCalledWith('/api/resume/versions/1', expect.objectContaining({ method: 'DELETE' }))
    expect(screen.getByRole('region', { name: 'Your resume' })).toBeInTheDocument()
  })

  it('has nothing to compare or switch to for the version in use', async () => {
    mockApi([version(1, 'Only one')])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })
    await userEvent.click(versionsList()[0])
    expect(await screen.findByRole('button', { name: 'PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Compare with current' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use this version' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument() // it can't be deleted
    await userEvent.click(screen.getByRole('button', { name: 'Back to your resume' }))
    expect(screen.getByRole('region', { name: 'Your resume' })).toBeInTheDocument()
  })

  it('starts empty without a resume', async () => {
    mockApi([])
    render(<ResumeStudio />, { wrapper: account() })
    expect(await screen.findByText('No resume yet. Upload a PDF, or make one with Edit online.')).toBeInTheDocument()
    expect(screen.getByText('Each resume you upload or save shows up here.')).toBeInTheDocument()
  })

  it('asks to sign in when signed out, and loads nothing', async () => {
    const fetchMock = mockApi([])
    const requireSignIn = vi.fn(async () => false)
    render(<ResumeStudio />, { wrapper: account({ user: null, requireSignIn }) })
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(requireSignIn).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('only takes PDFs for upload', async () => {
    mockApi([version(1, 'Old')])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })
    expect(screen.getByLabelText('Resume file to upload')).toHaveAttribute('accept', '.pdf,application/pdf')
  })

  it('says an edited version still shows the PDF from before its edits', async () => {
    mockApi([version(4, 'Edited text', { source: 'edit', pdf_version_id: 3 }), version(3, 'PDF text', { pdf_version_id: 3 })])
    render(<ResumeStudio />, { wrapper: account() })
    expect(await screen.findByText(/This PDF is from before the text was edited/)).toBeInTheDocument()
    expect(screen.getByTitle('Edited (PDF)')).toHaveAttribute('src', '/api/resume/versions/3/pdf#view=FitH&navpanes=0')
  })

  it('explains why a Word resume has no PDF', async () => {
    mockApi([version(1, 'Word text', { file_name: 'cv.docx' })])
    render(<ResumeStudio />, { wrapper: account() })
    expect(await screen.findByText(/This version came from a Word file/)).toBeInTheDocument()
  })

  it('uploads a new version and shows its PDF', async () => {
    const fetchMock = mockApi([version(1, 'Old')])
    const reloadProfile = vi.fn(async () => {})
    render(<ResumeStudio />, { wrapper: account({ reloadProfile }) })
    await screen.findByRole('button', { name: 'Upload new version' })

    await userEvent.upload(screen.getByLabelText('Resume file to upload'), new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }))
    expect(await screen.findByTitle('Uploaded new.pdf (PDF)')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/resume/upload')).toBe(true)
    expect(versionsList()[0]).toHaveTextContent('Uploaded new.pdfIn use')
    expect(reloadProfile).toHaveBeenCalled()
  })

  it('opens every version the same way, saying why one has no PDF', async () => {
    mockApi([version(2, 'Now', { pdf_version_id: 2, file_name: 'now.pdf' }), version(1, 'Before', { file_name: '' })])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })
    expect(versionsList()[1]).toHaveTextContent('Earlier resume')
    expect(versionsList()[1]).toHaveTextContent('No PDF')
    expect(versionsList()[0]).toHaveTextContent('PDF')

    await userEvent.click(versionsList()[1])
    expect(await screen.findByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/saved before files were kept/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Compare with current' })).toBeInTheDocument()
  })

  it('switches the side panel to the AI Mentor', async () => {
    mockApi([version(1, 'My resume')])
    render(<ResumeStudio />, { wrapper: account() })
    const mentor = await screen.findByRole('button', { name: 'AI Mentor' })
    expect(mentor).toHaveAttribute('title', expect.stringContaining("It won't invent anything"))
    await userEvent.click(mentor)
    expect(await screen.findByRole('complementary', { name: 'AI Mentor' })).toBeInTheDocument()
    expect(await screen.findByText('20 of 20 left today')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Versions' }))
    expect(versionsList()).toHaveLength(1)
  })
})
