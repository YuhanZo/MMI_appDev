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
  const [dialogOpen, setDialogOpen] = useState(false)
  const waiting = useRef<((signedIn: boolean) => void)[]>([]) // requireSignIn calls still open

  useEffect(() => {
    let live = true
    api
      .currentUser()
      .then((u) => live && setUser(u))
      .catch(() => live && setUser(null)) // 401 (signed out) or the backend is down
      .finally(() => live && setChecking(false))
    return () => {
      live = false
    }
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
      {dialogOpen && <AuthDialog onClose={closeDialog} />}
    </AuthContext.Provider>
  )
}
