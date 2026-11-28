import { describe, expect, it } from 'vitest'
import type { Job } from '../../types'
import { expandTitle, pickRoles, sameCompany, titleScore } from './roleMatching'

const job = (id: string, company: string, title: string): Job =>
  ({ id, company, title, location: '', description: '', url: '', company_logo: '' }) as Job

// What JSearch returned for "swe at nvidia" (titles from a real response).
const NVIDIA = [
  job('1', 'NVIDIA Corporation', 'Senior Software Engineer, Networking'),
  job('2', 'NVIDIA Corporation', 'NVIDIA 2027 Internships: Deep Learning'),
  job('3', '2100 NVIDIA USA', 'Senior Machine Learning Engineer, User Simulation'),
  job('4', 'NVIDIA AI', 'System Software Engineer: CUDA Driver'),
  job('5', 'Some Recruiter', 'Software Engineer (NVIDIA client)'),
]

describe('roleMatching', () => {
  it('spells out common title abbreviations', () => {
    expect(expandTitle('SWE intern')).toBe('software engineer intern')
    expect(expandTitle('sde')).toBe('software development engineer')
    expect(expandTitle('MLE')).toBe('machine learning engineer')
    expect(expandTitle('PM')).toBe('product manager')
    expect(expandTitle('Data Analyst')).toBe('data analyst')
    expect(expandTitle('constructor toString')).toBe('constructor tostring') // only listed abbreviations
  })

  it('matches the company by name, prefix or whole words, not inside other words', () => {
    expect(sameCompany('NVIDIA Corporation', 'nvidia')).toBe(true)
    expect(sameCompany('2100 NVIDIA USA', 'Nvidia')).toBe(true)
    expect(sameCompany('Microsoft', 'Microsoft Corporation')).toBe(true)
    expect(sameCompany('Microsoftie Labs', 'soft')).toBe(false)
    expect(sameCompany('Some Recruiter', 'nvidia')).toBe(false)
    expect(sameCompany('Anything', 'x')).toBe(false) // too short to mean a company
    expect(sameCompany('Metaverse Labs', 'Meta')).toBe(false) // not a prefix match
    expect(sameCompany('Meta Platforms, Inc.', 'meta')).toBe(true)
    expect(sameCompany('Amazon Development Center U.S., Inc.', 'Amazon')).toBe(true)
    expect(sameCompany('J.P. Morgan', 'JPMorgan')).toBe(true)
  })

  it('scores titles by the meaningful words they share with what was typed', () => {
    expect(titleScore('Senior Software Engineer, Networking', 'swe')).toBe(2)
    expect(titleScore('Senior Machine Learning Engineer', 'swe')).toBe(1) // only "engineer"
    expect(titleScore('Account Executive', 'swe')).toBe(0)
    expect(titleScore('Senior Product Designer', 'senior')).toBe(0) // too generic to count
  })

  it('offers the company\'s matching roles, best first', () => {
    const { roles, otherRoles } = pickRoles(NVIDIA, 'nvidia', 'swe')
    expect(otherRoles).toBe(false)
    expect(roles.map((r) => r.id)).toEqual(['1', '4', '3']) // both software roles, then "engineer" only
  })

  it('falls back to the company\'s other roles when no title matches', () => {
    const { roles, otherRoles } = pickRoles(NVIDIA, 'nvidia', 'accountant')
    expect(otherRoles).toBe(true)
    expect(roles.map((r) => r.id)).toEqual(['1', '2', '3', '4'])
  })

  it('finds nothing when the company has no openings', () => {
    expect(pickRoles(NVIDIA, 'Intel', 'swe')).toEqual({ roles: [], otherRoles: false })
  })
})
