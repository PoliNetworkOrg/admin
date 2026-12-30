import { Toolbar } from "@base-ui/react/toolbar"
import type { EditorView } from "@codemirror/view"
import {
  Bold,
  Code,
  Hash,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  type LucideIcon,
  Table,
  TextQuote,
} from "lucide-react"
import type { RefObject } from "react"

import { buttonMotion, Hint, useModifierKey } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import {
  insertLink,
  insertTable,
  toggleBold,
  toggleBulletList,
  toggleCode,
  toggleHeading,
  toggleItalic,
  toggleNumberedList,
  toggleQuote,
} from "./markdown-commands"
import type { EditorMode } from "./use-editor-mode"

export type MarkdownAction = {
  id: string
  label: string
  icon: LucideIcon
  /** A CodeMirror key ("Mod-b"): it works while the text has the focus. */
  shortcut?: string
  /** Changes the text, or opens what will; false when it can't here. */
  run: (view: EditorView) => boolean
}

/** The toolbar's buttons, in the groups its separators divide. */
export const MARKDOWN_ACTIONS: readonly (readonly MarkdownAction[])[] = [
  [
    { id: "heading", label: "Titolo", icon: Heading2, shortcut: "Mod-Alt-2", run: toggleHeading(2) },
    { id: "subheading", label: "Sottotitolo", icon: Heading3, shortcut: "Mod-Alt-3", run: toggleHeading(3) },
  ],
  [
    { id: "bold", label: "Grassetto", icon: Bold, shortcut: "Mod-b", run: toggleBold },
    { id: "italic", label: "Corsivo", icon: Italic, shortcut: "Mod-i", run: toggleItalic },
    { id: "link", label: "Link", icon: Link2, shortcut: "Mod-k", run: insertLink },
    { id: "code", label: "Codice", icon: Code, shortcut: "Mod-e", run: toggleCode },
  ],
  [
    { id: "bullets", label: "Elenco puntato", icon: List, shortcut: "Mod-Shift-8", run: toggleBulletList },
    { id: "numbers", label: "Elenco numerato", icon: ListOrdered, shortcut: "Mod-Shift-7", run: toggleNumberedList },
    { id: "quote", label: "Citazione", icon: TextQuote, shortcut: "Mod-Shift-9", run: toggleQuote },
    { id: "table", label: "Tabella", icon: Table, run: insertTable },
  ],
]

/** One stop for Tab, then the arrow keys move between the buttons. The last one shows the Markdown as it is written. */
export function MarkdownToolbar({
  view,
  actions,
  label,
  mode,
  onModeChange,
}: {
  view: RefObject<EditorView | null>
  actions: readonly (readonly MarkdownAction[])[]
  label: string
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
}) {
  const modifier = useModifierKey()
  return (
    <Toolbar.Root aria-label={label} className="flex items-start gap-0.5 border-b border-(--pn-line) px-1.5 py-1">
      {/* The padding is room for the focus ring, which would be cut off too. */}
      <div className="-m-1 min-w-0 flex-1 overflow-hidden p-1">
        {/* A group's separator is on its left, cut off at the start of every row. */}
        <div className="-ml-2.75 flex flex-wrap gap-y-0.5">
          {actions.map((group) => (
            <Toolbar.Group key={group[0]?.id} className="flex items-center gap-0.5">
              <Toolbar.Separator className="mx-1 h-5 w-px bg-(--pn-line)" />
              {group.map((action) => (
                <Hint key={action.id} label={hint(action, modifier)}>
                  <Toolbar.Button
                    aria-label={action.label}
                    onClick={() => {
                      if (!view.current) return
                      action.run(view.current)
                      view.current.focus()
                    }}
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className={cn(buttonMotion, "text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg)")}
                      />
                    }
                  >
                    <action.icon aria-hidden strokeWidth={1.75} className="size-4.5" />
                  </Toolbar.Button>
                </Hint>
              ))}
            </Toolbar.Group>
          ))}
        </div>
      </div>
      <Hint label={mode === "source" ? "Mostra il testo formattato" : "Mostra il Markdown"}>
        <Toolbar.Button
          aria-label="Sorgente Markdown"
          aria-pressed={mode === "source"}
          onClick={() => onModeChange(mode === "source" ? "live" : "source")}
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn(
                buttonMotion,
                "text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg) aria-pressed:bg-(--pn-accent-soft) aria-pressed:text-(--pn-accent)"
              )}
            />
          }
        >
          <Hash aria-hidden strokeWidth={1.75} className="size-4.5" />
        </Toolbar.Button>
      </Hint>
    </Toolbar.Root>
  )
}

const KEY_NAMES = new Map([
  ["Alt", "Alt"],
  ["Shift", "Maiusc"],
])

/** "Grassetto (Ctrl+B)". */
function hint({ label, shortcut }: MarkdownAction, modifier: string) {
  if (!shortcut) return label
  const keys = shortcut.split("-").map((key) => (key === "Mod" ? modifier : (KEY_NAMES.get(key) ?? key.toUpperCase())))
  return `${label} (${keys.join("+")})`
}
