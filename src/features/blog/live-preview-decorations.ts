import { syntaxTree } from "@codemirror/language"
import type { EditorSelection, EditorState, Line, Range, Text } from "@codemirror/state"
import { Decoration, type DecorationSet, type EditorView, WidgetType } from "@codemirror/view"

/**
 * What the Live Preview draws over a post's Markdown: only decorations, so the text stays what was typed. A symbol is
 * hidden unless the selection touches its element, or its line for headings and quotes. A list's mark comes back only
 * when the cursor goes into it, so a checkbox stays one while its text is written.
 */

type SyntaxNode = ReturnType<typeof syntaxTree>["topNode"]

class BulletWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const bullet = document.createElement("span")
    bullet.className = "cm-md-mark cm-md-bullet"
    bullet.textContent = "•"
    return bullet
  }
  ignoreEvent() {
    return false
  }
}

class SeparatorWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const separator = document.createElement("span")
    separator.className = "cm-md-separator"
    separator.setAttribute("role", "separator")
    return separator
  }
  ignoreEvent() {
    return false
  }
}

/** A task's checkbox: it writes the `x` between the brackets, or takes it away. */
class TaskWidget extends WidgetType {
  readonly checked: boolean
  readonly text: string
  readonly readOnly: boolean
  /** From the start of the widget to the character between the brackets. */
  readonly offset: number

  constructor(task: { checked: boolean; text: string; readOnly: boolean; offset: number }) {
    super()
    this.checked = task.checked
    this.text = task.text
    this.readOnly = task.readOnly
    this.offset = task.offset
  }
  eq(other: TaskWidget) {
    return (
      other.checked === this.checked &&
      other.text === this.text &&
      other.readOnly === this.readOnly &&
      other.offset === this.offset
    )
  }
  toDOM(view: EditorView) {
    // The label makes the target as big as the mark's space.
    const label = document.createElement("label")
    label.className = "cm-md-mark cm-md-task"
    const box = label.appendChild(document.createElement("input"))
    box.type = "checkbox"
    this.draw(label, box)
    // The cursor stays where it is, and so does a phone's keyboard.
    label.addEventListener("mousedown", (event) => event.preventDefault())
    box.addEventListener("change", () => {
      const at = view.posAtDOM(label) + Number(label.dataset.offset)
      view.dispatch({
        changes: { from: at, to: at + 1, insert: box.checked ? "x" : " " },
        userEvent: "input.format",
      })
    })
    return label
  }
  updateDOM(label: HTMLElement) {
    const box = label.querySelector("input")
    if (!box) return false
    this.draw(label, box)
    return true
  }
  private draw(label: HTMLElement, box: HTMLInputElement) {
    label.dataset.offset = String(this.offset)
    box.checked = this.checked
    box.disabled = this.readOnly
    box.setAttribute("aria-label", `Fatto: ${this.text}`)
  }
}

export const hidden = Decoration.replace({})
const bullet = Decoration.replace({ widget: new BulletWidget() })
const separator = Decoration.replace({ widget: new SeparatorWidget() })
const listMark = Decoration.mark({ class: "cm-md-mark" })
const inlineCode = Decoration.mark({ class: "cm-md-code" })
const codeInfo = Decoration.mark({ class: "cm-md-code-info" })
const link = Decoration.mark({ class: "cm-md-link" })

const HEADING = /^(?:ATX|Setext)Heading([1-6])$/
/** Formatted text between its two marks, each a child with this name. */
const INLINE_MARKS = new Map([
  ["StrongEmphasis", "EmphasisMark"],
  ["Emphasis", "EmphasisMark"],
  ["Strikethrough", "StrikethroughMark"],
  ["InlineCode", "CodeMark"],
])

type DrawnLine = {
  line: Line
  classes: Set<string>
  /** Quotes and lists it is in. */
  quotes: number
  lists: number
  /** List marks at its start. */
  marks: number
  /** Where its text starts, after the marks of its quotes. */
  start: number
  /** Columns of space at its start that only say which list item it belongs to. */
  indent: number
}

/** Where a link's address is written, in the link or in the definition it names; null for a link without one. */
function addressNode(state: EditorState, node: SyntaxNode): SyntaxNode | null {
  if (node.name === "URL") return node
  const own = node.getChild("URL")
  if (own || node.name !== "Link") return own
  const label = node.getChild("LinkLabel")
  const isNamed = label && state.sliceDoc(label.from, label.to) !== "[]"
  // `[text]` and `[text][]` are named by their text.
  const key = labelKey(
    isNamed ? state.sliceDoc(label.from, label.to) : state.sliceDoc(node.from, label?.from ?? node.to)
  )
  const definitions = syntaxTree(state).topNode.getChildren("LinkReference")
  const definition = definitions.find((candidate) => {
    const name = candidate.getChild("LinkLabel")
    return name && labelKey(state.sliceDoc(name.from, name.to)) === key
  })
  // `[^1]` is a note, which CodeMirror's Markdown reads as a link.
  return key.startsWith("[^") ? null : (definition?.getChild("URL") ?? null)
}

