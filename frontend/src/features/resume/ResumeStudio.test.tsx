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

/** A fake /api/resume that keeps its versions; the newest is the resume in use. */
function mockApi(initial: ResumeVersion[]) {
  let versions = [...initial] // newest first
  let nextId = 100
  const info = (v: ResumeVersion) => ({ id: v.id, source: v.source, note: v.note, file_name: v.file_name, chars: v.chars, created_at: v.created_at, pdf_version_id: v.pdf_version_id })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/resume/versions' && method === 'GET') {
      return new Response(JSON.stringify({ current_id: versions[0]?.id ?? null, versions: versions.map(info) }), { status: 200 })
    }
    if (url === '/api/resume/versions' && method === 'POST') {
      const { text, note } = JSON.parse(String(init?.body))
      const created = version((nextId += 1), text, { source: 'edit', note, created_at: '2026-12-09T15:00:00Z' })
      versions = [created, ...versions]
      return new Response(JSON.stringify(created), { status: 201 })
    }
    if (url === '/api/resume/upload') {
      const file = (init!.body as FormData).get('file') as File
      const created = version((nextId += 1), `Text of ${file.name}`, { file_name: file.name, created_at: '2026-12-09T17:00:00Z' })
      created.pdf_version_id = file.name.endsWith('.pdf') ? created.id : null
      versions = [created, ...versions]
      return new Response(JSON.stringify({ ...created, truncated: false }), { status: 201 })
    }
    const restore = url.match(/^\/api\/resume\/versions\/(\d+)\/restore$/)
    if (restore) {
      const old = versions.find((v) => v.id === Number(restore[1]))!
      const created = version((nextId += 1), old.text, { source: 'restore', created_at: '2026-12-09T16:00:00Z' })
      versions = [created, ...versions]
      return new Response(JSON.stringify(created), { status: 201 })
    }
    if (url === '/api/resume/source') return new Response(JSON.stringify({ source: '= Draft', updated_at: null }), { status: 200 })
    if (url === '/api/resume/chat') return new Response(JSON.stringify({ messages: [], left_today: 20, daily_limit: 20 }), { status: 200 })
    const one = url.match(/^\/api\/resume\/versions\/(\d+)$/)
    if (one) return new Response(JSON.stringify(versions.find((v) => v.id === Number(one[1]))), { status: 200 })
    throw new Error(`unmocked route: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const versionsList = () => within(within(screen.getByRole('complementary', { name: 'Versions' })).getByRole('list')).getAllByRole('button')

/** Opens the text tab (the studio opens on the PDF) and gives its editor. */
async function openText() {
  await userEvent.click(await screen.findByRole('button', { name: 'Text the AI reads' }))
  return screen.getByRole('textbox', { name: 'Resume text' })
}

describe('ResumeStudio', () => {
  it('opens the Typst editor and comes back', async () => {
    mockApi([version(1, 'First')])
    render(<ResumeStudio />, { wrapper: account() })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit online' }))
    expect(await screen.findByRole('heading', { name: 'Resume editor' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Resume source (Typst)')).toHaveTextContent('= Draft')
    expect(await screen.findByRole('img', { name: 'Preview of your resume' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to Resume Studio' }))
    expect(await screen.findByRole('heading', { name: 'Resume Studio' })).toBeInTheDocument()
  })

  it('opens on the resume in use, with its versions', async () => {
    mockApi([version(2, 'Second'), version(1, 'First', { file_name: 'old.pdf' })])
    render(<ResumeStudio />, { wrapper: account() })

    expect(await openText()).toHaveValue('Second')
    expect(versionsList().map((b) => b.textContent)).toEqual([
      expect.stringContaining('Uploaded resume.pdfIn use'),
      expect.stringContaining('Uploaded old.pdf'),
    ])
    expect(screen.getByRole('button', { name: 'Save version' })).toBeDisabled() // nothing changed
  })

  it('saves an edit as a new version, with its note, and refreshes the profile', async () => {
    const fetchMock = mockApi([version(1, 'Python')])
    const reloadProfile = vi.fn(async () => {})
    render(<ResumeStudio />, { wrapper: account({ reloadProfile }) })

    const text = await openText()
    await userEvent.type(text, ', Go')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: 'Note for this version' }), 'Tailored for Stripe')
    await userEvent.click(screen.getByRole('button', { name: 'Save version' }))

    await waitFor(() => expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument())
    const post = fetchMock.mock.calls.find(([url, init]) => url === '/api/resume/versions' && init?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ text: 'Python, Go', note: 'Tailored for Stripe' })
    expect(versionsList()[0]).toHaveTextContent('EditedIn use')
    expect(versionsList()[0]).toHaveTextContent('Tailored for Stripe')
    expect(reloadProfile).toHaveBeenCalled()
  })

  it('discards an edit', async () => {
    mockApi([version(1, 'Python')])
    render(<ResumeStudio />, { wrapper: account() })
    const text = await openText()
    await userEvent.type(text, '!!')
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(text).toHaveValue('Python')
  })

  it('compares an earlier version with the resume in use, and restores it after asking', async () => {
    mockApi([version(2, 'Name\nPython, Go'), version(1, 'Name\nPython')])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })

    await userEvent.click(versionsList()[1])
    await userEvent.click(await screen.findByRole('button', { name: 'Compare with current' }))
    const changes = await screen.findByRole('list', { name: 'Changes since this version' })
    expect(within(changes).getAllByRole('listitem').map((li) => li.className)).toEqual(['same', 'removed', 'added'])
    expect(screen.getByText(/From this version to the resume in use/)).toHaveTextContent('+1 −1 lines')

    await userEvent.click(screen.getByRole('button', { name: 'Text' }))
    expect(screen.getByText((_, el) => el?.tagName === 'PRE' && el.textContent === 'Name\nPython')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Restore this version?' })).getByRole('button', { name: 'Restore' }))
    expect(await openText()).toHaveValue('Name\nPython')
    expect(versionsList()[0]).toHaveTextContent('RestoredIn use')
  })

  it('has nothing to compare or restore for the version in use', async () => {
    mockApi([version(1, 'Only one')])
    render(<ResumeStudio />, { wrapper: account() })
    await screen.findByRole('button', { name: 'Upload new version' })
    await userEvent.click(versionsList()[0])
    expect(await screen.findByRole('button', { name: 'Text' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Compare with current' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore this version' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to your resume' }))
    expect(screen.getByRole('region', { name: 'Your resume' })).toBeInTheDocument()
  })

  it('starts empty without a resume', async () => {
    mockApi([])
    render(<ResumeStudio />, { wrapper: account() })
    expect(await openText()).toHaveValue('')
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

  it('shows the PDF of the resume in use, and its text on the other tab', async () => {
    mockApi([version(3, 'PDF text', { pdf_version_id: 3, file_name: 'alex.pdf' })])
    render(<ResumeStudio />, { wrapper: account() })
    const pdf = await screen.findByTitle('Uploaded alex.pdf (PDF)')
    expect(pdf).toHaveAttribute('src', '/api/resume/versions/3/pdf#view=FitH&navpanes=0')
    expect(screen.getByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Text the AI reads' }))
    expect(screen.getByRole('textbox', { name: 'Resume text' })).toHaveValue('PDF text')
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
    expect(await screen.findByText(/came from a Word file, which browsers can't show/)).toBeInTheDocument()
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
    expect(versionsList()[1]).toHaveTextContent('Text only')
    expect(versionsList()[0]).toHaveTextContent('PDF')

    await userEvent.click(versionsList()[1])
    expect(await screen.findByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/saved before files were kept, so only its text is here/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Text' })).toBeInTheDocument()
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
