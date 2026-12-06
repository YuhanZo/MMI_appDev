import { createContext, useContext } from 'react'
import type { AuthCredentials, AuthUser } from '../../types'

export interface AuthState {
  /** The signed-in account, or null when signed out (also while still checking). */
  user: AuthUser | null
  /** True until the first "who is signed in?" check has answered. */
  checking: boolean
  signIn: (creds: AuthCredentials) => Promise<void>
  signUp: (creds: AuthCredentials) => Promise<void>
  signOut: () => Promise<void>
  /** Resolves true at once if signed in; otherwise opens the sign-in dialog and resolves
   * true once signed in, false if it was closed. For actions that need an account. */
  requireSignIn: () => Promise<boolean>
}

export const AuthContext = createContext<AuthState | null>(null)

/** Who is signed in, and the ways to change that. Needs an AuthProvider above it. */
export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

/** Up to two letters for an avatar: "alice" -> "AL", "bob_lee" -> "BL". */
export function initialsOf(username: string): string {
  const parts = username.split(/[_-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : username.slice(0, 2)
  return letters.toUpperCase()
}
