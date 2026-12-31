import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete"
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { type Diagnostic, setDiagnostics } from "@codemirror/lint"
import { searchKeymap } from "@codemirror/search"
import { Compartment, EditorState, type Extension } from "@codemirror/state"
import { drawSelection, EditorView, keymap, placeholder } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { type Ref, useEffect, useImperativeHandle, useRef } from "react"

import { ITALIAN_PHRASES } from "@/features/regulations/editor/code-editor"
import { editorTheme } from "@/features/regulations/editor/editor-theme"

import { problemText } from "./blog-format"
import type { PostIssue } from "./blog.validation"
import { livePreview, openLinks } from "./live-preview"
import { MARKDOWN_ACTIONS, type MarkdownAction, MarkdownToolbar } from "./markdown-toolbar"
import { useEditorMode } from "./use-editor-mode"

export type MarkdownEditorHandle = {
  focus: () => void
  /** Puts the cursor on a line, from 1, and brings it into view. */
  revealLine: (line: number) => void
}

const NO_EXTENSIONS: Extension = []
const NO_ACTIONS: readonly (readonly MarkdownAction[])[] = []

function shortcuts(actions: readonly (readonly MarkdownAction[])[]) {
  return keymap.of(actions.flat().flatMap(({ shortcut, run }) => (shortcut ? [{ key: shortcut, run }] : [])))
}

/**
 * A post's body in Markdown, formatted while it is written or as plain source, with its toolbar. It starts from
 * `initialValue` and keeps the text itself: give it a new `key` to start from another one. `actions` are the toolbar's
 * buttons, with their shortcuts, and `extensions` are added to the editor's own: both may change while it is open, so
 * keep the same value between renders.
 */
export function MarkdownEditor({
  initialValue,
  onChange,
  label,
  lang,
  describedBy,
  readOnly,
  issues,
  actions = MARKDOWN_ACTIONS,
  extensions = NO_EXTENSIONS,
  handle,
}: {
  initialValue: string
  onChange: (value: string) => void
  label: string
  lang: string
  describedBy?: string
  readOnly: boolean
  issues: readonly PostIssue[]
  actions?: readonly (readonly MarkdownAction[])[]
  extensions?: Extension
  handle?: Ref<MarkdownEditorHandle>
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const parts = useRef({ extra: new Compartment(), mode: new Compartment(), attributes: new Compartment() })
  const [mode, setMode] = useEditorMode()
  const latest = useRef(onChange)
  const initial = useRef(initialValue)
  useEffect(() => {
    latest.current = onChange
  })

  // One view for as long as the component is mounted; the effects below reconfigure it.
  useEffect(() => {
    if (!host.current) return
    const created = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          // First: the default keys use some of the toolbar's.
          parts.current.extra.of([]),
          keymap.of([...closeBracketsKeymap, ...historyKeymap, ...searchKeymap, ...defaultKeymap]),
          history(),
          drawSelection(),
          closeBrackets(),
          EditorView.lineWrapping,
          // The syntax of posts: GFM alone, without the extra marks of CodeMirror's Markdown.
          markdown({
            base: markdownLanguage,
            extensions: { remove: ["Subscript", "Superscript", "Emoji"] },
            completeHTMLTags: false,
          }),
          syntaxHighlighting(markdownHighlight),
          openLinks,
          editorTheme,
          parts.current.mode.of([]),
          placeholder("Scrivi qui il testo del post, in Markdown…"),
          EditorState.phrases.of(ITALIAN_PHRASES),
          parts.current.attributes.of([]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current(update.state.sliceDoc())
          }),
        ],
      }),
    })
    view.current = created
    return () => {
      // Kept for a mount of the same component again (React's strict mode).
      initial.current = created.state.sliceDoc()
      created.destroy()
      view.current = null
    }
  }, [])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.extra.reconfigure([extensions, shortcuts(actions)]) })
  }, [extensions, actions])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.mode.reconfigure(mode === "live" ? livePreview : []) })
  }, [mode])

  useEffect(() => {
    view.current?.dispatch({
      effects: parts.current.attributes.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({
          "aria-label": label,
          "aria-readonly": String(readOnly),
          ...(describedBy && { "aria-describedby": describedBy }),
          lang,
          spellcheck: "true",
          autocorrect: "on",
          autocapitalize: "sentences",
        }),
      ]),
    })
  }, [readOnly, label, lang, describedBy])

  useEffect(() => {
    if (!view.current) return
    const { doc } = view.current.state
    const diagnostics = issues.map((issue): Diagnostic => {
      const { from, to } = doc.line(Math.min(issue.line, doc.lines))
      return { from, to, severity: "error", message: problemText(issue.problem) }
    })
    view.current.dispatch(setDiagnostics(view.current.state, diagnostics))
  }, [issues])

  useImperativeHandle(handle, () => ({
    focus: () => view.current?.focus(),
    revealLine(line) {
      const current = view.current
      if (!current) return
      const { from } = current.state.doc.line(Math.min(line, current.state.doc.lines))
      current.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: "center" }) })
      current.focus()
    },
  }))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <MarkdownToolbar
        view={view}
        actions={readOnly ? NO_ACTIONS : actions}
        label={`Formattazione: ${label}`}
        mode={mode}
        onModeChange={setMode}
      />
      <div ref={host} data-private="" className="min-h-0 flex-1 overflow-hidden" />
    </div>
  )
}

const markdownHighlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--pn-fg)", fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.labelName], color: "var(--pn-accent)" },
  { tag: tags.url, color: "var(--pn-fg-muted)" },
  { tag: tags.monospace, color: "var(--pn-warning-fg)" },
  { tag: tags.quote, color: "var(--pn-fg-muted)" },
  { tag: [tags.processingInstruction, tags.contentSeparator], color: "var(--pn-fg-subtle)" },
])
