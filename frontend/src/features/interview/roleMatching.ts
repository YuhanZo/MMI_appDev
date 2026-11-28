import type { Job } from '../../types'

// Matching what someone typed ("swe" at "nvidia") to real postings from JSearch.

export const MAX_ROLES = 5

// Common job-title abbreviations, spelled out so they match how postings are titled.
// A Map, so only these entries count (an object would also "contain" words like
// "constructor" from its prototype).
const ABBREVIATIONS = new Map<string, string>([
  ['swe', 'software engineer'],
  ['se', 'software engineer'],
  ['sde', 'software development engineer'],
  ['sdet', 'software development engineer in test'],
  ['mle', 'machine learning engineer'],
  ['ml', 'machine learning'],
  ['ai', 'artificial intelligence'],
  ['ds', 'data scientist'],
  ['de', 'data engineer'],
  ['da', 'data analyst'],
  ['pm', 'product manager'],
  ['tpm', 'technical program manager'],
  ['sre', 'site reliability engineer'],
  ['fe', 'frontend engineer'],
  ['be', 'backend engineer'],
  ['fs', 'full stack engineer'],
  ['qa', 'quality assurance'],
  ['ux', 'user experience'],
  ['ui', 'user interface'],
])

// Legal-form endings that don't tell companies apart ("NVIDIA Corporation" is NVIDIA).
const COMPANY_SUFFIXES = new Set([
  'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'llc', 'ltd', 'limited',
  'plc', 'lp', 'llp', 'gmbh', 'ag', 'sa', 'bv',
])

// Words too common to show that a title is related.
const STOPWORDS = new Set(['and', 'the', 'for', 'with', 'senior', 'junior', 'staff', 'lead', 'new', 'grad'])

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean)

/** The typed title with abbreviations spelled out: "SWE intern" -> "software engineer intern". */
export function expandTitle(typed: string): string {
  return words(typed)
    .map((w) => ABBREVIATIONS.get(w) ?? w)
    .join(' ')
}

/** A company name as words, without legal-form endings: "NVIDIA Corporation" -> ["nvidia"]. */
function companyWords(name: string): string[] {
  const all = words(name)
  while (all.length > 1 && COMPANY_SUFFIXES.has(all[all.length - 1])) all.pop()
  return all
}

/**
 * Whether a posting's employer is the typed company: the typed name's words appear as
 * whole words in the employer's name, legal endings aside ("nvidia" is "NVIDIA
 * Corporation" and "2100 NVIDIA USA"), or the names are the same once spaces and
 * punctuation are dropped ("JPMorgan" is "J.P. Morgan"). "Meta" is not "Metaverse Labs".
 */
export function sameCompany(listed: string, typed: string): boolean {
  const have = companyWords(listed)
  const want = companyWords(typed)
  if (want.join('').length < 2) return false
  if (have.join('') === want.join('')) return true
  return ` ${have.join(' ')} `.includes(` ${want.join(' ')} `)
}

/** How many of the typed title's meaningful words (abbreviations spelled out) the title contains. */
export function titleScore(title: string, typed: string): number {
  const wanted = [...new Set(words(expandTitle(typed)).filter((w) => w.length >= 3 && !STOPWORDS.has(w)))]
  const have = new Set(words(title))
  return wanted.filter((w) => have.has(w) || title.toLowerCase().includes(w)).length
}

/**
 * The postings to offer: the company's roles whose title matches what was typed, best
 * matches first. If the company has openings but none match the title, its other roles
 * (`otherRoles` true), so there's still something real to practice for.
 */
export function pickRoles(results: Job[], company: string, position: string): { roles: Job[]; otherRoles: boolean } {
  const atCompany = results.filter((job) => sameCompany(job.company, company))
  const scored = atCompany
    .map((job, index) => ({ job, index, score: titleScore(job.title, position) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
  if (scored.length > 0) return { roles: scored.slice(0, MAX_ROLES).map((s) => s.job), otherRoles: false }
  return { roles: atCompany.slice(0, MAX_ROLES), otherRoles: atCompany.length > 0 }
}
