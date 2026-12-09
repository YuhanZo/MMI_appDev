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
  // Bumped by every check and every sign-in, sign-up or sign-out. A check only applies
  // its answer if nothing newer happened meanwhile, so a slow "who is signed in?" can't
  // undo a sign-in or sign-out made while it was on its way.
  const latest = useRef(0)

  useEffect(() => {
    const id = ++latest.current
    let live = true // false once unmounted or re-run
    const current = () => live && id === latest.current
    api
      .currentUser()
      .then((u) => {
        if (!current()) return
        setUser(u)
        setUnreachable(false)
      })
      .catch((error: unknown) => {
        if (!current()) return
        setUser(null)
        setUnreachable(!(error instanceof api.ApiError && error.status === 401))
      })
      .finally(() => current() && setChecking(false))
    return () => {
      live = false
    }
  }, [attempt])

  // The server just answered a sign-in, sign-up or sign-out, so it's reachable and
  // this is who is signed in, whatever a check still on its way says.
  const settle = useCallback((u: AuthUser | null) => {
    latest.current++
    setUser(u)
    setUnreachable(false)
    setChecking(false)
  }, [])

  // Only for the account still signed in: a reply arriving after signing out is dropped.
  const updateAccount = useCallback((u: AuthUser) => {
    setUser((current) => (current?.id === u.id ? u : current))
  }, [])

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
      signIn: async (creds) => settle(await api.login(creds)),
      signUp: async (creds) => settle(await api.register(creds)),
      // Only shown as signed out once the server has ended the session.
      signOut: async () => {
        await api.logout()
        settle(null)
      },
      requireSignIn,
      updateAccount,
    }),
    [user, checking, requireSignIn, settle, updateAccount],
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
