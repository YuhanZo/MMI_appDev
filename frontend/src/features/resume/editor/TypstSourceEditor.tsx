import { indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { setDiagnostics, type Diagnostic as LintDiagnostic } from '@codemirror/lint'
import { EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { typst_lezer } from 'codemirror-lang-typst/lezer'
import { useEffect, useRef } from 'react'
import type { Diagnostic } from './typstProtocol'

// Colors from the app's CSS variables, so the editor follows light and dark mode.
const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13.5px', backgroundColor: 'var(--aivana-color-surface-field)', color: 'var(--aivana-color-text-primary)' },
  '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', caretColor: 'var(--aivana-color-text-primary)' },
  '.cm-gutters': { backgroundColor: 'var(--aivana-color-surface-field)', color: 'var(--aivana-color-text-secondary)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--aivana-color-text-primary) 5%, transparent)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto' },
})

// Syntax colors as CSS variables (editor.css sets them for light and dark), in place of
// the built-in light-only palette.
const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.bool, tags.null, tags.atom], color: 'var(--code-keyword)' },
  { tag: [tags.string, tags.link], color: 'var(--code-string)' },
  { tag: tags.number, color: 'var(--code-number)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.propertyName], color: 'var(--code-function)' },
  { tag: [tags.labelName, tags.escape, tags.monospace], color: 'var(--code-type)' },
  { tag: [tags.operator, tags.punctuation, tags.paren], color: 'var(--code-punctuation)' },
  { tag: tags.heading, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.invalid, color: 'var(--aivana-status-danger-text)' },
])

/** Where a compiler diagnostic sits in the document, clamped to what is there now. */
function toLint(state: EditorState, d: Diagnostic): LintDiagnostic {
  const at = (line: number, column: number) => {
    const l = state.doc.line(Math.min(Math.max(line + 1, 1), state.doc.lines))
    return Math.min(l.from + Math.max(column, 0), l.to)
  }
  const from = at(d.line, d.column)
  return { from, to: Math.max(from, at(d.endLine, d.endColumn)), severity: d.severity, message: d.message }
}

/**
 * The Typst source (CodeMirror 6, highlighting without wasm). Uncontrolled: `value` is
 * read once; edits come back through `onChange`. `diagnostics` underline problems.
 */
export default function TypstSourceEditor({
  value,
  onChange,
  diagnostics,
}: {
  value: string
  onChange: (source: string) => void
  diagnostics: Diagnostic[]
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latestOnChange = useRef(onChange)
  useEffect(() => {
    latestOnChange.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          typst_lezer(),
          Prec.highest(syntaxHighlighting(highlight)), // over the Typst mode's own colors
          EditorView.lineWrapping,
          theme,
          EditorView.contentAttributes.of({ 'aria-label': 'Resume source (Typst)' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latestOnChange.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
    // Uncontrolled: created once with the first value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const editor = view.current
    if (editor) editor.dispatch(setDiagnostics(editor.state, diagnostics.map((d) => toLint(editor.state, d))))
  }, [diagnostics])

  return <div ref={host} className="typst-source" />
}
