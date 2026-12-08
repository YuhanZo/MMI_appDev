import { store, stored } from '../coding/codingStorage'

/** Completed practice interviews worth a celebration. */
export const MILESTONES = [10, 25, 50] as const

// Which milestones each account has already celebrated, so each one is shown once.
export const milestonesKey = (userId: number) => `mmi-milestones-seen-${userId}`

export function seenMilestones(userId: number): number[] {
  try {
    const seen = JSON.parse(stored(milestonesKey(userId)) ?? '[]')
    return Array.isArray(seen) ? seen.filter((n) => typeof n === 'number') : []
  } catch {
    return []
  }
}

/** The highest milestone reached and not yet celebrated, if any: passing two at once shows only the higher. */
export function dueMilestone(completed: number, seen: number[]): number | null {
  const due = MILESTONES.filter((m) => m <= completed && !seen.includes(m))
  return due.length ? due[due.length - 1] : null
}

/** Marks every milestone up to `completed` as celebrated. */
export function markMilestones(userId: number, completed: number) {
  const seen = new Set([...seenMilestones(userId), ...MILESTONES.filter((m) => m <= completed)])
  store(milestonesKey(userId), JSON.stringify([...seen].sort((a, b) => a - b)))
}
