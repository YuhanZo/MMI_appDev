import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AuthProvider from './AuthProvider'
import { useAuth } from './authContext'

function WhoIsSignedIn() {
  const { user, checking } = useAuth()
  if (checking) return <p>Checking</p>
  return <p>{user ? `Signed in as ${user.username}` : 'Signed out'}</p>
}

function SignInOut() {
  const { signIn, signOut } = useAuth()
  return (
    <>
      <button type="button" onClick={() => void signIn({ username: 'alice', password: 'correct horse' })}>
        Sign in
      </button>
      <button type="button" onClick={() => void signOut()}>
        Sign out
      </button>
    </>
  )
}

function reply(status: number, body: unknown): Response {
  return { ok: status < 400, status, statusText: String(status), json: async () => body } as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthProvider', () => {
  it("says so when the server can't be reached, and tries again on request", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValue(reply(200, { id: 1, username: 'alice' }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <WhoIsSignedIn />
      </AuthProvider>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server")
    expect(screen.getByText('Signed out')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Signed in as alice')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('treats a server error like an unreachable server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(500, null)))
    render(
      <AuthProvider>
        <WhoIsSignedIn />
      </AuthProvider>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server")
  })

  it('shows no warning when the server says nobody is signed in', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(401, { detail: { message: 'Sign in first.', code: 'not_signed_in' } })))
    render(
      <AuthProvider>
        <WhoIsSignedIn />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByText('Signed out')).toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('drops the warning once a sign-in gets through', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/auth/me') throw new TypeError('Failed to fetch')
      return reply(200, { id: 1, username: 'alice' }) // /api/auth/login: the backend is back
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <WhoIsSignedIn />
        <SignInOut />
      </AuthProvider>,
    )
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Signed in as alice')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it("doesn't let a slow check undo a sign-out made meanwhile", async () => {
    let answerCheck: (r: Response) => void = () => {}
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/auth/me') {
        if (fetchMock.mock.calls.length === 1) throw new TypeError('Failed to fetch')
        return new Promise<Response>((resolve) => (answerCheck = resolve)) // Try again: answered later
      }
      return reply(url === '/api/auth/logout' ? 204 : 200, { id: 1, username: 'alice' })
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <WhoIsSignedIn />
        <SignInOut />
      </AuthProvider>,
    )
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.anything()))

    answerCheck(reply(200, { id: 1, username: 'alice' })) // from before the sign-out
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByText('Signed out')).toBeInTheDocument()
  })
})
