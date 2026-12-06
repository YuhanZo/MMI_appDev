import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as authApi from './authApi'
import type { Account } from './authApi'
import { setProfileOwner } from '../profile/profileStorage'

type AuthState =
  | { status: 'loading' } // asking the server who is signed in
  | { status: 'unreachable' } // the server didn't answer
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: Account }

interface AuthValue {
  state: AuthState
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  const signIn = useCallback((user: Account) => {
    setProfileOwner(user)
    setState({ status: 'signedIn', user })
  }, [])
  const signOut = useCallback(() => {
    setProfileOwner(null)
    setState({ status: 'signedOut' })
  }, [])

  useEffect(() => {
    let cancelled = false
    authApi
      .getMe()
      .then((user) => {
        if (cancelled) return
        if (user) signIn(user)
        else signOut()
      })
      .catch(() => !cancelled && setState({ status: 'unreachable' }))
    return () => {
      cancelled = true
    }
  }, [attempt, signIn, signOut])

  // A 401 from any API call means the session is gone.
  useEffect(() => authApi.onSignedOut(signOut), [signOut])

  const login = useCallback(async (email: string, password: string) => {
    signIn(await authApi.login(email, password))
  }, [signIn])

  const register = useCallback(async (name: string, email: string, password: string) => {
    signIn(await authApi.register(name, email, password))
  }, [signIn])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      // Even if the request failed, stop showing the account on this screen.
      signOut()
    }
  }, [signOut])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ state, login, register, logout, retry }), [state, login, register, logout, retry])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}