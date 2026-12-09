import type { Application } from '../../types'
import { STATUS_LABEL } from './statuses'

/**
 * One cell of CSV. Quoted when it holds a comma, quote or line break; text a spreadsheet
 * would run as a formula (starting =, +, -, @, tab or carriage return) gets a leading
 * apostrophe, so opening the file can't run anything typed into a note.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const HEADER = ['Company', 'Role', 'Status', 'Applied on', 'Link', 'Notes']

/** The applications as CSV text, in the order given, with a header row. */
export function applicationsCsv(applications: Application[]): string {
  const rows = applications.map((a) => [a.company, a.role, STATUS_LABEL[a.status], a.applied_on ?? '', a.link, a.notes])
  return [HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
