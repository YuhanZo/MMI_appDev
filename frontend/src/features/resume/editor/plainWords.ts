/** A change's words without the Typst around them, as the student reads them in the preview. */
export function plainWords(typst: string): string {
  return typst
    .replace(/^#let\s+\w+\s*=\s*/, '')
    .replace(/^\s*[-+=]+\s*/, '')
    .replace(/[*_]/g, '')
    .replace(/^"(.*)"$/s, '$1')
    .replace(/\\"/g, '"')
    .trim()
}
