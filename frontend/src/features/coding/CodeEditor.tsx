import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'
import type { CodingLanguage } from '../../types'
import { loadLanguage } from './codingLanguages'

// Colors come from the app's CSS variables, so the editor follows light and dark mode.
const appTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '14px', backgroundColor: 'var(--coding-editor-bg)', color: 'var(--aivana-color-text-primary)' },
  '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', caretColor: 'var(--aivana-color-text-primary)' },
  '.cm-gutters': { backgroundColor: 'var(--coding-editor-bg)', color: 'var(--aivana-color-text-secondary)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--coding-editor-active)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto' },
})

// Syntax colors as CSS variables (set in coding.css for light and dark), replacing the
// built-in light-only palette.
const appHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.modifier], color: 'var(--code-keyword)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--code-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--code-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.definition(tags.variableName)], color: 'var(--code-function)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--code-type)' },
  { tag: [tags.operator, tags.punctuation], color: 'var(--code-punctuation)' },
])

/**
 * A code editor (CodeMirror 6). Uncontrolled: `value` is only read when it is created,
 * and every edit is reported through `onChange`. Tab indents; Escape then Tab leaves.
 */
export default function CodeEditor({
  value,
  language,
  onChange,
  label,
}: {
  value: string
  language: CodingLanguage
  onChange: (code: string) => void
  label: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const languageSlot = useRef(new Compartment())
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
          indentUnit.of('    '), // 4 spaces, the usual style in these languages
          languageSlot.current.of([]),
          appTheme,
          syntaxHighlighting(appHighlight),
          EditorView.contentAttributes.of({ 'aria-label': label }),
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
    // Created once; later `value`s are ignored on purpose (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let current = true
    void loadLanguage(language).then((support) => {
      if (current && view.current) {
        view.current.dispatch({ effects: languageSlot.current.reconfigure(support ?? []) })
      }
    })
    return () => {
      current = false
    }
  }, [language])

  return <div ref={host} className="code-editor" />
}
