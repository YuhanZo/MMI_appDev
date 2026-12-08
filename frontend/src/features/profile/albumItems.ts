import type { InterviewHistoryItem } from '../../types'

export type Mode = InterviewHistoryItem['mode']
export type Tier = 'gold' | 'silver' | 'plain' | 'locked'

export const MODE_LABEL: Record<Mode, string> = {
  behavioral: 'Behavioral',
  technical: 'Technical',
  coding: 'Coding',
}
/** An average at least this high makes a gold card; at least SILVER, a silver one. */
export const GOLD = 8
export const SILVER = 6

export const TIER_NAME: Record<Tier, string> = {
  gold: 'Gold card',
  silver: 'Silver card',
  plain: 'Card',
  locked: 'Unfinished',
}

export const average =(scores: number[]) => (scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null)

/** Unfinished interviews stay locked; finished ones are gold, silver or plain by their average score. */
export function tierOf(item: InterviewHistoryItem): Tier {
  if (!item.completed) return 'locked'
  const avg = average(item.scores)
  if (avg === null) return 'plain'
  return avg >= GOLD ? 'gold' : avg >= SILVER ? 'silver' : 'plain'
}

export const shortDate = (iso: string, year = true) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) })

export const pad = (n: number) => String(n).padStart(2, '0')

/** The line under the title: the company, or for a coding interview what it was. */
export const subtitle = (item: InterviewHistoryItem) => item.company || 'Coding problem'
