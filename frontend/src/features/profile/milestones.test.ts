import { beforeEach, describe, expect, it } from 'vitest'
import { dueMilestone, markMilestones, milestonesKey, seenMilestones } from './milestones'

beforeEach(() => localStorage.clear())

describe('milestones', () => {
  it('is due exactly when a milestone is reached and not yet seen', () => {
    expect(dueMilestone(9, [])).toBeNull()
    expect(dueMilestone(10, [])).toBe(10)
    expect(dueMilestone(24, [10])).toBeNull()
    expect(dueMilestone(25, [10])).toBe(25)
  })

  it('shows only the highest when several are passed at once', () => {
    expect(dueMilestone(30, [])).toBe(25)
    expect(dueMilestone(60, [10])).toBe(50)
  })

  it('remembers what each account has seen', () => {
    markMilestones(1, 27)
    expect(seenMilestones(1)).toEqual([10, 25])
    expect(dueMilestone(27, seenMilestones(1))).toBeNull()
    expect(seenMilestones(2)).toEqual([])
  })

  it('treats unreadable storage as nothing seen', () => {
    localStorage.setItem(milestonesKey(1), 'not json')
    expect(seenMilestones(1)).toEqual([])
  })
})
