import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as api from '../../api'
import { useAuth } from '../auth/authContext'
import { ProfileContext, type ProfileState } from './profileContext'
import { fromApi, toApi, type CareerProfile } from './profileStorage'

/** Loads the signed-in account's profile, and drops it on sign-out. Inside AuthProvider. */
export default function ProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [loaded, setLoaded] = useState<{ userId: number; profile: CareerProfile | null } | null>(null)

  useEffect(() => {
    if (userId === null) return
    let live = true
    api
      .getProfile()
      .then((data) => live && setLoaded({ userId, profile: data ? fromApi(data) : null }))
      .catch(() => live && setLoaded({ userId, profile: null }))
    return () => {
      live = false
    }
  }, [userId])

  const saveProfile = useCallback(async (profile: CareerProfile) => {
    const saved = fromApi(await api.saveProfile(toApi(profile)))
    if (userId !== null) setLoaded({ userId, profile: saved })
    return saved
  }, [userId])

  const reloadProfile = useCallback(async () => {
    if (userId === null) return
    const data = await api.getProfile()
    setLoaded({ userId, profile: data ? fromApi(data) : null })
  }, [userId])

  // Only the current account's profile counts, so nothing shows from a previous one.
  const current = loaded && loaded.userId === userId ? loaded : null
  const value = useMemo<ProfileState>(
    () => ({ profile: current?.profile ?? null, loading: userId !== null && current === null, saveProfile, reloadProfile }),
    [current, userId, saveProfile, reloadProfile],
  )
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}
