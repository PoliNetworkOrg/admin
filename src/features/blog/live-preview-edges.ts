import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type EditorState, type SelectionRange } from "@codemirror/state"
import type { DecorationSet } from "@codemirror/view"

import { hidden } from "./live-preview-decorations"

/** What can start a line before its text: spaces, quotes, list marks, checkboxes and heading marks. */
const LINE_START = /^(?:\s|>|[-+*]\s|\d{1,9}[.)]\s|\[[ xX]\]\s|#{1,6}\s)*$/
const INLINE = new Set(["StrongEmphasis", "Emphasis", "Strikethrough", "InlineCode", "Link", "Autolink", "Escape"])

type Side = "start" | "end"

/** The hidden symbols of inline elements beside a position, from it outwards, each with its whole element. */
function symbolsBeside(state: EditorState, drawn: DecorationSet, position: number, side: Side) {
  const line = state.doc.lineAt(position)
  const ranges: { from: number; to: number }[] = []
  drawn.between(line.from, line.to, (from, to, value) => {
    if (value === hidden) ranges.push({ from, to })
  })
  // They don't always come in order.
  ranges.sort((a, b) => (side === "end" ? a.from - b.from : b.to - a.to))
  const found: { edge: number; from: number; to: number }[] = []
  let at = position
  for (const range of ranges) {
    if ((side === "end" ? range.from : range.to) !== at) continue
    const node = syntaxTree(state).resolveInner(range.from, 1)
    const element = node.name === "Escape" ? node : node.parent
    if (!element || node.name === "QuoteMark" || !INLINE.has(element.name)) break
    at = side === "end" ? range.to : range.from
    found.push({ edge: at, from: element.from, to: element.to })
  }
  const reaches = side === "end" ? at === line.to : LINE_START.test(state.sliceDoc(line.from, at))
  return reaches ? found : []
}

/**
 * Past the hidden symbols at the edge of a line: the end of its visible text is not yet the end of the line, and what
 * is written there would go into the link or the bold before it. A selection takes only the symbols of elements that
 * it covers from the other side too: a word selected inside its bold stays inside.
 */
function outOfSymbols(state: EditorState, drawn: DecorationSet, range: SelectionRange): SelectionRange {
  const past = (position: number, side: Side, covered: (element: { from: number; to: number }) => boolean) => {
    for (const symbol of symbolsBeside(state, drawn, position, side)) {
      if (!covered(symbol)) break
      position = symbol.edge
    }
    return position
  }
  // Kept, or Up and Down would forget the column they started from.
  const { goalColumn } = range
  const bidiLevel = range.bidiLevel ?? undefined
  if (range.empty) {
    const end = past(range.head, "end", () => true)
    const position = end === range.head ? past(range.head, "start", () => true) : end
    if (position === range.head) return range
    return EditorSelection.cursor(position, end === range.head ? 1 : -1, bidiLevel, goalColumn)
  }
  const from = past(range.from, "start", (element) => range.to >= element.to)
  const to = past(range.to, "end", (element) => range.from <= element.from)
  if (from === range.from && to === range.to) return range
  return range.anchor < range.head
    ? EditorSelection.range(from, to, goalColumn, bidiLevel)
    : EditorSelection.range(to, from, goalColumn, bidiLevel)
}

/** The selection with its ends out of the symbols hidden at the edges of lines; the same one when none is there. */
export function outsideHiddenEdges(state: EditorState, drawn: DecorationSet, selection: EditorSelection) {
  const ranges = selection.ranges.map((range) => outOfSymbols(state, drawn, range))
  return ranges.every((range, index) => range === selection.ranges[index])
    ? selection
    : EditorSelection.create(ranges, selection.mainIndex)
}
