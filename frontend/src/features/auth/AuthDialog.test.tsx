import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AuthDialog from './AuthDialog'
import AuthProvider from './AuthProvider'

/** fetch for the auth endpoints: `/me` says signed out; `replies` answers the others. */
function mockAuthApi(replies: Record<string, { status: number; body: unknown }>) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const reply = url === '/api/auth/me' ? { status: 401, body: { detail: { code: 'not_signed_in' } } } : replies[url]
    if (!reply) throw new Error(`unmocked route: ${url}`)
    return {
      ok: reply.status < 400,
      status: reply.status,
      statusText: String(reply.status),
      json: async () => reply.body,
    } as Response
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderDialog(onClose = vi.fn()) {
  render(
    <AuthProvider>
      <AuthDialog onClose={onClose} />
    </AuthProvider>,
  )
  return onClose
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthDialog', () => {
  it('shows the server message when sign-in fails, and stays open', async () => {
    mockAuthApi({
      '/api/auth/login': {
        status: 401,
        body: { detail: { message: 'Incorrect username or password.', code: 'invalid_credentials' } },
      },
    })
    const user = userEvent.setup()
    const onClose = renderDialog()

    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'wrong password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect username or password.')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('closes once signed in', async () => {
    mockAuthApi({ '/api/auth/login': { status: 200, body: { id: 1, username: 'alice' } } })
    const user = userEvent.setup()
    const onClose = renderDialog()

    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('checks the password length before creating an account', async () => {
    const fetchMock = mockAuthApi({})
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Passwords are at least 8 characters.')
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/register', expect.anything())
  })

  it('sends the optional name when creating an account', async () => {
    const fetchMock = mockAuthApi({
      '/api/auth/register': { status: 201, body: { id: 1, username: 'alice', name: 'Alice Smith' } },
    })
    const user = userEvent.setup()
    const onClose = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.type(screen.getByLabelText('Your name (optional)'), ' Alice Smith ')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await vi.waitFor(() => expect(onClose).toHaveBeenCalledWith(true))
    const [, init] = fetchMock.mock.calls.find(([url]) => url === '/api/auth/register')!
    expect(JSON.parse(String(init?.body))).toEqual({ username: 'alice', password: 'correct horse', name: 'Alice Smith' })
  })

  it('tells you the username is shown in the community', async () => {
    mockAuthApi({})
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByText(/shown on your community posts unless you post anonymously/)).toBeInTheDocument()
  })

  it('shows a taken username', async () => {
    mockAuthApi({
      '/api/auth/register': { status: 409, body: { detail: { message: 'That username is taken.', code: 'username_taken' } } },
    })
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That username is taken.')
  })

  it('closes on Escape and on Cancel', async () => {
    mockAuthApi({})
    const user = userEvent.setup()
    const onClose = renderDialog()

    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
