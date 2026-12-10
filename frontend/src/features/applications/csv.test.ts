import { describe, expect, it } from 'vitest'
import type { Application } from '../../types'
import { applicationsCsv, csvCell } from './csv'

const app = (over: Partial<Application> = {}): Application => ({
  id: 1,
  company: 'Aivana',
  role: 'Backend Engineer',
  status: 'interview',
  applied_on: '2026-12-01',
  link: 'https://example.com/jobs/1',
  notes: '',
  pinned_at: null,
  position: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})

describe('csvCell', () => {
  it('leaves plain text alone', () => {
    expect(csvCell('Software Engineer')).toBe('Software Engineer')
  })

  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('Columbus, OH')).toBe('"Columbus, OH"')
    expect(csvCell('the "dream" job')).toBe('"the ""dream"" job"')
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"')
  })

  it('keeps a spreadsheet from running a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1 555')).toBe("'+1 555")
    expect(csvCell('-5')).toBe("'-5")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
  })
})

describe('applicationsCsv', () => {
  it('writes a header and one row per application', () => {
    const csv = applicationsCsv([app(), app({ id: 2, company: 'Nvidia', status: 'oa', applied_on: null, link: '', notes: 'Take-home, 2 hours' })])
    expect(csv.split('\r\n')).toEqual([
      'Company,Role,Status,Applied on,Link,Notes',
      'Aivana,Backend Engineer,Interview,2026-12-01,https://example.com/jobs/1,',
      'Nvidia,Backend Engineer,OA,,,"Take-home, 2 hours"',
      '',
    ])
  })
})
