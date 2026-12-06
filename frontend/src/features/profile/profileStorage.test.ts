import { beforeEach, describe, expect, it } from 'vitest'
import { SAMPLE_PROFILE } from '../../test/account'
import {
  LEGACY_PROFILE_KEY,
  clearLegacyProfile,
  emptyProfile,
  fromApi,
  initialsFromName,
  readLegacyProfile,
  toApi,
  toUserProfile,
} from './profileStorage'

describe('profileStorage', () => {
  beforeEach(() => localStorage.clear())

  it('starts a new account from a blank profile', () => {
    expect(emptyProfile('student')).toMatchObject({ name: 'student', initials: 'ST', skills: [], workArrangement: 'Hybrid' })
  })

  it('takes initials from the first and last name', () => {
    expect(initialsFromName('Jane van Doe')).toBe('JD')
    expect(initialsFromName('jane')).toBe('JA')
    expect(initialsFromName('  ')).toBe('')
  })

  it('round-trips through the API format', () => {
    const api = toApi(SAMPLE_PROFILE)
    expect(api).toMatchObject({ graduation_year: '2027', experience_summary: SAMPLE_PROFILE.experienceSummary })
    expect(api).not.toHaveProperty('initials')
    expect(fromApi(api)).toEqual(SAMPLE_PROFILE)
  })

  it('drops priorities it does not know', () => {
    expect(fromApi({ ...toApi(SAMPLE_PROFILE), priorities: ['Salary', 'Free snacks'] }).priorities).toEqual(['Salary'])
  })

  it('maps a career profile to the shared UserProfile format', () => {
    expect(toUserProfile({ ...SAMPLE_PROFILE, resumeText: 'Resume text.' })).toEqual({
      skills: ['Python', 'Java', 'React'],
      education: 'BS Computer Science, The Ohio State University, class of 2027',
      experience: 'Entry Level. Backend and web development project experience.',
      target_role: 'Software Engineer',
      preferred_location: 'Columbus, OH',
      work_arrangement: 'Hybrid',
      salary_range: '$70,000 – $90,000',
      priorities: ['Career Growth', 'Work-Life Balance', 'Salary'],
      resume_text: 'Resume text.',
    })
  })

  describe('a profile kept in the browser before accounts', () => {
    it('is read, and then cleared', () => {
      localStorage.setItem(LEGACY_PROFILE_KEY, JSON.stringify({ ...SAMPLE_PROFILE, targetRole: 'Data Analyst' }))
      expect(readLegacyProfile()).toMatchObject({ targetRole: 'Data Analyst' })
      clearLegacyProfile()
      expect(readLegacyProfile()).toBeNull()
    })

    it('is ignored when missing or unreadable', () => {
      expect(readLegacyProfile()).toBeNull()
      localStorage.setItem(LEGACY_PROFILE_KEY, '{not json')
      expect(readLegacyProfile()).toBeNull()
      localStorage.setItem(LEGACY_PROFILE_KEY, JSON.stringify({ name: 'Incomplete' }))
      expect(readLegacyProfile()).toBeNull()
    })

    it('may predate resumes', () => {
      const { resumeText: _text, resumeFileName: _name, ...older } = SAMPLE_PROFILE
      localStorage.setItem(LEGACY_PROFILE_KEY, JSON.stringify(older))
      expect(readLegacyProfile()).toMatchObject({ resumeText: '', resumeFileName: '' })
    })
  })
})
