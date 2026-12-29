import { syntaxTree } from "@codemirror/language"
import {
  type EditorSelection,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state"
import {
  Decoration,
  type DecorationSet,
  EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view"

import { drawMarkdown, linkAt } from "./live-preview-decorations"
import { outsideHiddenEdges } from "./live-preview-edges"
import { linkTarget } from "./markdown-rules"

/** Draws again what waited for the pointer or for a composition to end. */
const redraw = StateEffect.define<null>()

/** What an editor shows now, for the filter below, which sees its state and not its view. */
const shownNow = StateField.define<{ decorations: DecorationSet }>({
  create: () => ({ decorations: Decoration.none }),
  update: (value) => value,
})

/** After a composition the editor takes its last text, up to this long later. */
const COMPOSITION_END_MS = 60

class LivePreview implements PluginValue {
  decorations: DecorationSet
  private readonly view: EditorView
  /** Where the symbols show; null until someone writes here. */
  private selection: EditorSelection | null = null
  /** Held down: symbols coming back would move the text under the pointer, and select some of it. */
  private pressed = false
  private readonly release = () => {
    if (!this.pressed) return
    this.pressed = false
    this.view.dispatch({ effects: redraw.of(null) })
  }

  constructor(view: EditorView) {
    this.view = view
    if (view.hasFocus) this.selection = view.state.selection
    this.decorations = this.draw()
    this.publish()
    const { ownerDocument } = view.dom
    ownerDocument.addEventListener("mouseup", this.release)
    ownerDocument.addEventListener("dragend", this.release)
    // A menu may keep the end of the press for itself.
    ownerDocument.addEventListener("contextmenu", this.release)
    ownerDocument.defaultView?.addEventListener("blur", this.release)
  }

  destroy() {
    const { ownerDocument } = this.view.dom
    ownerDocument.removeEventListener("mouseup", this.release)
    ownerDocument.removeEventListener("dragend", this.release)
    ownerDocument.removeEventListener("contextmenu", this.release)
    ownerDocument.defaultView?.removeEventListener("blur", this.release)
  }

  press() {
    this.pressed = true
  }

  /** The end of a composition may change nothing, and then no update comes by itself. */
  composed() {
    setTimeout(() => {
      if (this.view.dom.isConnected) this.view.dispatch({ effects: redraw.of(null) })
    }, COMPOSITION_END_MS)
  }

  update(update: ViewUpdate) {
    const { view, state } = update
    const redrawn = update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(redraw)))
    const changed =
      redrawn ||
      update.docChanged ||
      update.selectionSet ||
      update.viewportChanged ||
      update.focusChanged ||
      state.readOnly !== update.startState.readOnly ||
      syntaxTree(state) !== syntaxTree(update.startState)
    if (!changed) return
    if (this.pressed && !update.docChanged) this.selection = this.selection?.map(update.changes) ?? null
    // It stays where it was when the focus moves away, to the toolbar for example.
    else if (view.hasFocus || this.selection) this.selection = state.selection

    const drawn = this.draw()
    if (!view.composing) {
      this.decorations = drawn
      this.publish()
      return
    }
    // An accent or a word being composed lives in the page's own text: its line changes only once it is written.
    const line = state.doc.lineAt(state.selection.main.head)
    const isHere = (from: number, to: number) => from <= line.to && to >= line.from
    this.decorations = this.decorations.map(update.changes).update({
      filter: isHere,
      add: rangesOf(drawn, (from, to) => !isHere(from, to)),
      sort: true,
    })
    this.publish()
  }

  private publish() {
    const shown = this.view.state.field(shownNow, false)
    if (shown) shown.decorations = this.decorations
  }

  private draw() {
    return drawMarkdown(this.view.state, this.view.visibleRanges, this.selection)
  }
}

function rangesOf(set: DecorationSet, keep: (from: number, to: number) => boolean) {
  const ranges = []
  for (const cursor = set.iter(); cursor.value; cursor.next())
    if (keep(cursor.from, cursor.to)) ranges.push(cursor.value.range(cursor.from, cursor.to))
  return ranges
}

const plugin = ViewPlugin.fromClass(LivePreview, {
  decorations: (value) => value.decorations,
  eventObservers: {
    mousedown(event) {
      if (event.button === 0) this.press()
    },
    compositionend() {
      this.composed()
    },
  },
})

/** Only where someone put the cursor: a search, or a button of the toolbar, selects exactly what it means to. */
const edges = EditorState.transactionFilter.of((transaction) => {
  const event = transaction.annotation(Transaction.userEvent)
  if (!transaction.selection || transaction.docChanged || (event !== "select" && event !== "select.pointer"))
    return transaction
  const { startState, selection } = transaction
  const shown = startState.field(shownNow, false)
  const outside = shown && outsideHiddenEdges(startState, shown.decorations, selection)
  return outside && outside !== selection ? [transaction, { selection: outside, sequential: true }] : transaction
})

