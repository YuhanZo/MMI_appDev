/// <reference lib="webworker" />
// Compiles Typst in a Web Worker, so typing never waits on the compiler. The compiler
// (about 11 MB gzipped) and the fonts are served by us, not a CDN, and only fetched when
// the editor is first opened.
import { createTypstCompiler, initOptions } from '@myriaddreamin/typst.ts'
import compilerWasm from '@myriaddreamin/typst-ts-web-compiler/wasm?url'
import type { CompileRequest, CompileResponse, Diagnostic } from './typstProtocol'

const FONTS = ['Regular', 'Bold', 'Italic', 'BoldItalic'].map((style) => `/typst-fonts/LibertinusSerif-${style}.otf`)
const MAIN = '/main.typ'
const FORMAT = { vector: 0, pdf: 1 } as const // CompileFormatEnum

const compiler = createTypstCompiler()
const ready = compiler.init({
  getModule: () => compilerWasm,
  beforeBuild: [initOptions.disableDefaultFontAssets(), initOptions.loadFonts(FONTS)],
})

interface RawDiagnostic {
  severity: string
  range: string // "startLine:startCol-endLine:endCol", 0-based
  message: string
}

function toDiagnostic(raw: RawDiagnostic): Diagnostic {
  const [start, end] = raw.range.split('-')
  const [line, column] = start.split(':').map(Number)
  const [endLine, endColumn] = (end ?? start).split(':').map(Number)
  return { severity: raw.severity === 'Warning' ? 'warning' : 'error', message: raw.message, line, column, endLine, endColumn }
}

self.onmessage = async (event: MessageEvent<CompileRequest>) => {
  const { id, source, format } = event.data
  let reply: CompileResponse
  try {
    await ready
    compiler.addSource(MAIN, source)
    const out = await compiler.compile({ mainFilePath: MAIN, format: FORMAT[format], diagnostics: 'full' })
    const diagnostics = ((out.diagnostics ?? []) as RawDiagnostic[]).map(toDiagnostic)
    reply = { id, artifact: out.result ?? null, diagnostics }
  } catch (e) {
    reply = { id, artifact: null, diagnostics: [], failure: String(e) }
  }
  const transfer = reply.artifact ? [reply.artifact.buffer as ArrayBuffer] : []
  ;(self as DedicatedWorkerGlobalScope).postMessage(reply, transfer)
}
