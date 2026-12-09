import type { CompileFormat, CompileResponse } from './typstProtocol'

/** Compiles Typst (in a worker) and draws the preview. Loaded only when the editor opens. */
export interface TypstEngine {
  compile(source: string, format: CompileFormat): Promise<CompileResponse>
  /** The pages of a `vector` artifact as one SVG. */
  renderSvg(vector: Uint8Array): Promise<string>
}

let engine: Promise<TypstEngine> | null = null

/** The one engine for the page, created on first use (about 11 MB of wasm, then cached). */
export function loadTypstEngine(): Promise<TypstEngine> {
  engine ??= createEngine().catch((e) => {
    engine = null // let a later open try again
    throw e
  })
  return engine
}

async function createEngine(): Promise<TypstEngine> {
  const [{ default: TypstWorker }, { createTypstRenderer }, { default: rendererWasm }] = await Promise.all([
    import('./typst.worker.ts?worker'),
    import('@myriaddreamin/typst.ts/renderer'),
    import('@myriaddreamin/typst-ts-renderer/wasm?url'),
  ])

  const worker = new TypstWorker()
  let lastId = 0
  const waiting = new Map<number, (reply: CompileResponse) => void>()
  worker.onmessage = (e: MessageEvent<CompileResponse>) => {
    waiting.get(e.data.id)?.(e.data)
    waiting.delete(e.data.id)
  }
  // The worker itself failed (e.g. its script didn't load): answer everything still waiting.
  worker.onerror = (e) => {
    for (const [id, reply] of waiting) reply({ id, artifact: null, diagnostics: [], failure: e.message || 'worker error' })
    waiting.clear()
  }

  const renderer = createTypstRenderer()
  await renderer.init({ getModule: () => rendererWasm })

  return {
    compile: (source, format) =>
      new Promise((resolve) => {
        const id = (lastId += 1)
        waiting.set(id, resolve)
        worker.postMessage({ id, source, format })
      }),
    renderSvg: (vector) =>
      renderer.runWithSession(async (session) => {
        renderer.manipulateData({ renderSession: session, action: 'reset', data: vector })
        return renderer.renderSvg({ renderSession: session })
      }),
  }
}