/** The space of a list's mark. */
const MARK = "24px"
/** What a hidden symbol leaves in the page: an empty element, between the two images CodeMirror puts around it. */
const HIDDEN = "span[contenteditable=false]:empty:not([class])"

const theme = EditorView.theme({
  ".cm-line": { overflowWrap: "anywhere" },
  // Out of the text's flow, or a line could break between a word and the comma after it.
  [`.cm-widgetBuffer:not(:first-child):has(+ ${HIDDEN}), .cm-widgetBuffer:not(:first-child) + ${HIDDEN} + .cm-widgetBuffer`]:
    { position: "absolute" },
  ".cm-md-heading": { fontWeight: "600", letterSpacing: "-0.01em" },
  ".cm-md-heading-1, .cm-md-heading-2": { fontSize: "22px", lineHeight: "1.45", paddingTop: "10px" },
  ".cm-md-heading-3": { fontSize: "18px", lineHeight: "1.5", paddingTop: "6px" },
  ".cm-md-heading-4": { fontSize: "16px" },
  ".cm-md-heading-6": { color: "var(--pn-fg-muted)" },
  ".cm-md-collapsed": { fontSize: "0", lineHeight: "6px" },
  // The marks hang before the text, which lines up after a wrap too.
  ".cm-line.cm-md-list, .cm-line.cm-md-quote": {
    paddingLeft: `calc(16px + var(--quotes) * 16px + var(--lists) * ${MARK})`,
    textIndent: `calc(var(--marks) * -${MARK})`,
  },
  ".cm-md-mark": { display: "inline-block", minWidth: MARK, textIndent: "0", color: "var(--pn-fg-muted)" },
  ".cm-md-bullet": { paddingLeft: "6px", boxSizing: "border-box" },
  ".cm-md-task": { cursor: "pointer" },
  ".cm-md-task input": {
    width: "15px",
    height: "15px",
    margin: "0",
    verticalAlign: "-2px",
    accentColor: "var(--pn-accent)",
    cursor: "inherit",
  },
  ".cm-md-quote": {
    color: "var(--pn-fg-muted)",
    background:
      "repeating-linear-gradient(to right, var(--pn-line-strong) 0 3px, transparent 3px 16px) 16px 0 / calc(var(--quotes) * 16px) 100% no-repeat",
  },
  ".cm-md-code, .cm-md-code-block, .cm-md-table": { fontFamily: "var(--font-mono)" },
  ".cm-md-code": {
    fontSize: "0.88em",
    padding: "2px 4px",
    borderRadius: "var(--pn-r-1)",
    backgroundColor: "var(--pn-muted)",
  },
  ".cm-md-code span, .cm-md-code-block span": { color: "inherit" },
  ".cm-md-code-block": { fontSize: "13px", backgroundColor: "var(--pn-muted)" },
  ".cm-md-code-first": { borderRadius: "var(--pn-r-3) var(--pn-r-3) 0 0" },
  ".cm-md-code-last": { borderRadius: "0 0 var(--pn-r-3) var(--pn-r-3)" },
  ".cm-md-code-block .cm-md-code-info": { fontSize: "11px", color: "var(--pn-fg-muted)" },
  ".cm-md-table": { fontSize: "13px" },
  ".cm-md-link, .cm-md-link span": { color: "var(--pn-accent)" },
  ".cm-md-link": { textDecoration: "underline", textUnderlineOffset: "3px" },
  ".cm-md-separator": {
    display: "inline-block",
    width: "100%",
    verticalAlign: "middle",
    borderTop: "1px solid var(--pn-line-strong)",
  },
})

/** Formats a post's Markdown while it is written, as Obsidian's Live Preview does. The text itself never changes. */
export const livePreview: Extension = [
  shownNow,
  edges,
  plugin,
  theme,
  EditorView.contentAttributes.of({ "data-mode": "visual" }),
]

/** Ctrl and a click opens a link, Cmd on Apple's: there, Ctrl and a click is the other button's. */
export const openLinks: Extension = EditorView.domEventHandlers({
  mousedown(event, view) {
    const apple = /Mac|iPhone|iPad/.test(window.navigator.userAgent)
    if (event.button !== 0 || !(apple ? event.metaKey : event.ctrlKey)) return false
    // Beside a line's text the nearest position is still the link at its end.
    if (event.target instanceof Element && event.target.classList.contains("cm-line")) return false
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
    const address = position === null ? null : linkAt(view.state, position)
    const target = address && linkTarget(address)
    if (!target) return false
    window.open(target, "_blank", "noopener,noreferrer")
    return true
  },
})
