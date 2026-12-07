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
})
