import type { NotificationItem, PostSection } from '../../types'

export const SECTIONS: { id: PostSection; label: string; one: string; prompt: string }[] = [
  {
    id: 'interview',
    label: 'Interview Experiences',
    one: 'Interview Experiences',
    // The role, not the company: the community shares how interviews go, not one company's questions.
    prompt: 'The role in the first line (e.g. "Software Engineer Intern: OA and two rounds"), then how the process went. Describe what was covered in general terms; no exact questions.',
  },
  { id: 'question', label: 'Questions', one: 'Questions', prompt: 'Your question in the first line, then any details.' },
  { id: 'offer', label: 'Offers', one: 'Offers', prompt: 'A title in the first line (e.g. "Two offers: startup vs big tech"), then the details you can share.' },
  { id: 'resume', label: 'Resumes', one: 'Resumes', prompt: 'Your question or tip in the first line, then the details. Leave out your name and contact details.' },
  { id: 'visa', label: 'Visa', one: 'Visa', prompt: 'Your question in the first line (OPT, CPT, H-1B...), then any details. Not legal advice: check with your school.' },
  { id: 'life', label: 'Life', one: 'Life', prompt: 'A title in the first line, then what you want to share.' },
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

/** What a notification says, e.g. "Data Analyst Intern · Purdue replied to your topic". */
export function describeNotification(n: NotificationItem): string {
  if (n.kind === 'helpful') {
    return n.count > 1 ? `${n.count} people found your topic helpful` : 'Someone found your topic helpful'
  }
  if (n.kind === 'replied_to_you') {
    return n.count > 1 ? `${n.count} replies to your reply` : `${n.actor} replied to you`
  }
  return n.count > 1 ? `${n.count} new replies to your topic` : `${n.actor} replied to your topic`
}
