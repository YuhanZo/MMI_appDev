import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { AuthContext, type AuthState } from '../features/auth/authContext'
import { ProfileContext, type ProfileState } from '../features/profile/profileContext'
import type { CareerProfile } from '../features/profile/profileStorage'
import type { AuthUser } from '../types'

export const TEST_USER: AuthUser = { id: 1, username: 'student' }

/** A filled-in profile, as a student might have saved it. */
export const SAMPLE_PROFILE: CareerProfile = {
  name: 'Demo User',
  initials: 'DU',
  major: 'BS Computer Science',
  university: 'The Ohio State University',
  graduationYear: '2027',
  experienceLevel: 'Entry Level',
  skills: ['Python', 'Java', 'React'],
  experienceSummary: 'Backend and web development project experience.',
  targetRole: 'Software Engineer',
  preferredLocation: 'Columbus, OH',
  salaryRange: '$70,000 – $90,000',
  workArrangement: 'Hybrid',
  priorities: ['Career Growth', 'Work-Life Balance', 'Salary'],
  resumeText: '',
  resumeFileName: '',
}

/**
 * A `wrapper` for render(): signed in as `user` (null: signed out) with `profile`.
 * saveProfile resolves with what it was given unless the test passes its own.
 */
export function account({
  user = TEST_USER,
  profile = SAMPLE_PROFILE,
  saveProfile = vi.fn(async (p: CareerProfile) => p),
  requireSignIn = vi.fn(async () => user !== null),
  reloadProfile = vi.fn(async () => {}),
  updateAccount = vi.fn(),
}: {
  user?: AuthUser | null
  profile?: CareerProfile | null
  saveProfile?: ProfileState['saveProfile']
  requireSignIn?: AuthState['requireSignIn']
  reloadProfile?: ProfileState['reloadProfile']
  updateAccount?: AuthState['updateAccount']
} = {}) {
  const auth: AuthState = {
    user,
    checking: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    requireSignIn,
    updateAccount,
  }
  const profileState: ProfileState = { profile: user ? profile : null, loading: false, saveProfile, reloadProfile }
  return function AccountWrapper({ children }: { children: ReactNode }) {
    return (
      <AuthContext.Provider value={auth}>
        <ProfileContext.Provider value={profileState}>{children}</ProfileContext.Provider>
      </AuthContext.Provider>
    )
  }
}
