import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as api from '../../api'
import type { AuthUser } from '../../types'
import { AuthContext, type AuthState } from './authContext'

/** Keeps track of the signed-in account for everything below it. */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)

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
    }),
    [user, checking],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
