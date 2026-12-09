import { describe, expect, it } from 'vitest'
import type { Job, JobFeedRow } from '../../types'
import { isNew, skillsRow } from './feed'

const job = (id: string, title: string, description = ''): Job => ({
  id,
  title,
  description,
  company: 'Co',
  location: 'Columbus, OH',
  url: '',
  company_logo: '',
})

const row = (key: string, jobs: Job[]): JobFeedRow => ({ key, title: key, subtitle: '', jobs })

describe('isNew', () => {
  const now = Date.parse('2026-12-09T12:00:00Z')
  it('is true within three days of posting, by the posting time', () => {
    expect(isNew({ ...job('a', 'A'), posted_at_utc: '2026-12-07T00:00:00.000Z' }, now)).toBe(true)
    expect(isNew({ ...job('a', 'A'), posted_at_utc: '2026-12-01T00:00:00.000Z' }, now)).toBe(false)
  })
  it('is false when the time is missing or unreadable', () => {
    expect(isNew(job('a', 'A'), now)).toBe(false)
    expect(isNew({ ...job('a', 'A'), posted_at_utc: 'soon' }, now)).toBe(false)
  })
})

describe('skillsRow', () => {
  const shown = ['1', '2', '3', '4'].map((n) => job(n, `Shown ${n}`, 'Python'))

  it('ranks unshown jobs by how many skills they mention, once each', () => {
    const rows = [
      row('a', [...shown, job('one', 'One', 'Uses Python.'), job('two', 'Two', 'Python and SQL.')]),
      // Row b's first four are on screen too; its fifth repeats a job from row a.
      row('b', [...['5', '6', '7', '8'].map((n) => job(n, `Shown ${n}`)), job('two', 'Two', 'Python and SQL.')]),
    ]
    const fits = skillsRow(rows, ['python', 'SQL', ' '])
    expect(fits?.jobs.map((j) => j.id)).toEqual(['two', 'one'])
    expect(fits?.subtitle).toBe('python, SQL')
  })

  it('matches whole words, so "C" does not match "React" and "C++" matches', () => {
    expect(skillsRow([row('a', [...shown, job('r', 'React dev')])], ['C'])).toBeNull()
    const rows = [row('a', [...shown, job('r', 'React dev'), job('c', 'Systems', 'Modern C++ code.')])]
    expect(skillsRow(rows, ['C++'])?.jobs.map((j) => j.id)).toEqual(['c'])
  })

  it('is null without skills', () => {
    expect(skillsRow([row('a', [job('x', 'X', 'Python')])], [])).toBeNull()
  })
})