/** The visible ranges as whole lines, each line in one of them: a very long line is visible in more than one part. */
function wholeLines(doc: Text, visible: readonly { from: number; to: number }[]) {
  const parts: { from: number; to: number }[] = []
  for (const range of visible) {
    const from = doc.lineAt(range.from).from
    const { to } = doc.lineAt(range.to)
    const last = parts.at(-1)
    if (last && from <= last.to) last.to = Math.max(last.to, to)
    else parts.push({ from, to })
  }
  return parts
}

/** How many of a line's spaces, from `start`, take up `columns`: a tab reaches the next multiple of four. */
function spacesIn(text: string, start: number, columns: number) {
  let column = 0
  let end = Number.POSITIVE_INFINITY
  for (let at = 0; at < text.length; at++) {
    if (at === start) end = column + columns
    if (at >= start && (column >= end || !/[ \t]/.test(text.charAt(at)))) return at - start
    column += text[at] === "\t" ? 4 - (column % 4) : 1
  }
  return text.length - start
}

const labelKey = (label: string) => label.replace(/\s+/g, " ").toLowerCase()

/** The address of the link at a position, as it is written; null when there is none. */
export function linkAt(state: EditorState, position: number): string | null {
  const tree = syntaxTree(state)
  return linkAround(state, tree.resolveInner(position, 1)) ?? linkAround(state, tree.resolveInner(position, -1))
}

function linkAround(state: EditorState, inner: SyntaxNode): string | null {
  for (let node: SyntaxNode | null = inner; node; node = node.parent) {
    if (node.name === "Image" || node.name === "LinkReference") return null
    if (node.name !== "Link" && node.name !== "Autolink" && node.name !== "URL") continue
    if (node.name === "URL" && (node.parent?.name === "Link" || node.parent?.name === "Autolink")) continue
    const address = addressNode(state, node)
    if (!address) return null
    const text = state
      .sliceDoc(address.from, address.to)
      .replace(/^<(.*)>$/, "$1")
      .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    if (node.name === "Link") return text
    if (/^www\./i.test(text)) return `http://${text}`
    return /^[^:/]+@/.test(text) ? `mailto:${text}` : text
  }
  return null
}

/**
 * The decorations for the `visible` ranges. `selection` is where the symbols show: null when nobody is writing, and
 * then none does.
 */
