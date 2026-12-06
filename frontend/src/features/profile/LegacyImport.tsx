import { useId, useState } from 'react'
import * as api from '../../api'
import { useAuth } from '../auth/authContext'
import { clearLegacySavedJobs, readLegacySavedJobs } from '../jobs/savedJobs'
import { useProfile } from './profileContext'
import { clearLegacyProfile, readLegacyProfile } from './profileStorage'

/**
 * Before accounts, the profile and saved jobs lived in the browser. The first time
 * someone signs in on a browser that still has them, this offers to add them to the
 * account; either way they are then removed from the browser.
 */
export default function LegacyImport({ onImported }: { onImported: () => void }) {
  const { user } = useAuth()
  const { profile, loading, saveProfile } = useProfile()
  const [legacy, setLegacy] = useState(() => ({ profile: readLegacyProfile(), jobs: readLegacySavedJobs() }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const titleId = useId()

  const hasLegacy = legacy.profile !== null || legacy.jobs.length > 0
  if (!user || loading || !hasLegacy) return null

  // An account that already has a profile keeps it; only the saved jobs are added.
  const addProfile = legacy.profile !== null && profile === null
  const things = [
    addProfile && 'a profile',
    legacy.jobs.length > 0 && `${legacy.jobs.length} saved ${legacy.jobs.length === 1 ? 'job' : 'jobs'}`,
  ].filter(Boolean)

  function finish() {
    clearLegacyProfile()
    clearLegacySavedJobs()
    setLegacy({ profile: null, jobs: [] })
  }

  async function addToAccount() {
    setBusy(true)
    setError('')
    try {
      if (addProfile && legacy.profile) await saveProfile(legacy.profile)
      // Oldest first, so the newest ends up first in the account's list too.
      for (const job of [...legacy.jobs].reverse()) await api.saveJob(job)
      finish()
      onImported()
    } catch (e) {
      setError(`Couldn't add them: ${e instanceof Error ? e.message : String(e)}`)
      setBusy(false)
    }
  }

  // Only a profile, and this account already has one: nothing to offer it (it stays
  // in the browser for an account that has none).
  if (things.length === 0) return null

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Add your earlier data?</h2>
        <p>
          This browser kept {things.join(' and ')} from before accounts. Add {things.length > 1 ? 'them' : 'it'} to{' '}
          <strong>{user.username}</strong>? Either way, the browser's copy is then removed.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-outline" onClick={finish} disabled={busy}>
            Don't add
          </button>
          <button type="button" className="btn-filled" onClick={addToAccount} disabled={busy}>
            {busy ? 'Adding…' : 'Add to my account'}
          </button>
        </div>
      </div>
    </div>
  )
}
