/** Messages between the editor and typst.worker.ts. */

export type CompileFormat = 'vector' | 'pdf' // vector: for the live preview; pdf: to download or save

export interface CompileRequest {
  id: number
  source: string
  format: CompileFormat
}

/** A problem in the source; lines and columns count from 0. */
export interface Diagnostic {
  severity: 'error' | 'warning'
  message: string
  line: number
  column: number
  endLine: number
  endColumn: number
}

export interface CompileResponse {
  id: number
  artifact: Uint8Array | null // null when the source has errors
  diagnostics: Diagnostic[]
  failure?: string // the compiler itself couldn't run (e.g. its wasm failed to load)
}
