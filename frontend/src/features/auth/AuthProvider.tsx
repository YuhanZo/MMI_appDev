import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from '../../api'
import type { AuthUser } from '../../types'
import AuthDialog from './AuthDialog'
import { AuthContext, type AuthState } from './authContext'

/** Keeps track of the signed-in account for everything below it, and shows the
 * sign-in dialog when something asks for an account. */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)
  // The "who is signed in?" check failed other than with a 401: the backend is down or
  // broken, so "signed out" may not be true. A banner says so and offers to try again.
  const [unreachable, setUnreachable] = useState(false)
  const [attempt, setAttempt] = useState(0) // bumped by Try again
  const [dialogOpen, setDialogOpen] = useState(false)
  const waiting = useRef<((signedIn: boolean) => void)[]>([]) // requireSignIn calls still open

  useEffect(() => {
    let live = true
    api
      .currentUser()
      .then((u) => {
        if (!live) return
        setUser(u)
        setUnreachable(false)
      })
      .catch((error: unknown) => {
        if (!live) return
        setUser(null)
        setUnreachable(!(error instanceof api.ApiError && error.status === 401))
      })
      .finally(() => live && setChecking(false))
    return () => {
      live = false
    }
  }, [attempt])

  const requireSignIn = useCallback(() => {
    if (user) return Promise.resolve(true)
    setDialogOpen(true)
    return new Promise<boolean>((resolve) => waiting.current.push(resolve))
  }, [user])

  function closeDialog(signedIn: boolean) {
    setDialogOpen(false)
    const resolvers = waiting.current
    waiting.current = []
    resolvers.forEach((resolve) => resolve(signedIn))
  }

  const value = useMemo<AuthState>(
    () => ({
      user,
      checking,
      signIn: async (creds) => setUser(await api.login(creds)),
      signUp: async (creds) => setUser(await api.register(creds)),
      // Only shown as signed out once the server has ended the session.
      signOut: async () => {
        await api.logout()
        setUser(null)
      },
      requireSignIn,
    }),
    [user, checking, requireSignIn],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      {unreachable && (
        <div className="server-banner" role="alert">
          <span>Couldn't reach the server, so you're shown as signed out. Is the backend running?</span>
          <button type="button" className="btn-outline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {dialogOpen && <AuthDialog onClose={closeDialog} />}
    </AuthContext.Provider>
  )
}
