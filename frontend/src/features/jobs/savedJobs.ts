import type { Job } from '../../types'

// Where saved jobs were kept before accounts; read once to offer importing them.
const LEGACY_KEY = 'mmi-saved-jobs'

/** The jobs this browser saved before accounts existed, newest first. */
export function readLegacySavedJobs(): Job[] {
  try {
    const saved = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((j) => j && typeof j.id === 'string') : []
  } catch {
    return []
  }
}

export function clearLegacySavedJobs(): void {
  try {
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    // storage blocked: nothing to clear
  }
}
