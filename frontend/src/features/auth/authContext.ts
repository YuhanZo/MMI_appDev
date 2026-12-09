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
  /** Shows what the server now says about the signed-in account (e.g. a new photo). */
  updateAccount: (user: AuthUser) => void
}

export const AuthContext = createContext<AuthState | null>(null)

/** Who is signed in, and the ways to change that. Needs an AuthProvider above it. */
export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

/** The account's name from sign-up, or its username when it has none. */
export function displayName(user: AuthUser): string {
  return user.name?.trim() || user.username
}

/** Up to two letters for an avatar: "alice" -> "AL", "bob_lee" -> "BL", "Alice Smith" -> "AS". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/[\s_-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.trim().slice(0, 2)
  return letters.toUpperCase()
}
