import type { LanguageSupport } from '@codemirror/language'
import type { CodingLanguage } from '../../types'

export const LANGUAGES: { id: CodingLanguage; label: string }[] = [
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'cpp', label: 'C++' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'go', label: 'Go' },
  { id: 'plaintext', label: 'Plain text' },
]

export const languageLabel = (id: CodingLanguage) => LANGUAGES.find((l) => l.id === id)?.label ?? id

/** Syntax highlighting for a language, loaded only when it is first picked. */
export async function loadLanguage(id: CodingLanguage): Promise<LanguageSupport | null> {
  switch (id) {
    case 'python':
      return (await import('@codemirror/lang-python')).python()
    case 'java':
      return (await import('@codemirror/lang-java')).java()
    case 'cpp':
      return (await import('@codemirror/lang-cpp')).cpp()
    case 'javascript':
      return (await import('@codemirror/lang-javascript')).javascript()
    case 'typescript':
      return (await import('@codemirror/lang-javascript')).javascript({ typescript: true })
    case 'go':
      return (await import('@codemirror/lang-go')).go()
    default:
      return null
  }
}
