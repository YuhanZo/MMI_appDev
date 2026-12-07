import type { PostSection } from '../../types'

export const SECTIONS: { id: PostSection; label: string; one: string; prompt: string }[] = [
  {
    id: 'interview',
    label: 'Interview Experiences',
    one: 'Interview Experiences',
    // The role, not the company: the community shares how interviews go, not one company's questions.
    prompt: 'The role in the first line (e.g. "Software Engineer Intern: OA and two rounds"), then how the process went. Describe what was covered in general terms; no exact questions.',
  },
  { id: 'question', label: 'Questions', one: 'Questions', prompt: 'Your question in the first line, then any details.' },
  { id: 'experience', label: 'Experience', one: 'Experience', prompt: 'A title in the first line, then what you want to share.' },
]
export const sectionName = (id: PostSection) => SECTIONS.find((s) => s.id === id)?.label ?? id

/** How long ago, forum style: "now", "5m", "3h", "2d", then "Dec 5" (this year) or "Dec 2025". */
export function ago(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`
  return then.getFullYear() === now.getFullYear()
    ? then.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : then.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

/** 1234 -> "1.2k" */
export function compact(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`
}
