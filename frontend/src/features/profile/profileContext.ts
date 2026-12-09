import { createContext, useContext } from 'react'
import type { CareerProfile } from './profileStorage'

export interface ProfileState {
  /** The signed-in account's profile; null when signed out or not saved yet. */
  profile: CareerProfile | null
  /** True while it is being fetched after signing in. */
  loading: boolean
  /** Saves it to the account; resolves with what the server kept. */
  saveProfile: (profile: CareerProfile) => Promise<CareerProfile>
  /** Fetches it again, after something else changed it on the server (e.g. the Resume Studio). */
  reloadProfile: () => Promise<void>
}

export const ProfileContext = createContext<ProfileState | null>(null)

/** The signed-in account's profile. Needs a ProfileProvider above it. */
export function useProfile(): ProfileState {
  const state = useContext(ProfileContext)
  if (!state) throw new Error('useProfile must be used inside <ProfileProvider>')
  return state
}
