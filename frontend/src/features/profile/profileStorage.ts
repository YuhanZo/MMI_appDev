import type { CareerProfileData, UserProfile } from '../../types'

// Where profiles were kept before accounts; read once to offer importing them.
export const LEGACY_PROFILE_KEY = 'mmi-career-profile'

export const WORK_ARRANGEMENTS = ['Remote', 'Hybrid', 'On-site'] as const
export const CAREER_PRIORITIES = [
  'Salary',
  'Career Growth',
  'Work-Life Balance',
  'Location',
  'Job Stability',
  'Company Culture',
] as const

export type WorkArrangement = (typeof WORK_ARRANGEMENTS)[number]
export type CareerPriority = (typeof CAREER_PRIORITIES)[number]

export interface CareerProfile {
  name: string
  initials: string
  major: string
  university: string
  graduationYear: string
  experienceLevel: string
  skills: string[]
  experienceSummary: string
  targetRole: string
  preferredLocation: string
  salaryRange: string
  workArrangement: WorkArrangement
  priorities: CareerPriority[]
  resumeText: string // '' when no resume is uploaded
  resumeFileName: string
}

/** A blank profile: what a new account starts from. */
export function emptyProfile(name = ''): CareerProfile {
  return {
    name,
    initials: initialsFromName(name),
    major: '',
    university: '',
    graduationYear: '',
    experienceLevel: '',
    skills: [],
    experienceSummary: '',
    targetRole: '',
    preferredLocation: '',
    salaryRange: '',
    workArrangement: 'Hybrid',
    priorities: [],
    resumeText: '',
    resumeFileName: '',
  }
}

/** "Jane Doe" -> "JD", "jane" -> "JA". */
export function initialsFromName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '').slice(0, 2)
  return letters.toUpperCase()
}

function isPriority(value: string): value is CareerPriority {
  return (CAREER_PRIORITIES as readonly string[]).includes(value)
}

/** The profile as the API stores it (see ref/prototype-data-format-v0.1.md, section 16). */
export function fromApi(data: CareerProfileData): CareerProfile {
  return {
    name: data.name,
    initials: initialsFromName(data.name),
    major: data.major,
    university: data.university,
    graduationYear: data.graduation_year,
    experienceLevel: data.experience_level,
    skills: [...data.skills],
    experienceSummary: data.experience_summary,
    targetRole: data.target_role,
    preferredLocation: data.preferred_location,
    salaryRange: data.salary_range,
    workArrangement: data.work_arrangement,
    priorities: data.priorities.filter(isPriority),
    resumeText: data.resume_text,
    resumeFileName: data.resume_file_name,
  }
}

export function toApi(profile: CareerProfile): CareerProfileData {
  return {
    name: profile.name,
    major: profile.major,
    university: profile.university,
    graduation_year: profile.graduationYear,
    experience_level: profile.experienceLevel,
    skills: [...profile.skills],
    experience_summary: profile.experienceSummary,
    target_role: profile.targetRole,
    preferred_location: profile.preferredLocation,
    salary_range: profile.salaryRange,
    work_arrangement: profile.workArrangement,
    priorities: [...profile.priorities],
    resume_text: profile.resumeText,
    resume_file_name: profile.resumeFileName,
  }
}

// --- Profiles saved in the browser before accounts existed ---

// Fields added after profiles were first saved. A stored profile without them gets
// these values instead of failing validation.
const ADDED_FIELD_DEFAULTS = { resumeText: '', resumeFileName: '' }

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isCareerProfile(value: unknown): value is CareerProfile {
  if (!value || typeof value !== 'object') return false
  const profile = value as Record<string, unknown>
  const stringFields = [
    'name',
    'initials',
    'major',
    'university',
    'graduationYear',
    'experienceLevel',
    'experienceSummary',
    'targetRole',
    'preferredLocation',
    'salaryRange',
    'resumeText',
    'resumeFileName',
  ]

  return (
    stringFields.every((field) => typeof profile[field] === 'string') &&
    isStringArray(profile.skills) &&
    typeof profile.workArrangement === 'string' &&
    WORK_ARRANGEMENTS.includes(profile.workArrangement as WorkArrangement) &&
    isStringArray(profile.priorities) &&
    profile.priorities.length <= 3 &&
    profile.priorities.every(isPriority)
  )
}

/** The profile this browser kept before accounts existed, or null if none (or unreadable). */
export function readLegacyProfile(): CareerProfile | null {
  try {
    const stored = localStorage.getItem(LEGACY_PROFILE_KEY)
    if (!stored) return null
    const parsed: unknown = JSON.parse(stored)
    const withDefaults = parsed && typeof parsed === 'object' ? { ...ADDED_FIELD_DEFAULTS, ...parsed } : parsed
    return isCareerProfile(withDefaults) ? { ...withDefaults, initials: initialsFromName(withDefaults.name) } : null
  } catch {
    return null
  }
}

export function clearLegacyProfile(): void {
  try {
    localStorage.removeItem(LEGACY_PROFILE_KEY)
  } catch {
    // storage blocked: nothing to clear
  }
}

/** The profile in the API's UserProfile format, for fit analysis. */
export function toUserProfile(profile: CareerProfile): UserProfile {
  const school = [profile.university, profile.graduationYear && `class of ${profile.graduationYear}`]
    .filter(Boolean)
    .join(', ')
  return {
    skills: [...profile.skills],
    education: [profile.major, school].filter(Boolean).join(', '),
    experience: [profile.experienceLevel, profile.experienceSummary].filter(Boolean).join('. '),
    target_role: profile.targetRole,
    preferred_location: profile.preferredLocation,
    work_arrangement: profile.workArrangement,
    salary_range: profile.salaryRange,
    priorities: [...profile.priorities],
    resume_text: profile.resumeText,
  }
}