export function drawMarkdown(
  state: EditorState,
  visible: readonly { from: number; to: number }[],
  selection: EditorSelection | null
): DecorationSet {
  const { doc } = state
  /** By place: an element across two visible parts is met twice. */
  const drawn = new Map<string, Range<Decoration>>()
  const lines = new Map<number, DrawnLine>()

  function add(from: number, to: number, decoration: Decoration) {
    if (from < to) drawn.set(`${from}-${to}-${decoration.spec.class ?? ""}`, decoration.range(from, to))
  }
  const touches = (from: number, to: number) =>
    selection?.ranges.some((range) => range.from <= to && range.to >= from) ?? false
  /** The selection has something before `to`: a cursor right after a list's mark is already in the text. */
  const isIn = (from: number, to: number) =>
    selection?.ranges.some((range) => range.from < to && range.to >= from) ?? false

  function lineOf(position: number) {
    const line = doc.lineAt(position)
    let entry = lines.get(line.from)
    if (!entry) {
      entry = { line, classes: new Set(), quotes: 0, lists: 0, marks: 0, start: line.from, indent: 0 }
      lines.set(line.from, entry)
    }
    return entry
  }
  /** The lines of a node that are visible. */
  function linesOf(node: { from: number; to: number }, range: { from: number; to: number }) {
    const found: DrawnLine[] = []
    for (let at = Math.max(node.from, range.from); at <= Math.min(node.to, range.to);) {
      const entry = lineOf(at)
      found.push(entry)
      at = entry.line.to + 1
    }
    return found
  }

  function heading(node: SyntaxNode, level: string, own: DrawnLine[]) {
    for (const { classes } of own) classes.add("cm-md-heading").add(`cm-md-heading-${level}`)
    const marks = node.getChildren("HeaderMark")
    const [first] = marks
    const last = marks.at(-1)
    if (!first || !last || touches(doc.lineAt(node.from).from, doc.lineAt(node.to).to)) return
    if (node.name.startsWith("Setext")) {
      add(last.from, last.to, hidden)
      lineOf(last.from).classes.add("cm-md-collapsed")
      return
    }
    const text = state.sliceDoc(first.to, node.to)
    const content = first.to + (text.length - text.trimStart().length)
    // Without a text yet, the mark is all there is to see.
    if (content >= node.to || content === last.from) return
    add(first.from, content, hidden)
    if (last.from > content) add(content + state.sliceDoc(content, last.from).trimEnd().length, node.to, hidden)
  }

  function listItem(node: SyntaxNode, own: DrawnLine[]) {
    const mark = node.getChild("ListMark")
    if (!mark) return
    for (const entry of own) entry.lists++
    const line = own.find((entry) => entry.line.from <= mark.from && entry.line.to >= mark.from)
    const task = node.getChild("Task")?.getChild("TaskMarker")
    const end = task?.to ?? mark.to
    // `-` alone may still become a separator, or a word.
    if (!/[ \t]/.test(state.sliceDoc(end, end + 1))) return
    const content = end + 1
    const start = line?.start ?? doc.lineAt(mark.from).from
    for (const entry of own) entry.indent = content - start
    // It starts above what is visible.
    if (!line) return
    line.marks++
    // Its own spaces, whatever their number.
    line.indent = Number.POSITIVE_INFINITY
    if (isIn(line.marks > 1 ? mark.from : line.start, content)) return add(mark.from, content, listMark)
    if (task) {
      const checked = state.sliceDoc(task.from + 1, task.from + 2).trim() !== ""
      const text = state.sliceDoc(content, line.line.to).trim()
      const widget = new TaskWidget({ checked, text, readOnly: state.readOnly, offset: task.from + 1 - mark.from })
      return add(mark.from, content, Decoration.replace({ widget }))
    }
    add(mark.from, content, node.parent?.name === "OrderedList" ? listMark : bullet)
  }

  function codeBlock(node: SyntaxNode, own: DrawnLine[]) {
    for (const { line, classes } of own) {
      classes.add("cm-md-code-block")
      if (line.from <= node.from) classes.add("cm-md-code-first")
      if (line.to >= node.to) classes.add("cm-md-code-last")
    }
    if (node.name === "CodeBlock" || touches(node.from, node.to)) return
    for (const mark of node.getChildren("CodeMark")) add(mark.from, mark.to, hidden)
    const info = node.getChild("CodeInfo")
    if (info) add(info.from, info.to, codeInfo)
  }

  /** The text of a link is what is left when its address is hidden; a link without one of the two stays as written. */
  function linked(node: SyntaxNode) {
    if (!addressNode(state, node)) return
    if (node.name === "URL") return add(node.from, node.to, link)
    const [open, close] = node.getChildren("LinkMark")
    if (!open || !close || !state.sliceDoc(open.to, close.from).trim()) return
    add(open.to, close.from, link)
    // A replaced range can't go over a line break.
    if (touches(node.from, node.to) || doc.lineAt(close.from).to < node.to) return
    add(open.from, open.to, hidden)
    add(close.from, node.to, hidden)
  }

  for (const range of wholeLines(doc, visible)) {
    let tableEnd = -1
    syntaxTree(state).iterate({
      from: range.from,
      to: range.to,
      enter(ref) {
        const { name, from, to } = ref
        if (name === "QuoteMark") {
          const line = lineOf(from)
          const end = to + (state.sliceDoc(to, to + 1) === " " ? 1 : 0)
          line.start = Math.max(line.start, end)
          if (!touches(line.line.from, line.line.to)) add(from, end, hidden)
          return true
        }
        // A table keeps its symbols, or its columns wouldn't line up.
        if (from < tableEnd) return true
        // Images are drawn on their own.
        if (name === "Image" || name === "LinkReference") return false
        const level = HEADING.exec(name)?.[1]
        if (level) heading(ref.node, level, linesOf(ref, range))
        else if (name === "Blockquote") for (const line of linesOf(ref, range)) line.quotes++
        else if (name === "ListItem") listItem(ref.node, linesOf(ref, range))
        else if (name === "FencedCode" || name === "CodeBlock") codeBlock(ref.node, linesOf(ref, range))
        else if (name === "Table") {
          tableEnd = to
          for (const { classes } of linesOf(ref, range)) classes.add("cm-md-table")
        } else if (name === "HorizontalRule") {
          const { line } = lineOf(from)
          if (!touches(line.from, line.to)) add(from, to, separator)
        } else if (name === "Link" || name === "Autolink") linked(ref.node)
        else if (name === "URL" && ref.node.parent?.name !== "Link" && ref.node.parent?.name !== "Autolink")
          linked(ref.node)
        else if (name === "Escape" && !touches(from, to)) add(from, from + 1, hidden)
        const mark = INLINE_MARKS.get(name)
        if (mark) {
          if (name === "InlineCode") add(from, to, inlineCode)
          if (!touches(from, to)) for (const node of ref.node.getChildren(mark)) add(node.from, node.to, hidden)
        }
        return true
      },
    })
  }

  for (const { line, classes, quotes, lists, marks, start, indent } of lines.values()) {
    const spaces = /^[ \t]*/.exec(line.text.slice(start - line.from))?.[0].length ?? 0
    const text = start + spacesIn(line.text, start - line.from, indent)
    if (start + spaces < line.to && !isIn(start, text)) add(start, text, hidden)
    if (quotes > 0) classes.add("cm-md-quote")
    if (lists > 0) classes.add("cm-md-list")
    if (classes.size > 0)
      drawn.set(
        `line-${line.from}`,
        Decoration.line({
          class: [...classes].join(" "),
          attributes: { style: `--quotes:${quotes};--lists:${lists};--marks:${marks}` },
        }).range(line.from)
      )
  }
  return Decoration.set([...drawn.values()], true)
}
