import type { Badge, BadgeId, WeekStats } from '../../types'

/** Each badge's name and how it's earned. The rules themselves live in backend/app/journey_summary.py. */
export const BADGE_INFO: Record<BadgeId, { name: string; how: string }> = {
  first_steps: { name: 'First Steps', how: 'Finish your first practice interview.' },
  ten_down: { name: 'Ten Down', how: 'Finish 10 practice interviews.' },
  gold_standard: { name: 'Gold Standard', how: 'Earn a gold card: an interview averaging 8 or more.' },
  all_rounder: { name: 'All-Rounder', how: 'Finish a behavioral, a technical and a coding interview.' },
  perfect_answer: { name: 'Perfect Answer', how: 'Score 10 on an answer.' },
  week_of_habit: { name: 'Week of Habit', how: 'Check in on 7 days in one month.' },
  thirty_days: { name: 'Thirty Days', how: 'Check in on 30 days in all.' },
  first_application: { name: 'First Application', how: 'Add an application to your tracker.' },
  ten_applications: { name: 'Ten Applications', how: 'Track 10 applications.' },
  got_the_call: { name: 'Got the Call', how: 'Move an application to Interview.' },
  offer: { name: 'Offer!', how: 'Move an application to Offer.' },
  first_post: { name: 'First Post', how: 'Start a topic in the community.' },
}

/** What a locked badge shows under its name: how far along it is. */
export function progressText(badge: Badge): string {
  if (badge.id === 'perfect_answer') return badge.progress ? `best ${badge.progress} / 10` : 'no scores yet'
  if (badge.id === 'week_of_habit') return `${badge.progress} / ${badge.goal} this month`
  return `${badge.progress} / ${badge.goal}`
}

/** One line on how this week compares with last. */
export function weekLine(week: WeekStats, last: WeekStats): string {
  const nothing = week.interviews === 0 && week.check_ins === 0 && week.applications === 0
  if (nothing) return 'A fresh week. One interview gets it going.'
  if (week.interviews > last.interviews) {
    const more = week.interviews - last.interviews
    return `${more} more ${more === 1 ? 'interview' : 'interviews'} than last week.`
  }
  if (week.average_score !== null && last.average_score !== null && week.average_score > last.average_score) {
    return 'Your scores are up on last week.'
  }
  if (week.interviews > 0 && week.interviews === last.interviews) return 'Keeping pace with last week.'
  return 'Every session counts. Keep going.'
}
