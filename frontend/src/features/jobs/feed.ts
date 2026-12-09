import type { Job, JobFeedRow } from '../../types'

export const CARDS_PER_ROW = 4
const NEW_FOR_MS = 3 * 24 * 60 * 60 * 1000

/** Posted within the last three days, by the posting's own time. */
export function isNew(job: Job, now = Date.now()): boolean {
  const posted = job.posted_at_utc ? Date.parse(job.posted_at_utc) : NaN
  return !Number.isNaN(posted) && now - posted <= NEW_FOR_MS
}

function mentions(text: string, skill: string): boolean {
  const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text)
}

/**
 * "Good fits for your skills": the shared rows' jobs ranked by how many of the user's
 * skills their title and description mention, leaving out the cards already on screen.
 * Done here, so it costs no JSearch request. Null when nothing matches.
 */
export function skillsRow(rows: JobFeedRow[], skills: string[]): JobFeedRow | null {
  const wanted = [...new Set(skills.map((s) => s.trim()).filter(Boolean))]
  if (wanted.length === 0) return null
  const shown = new Set(rows.flatMap((r) => r.jobs.slice(0, CARDS_PER_ROW).map((j) => j.id)))
  const seen = new Set<string>()
  const scored: { job: Job; score: number }[] = []
  for (const job of rows.flatMap((r) => r.jobs)) {
    if (shown.has(job.id) || seen.has(job.id)) continue
    seen.add(job.id)
    const text = `${job.title} ${job.description}`.toLowerCase()
    const score = wanted.filter((s) => mentions(text, s)).length
    if (score > 0) scored.push({ job, score })
  }
  if (scored.length === 0) return null
  scored.sort((a, b) => b.score - a.score) // stable: ties keep the rows' order
  return {
    key: 'skills',
    title: 'Good fits for your skills',
    subtitle: wanted.slice(0, 3).join(', '),
    jobs: scored.map((s) => s.job),
  }
}
