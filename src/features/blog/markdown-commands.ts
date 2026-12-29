import { type ChangeSpec, EditorSelection, type EditorState, type Line, type StateCommand } from "@codemirror/state"

/**
 * The toolbar's edits on Markdown text, as CodeMirror commands: each works on every selection, and pressing it again
 * takes back what it did.
 */

/** A list, quote or heading mark at the start of a line, which formatting goes after. */
const PREFIX = /^[ \t]*(?:>[ \t]?)*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|#{1,6}[ \t]+)?/

function selectedLines(state: EditorState, from: number, to: number) {
  const first = state.doc.lineAt(from).number
  const last = state.doc.lineAt(to)
  // A selection that ends at a line's start doesn't include that line.
  const end = to > from && last.from === to ? last.number - 1 : last.number
  return Array.from({ length: end - first + 1 }, (_, index): Line => state.doc.line(first + index))
}

/** How many of a text's `mark` characters touch `position`, before or after it. */
function runLength(state: EditorState, position: number, mark: string, direction: -1 | 1) {
  let length = 0
  while (true) {
    const at = direction === 1 ? position + length : position - length - 1
    if (at < 0 || state.sliceDoc(at, at + 1) !== mark) return length
    length++
  }
}

/** Whether a run of marks includes this one: `***` is both bold and italic. */
function hasMark(length: number, size: number) {
  if (size === 2) return length >= 2
  return length % 2 === 1
}

/** Wraps the selection in `mark`, or unwraps it: `**` bold, `*` italic. */
function toggleInline(mark: "**" | "*"): StateCommand {
  const character = mark.slice(0, 1)
  const size = mark.length
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const spec = state.changeByRange((range) => {
      const outside = Math.min(runLength(state, range.from, character, -1), runLength(state, range.to, character, 1))
      if (hasMark(outside, size)) {
        const changes = [
          { from: range.from - size, to: range.from },
          { from: range.to, to: range.to + size },
        ]
        return { changes, range: EditorSelection.range(range.from - size, range.to - size) }
      }
      if (range.empty)
        return { changes: { from: range.from, insert: mark + mark }, range: EditorSelection.cursor(range.from + size) }

      // Each line on its own: marks don't reach across paragraphs or list items.
      const pieces = selectedLines(state, range.from, range.to).flatMap((line) => {
        const start = Math.max(range.from, line.from + (PREFIX.exec(line.text)?.[0].length ?? 0))
        const text = state.sliceDoc(start, Math.min(range.to, line.to))
        const from = start + (text.length - text.trimStart().length)
        const to = from + text.trim().length
        return to > from ? [{ from, to }] : []
      })
      if (pieces.length === 0) return { range }
      const wrapped = pieces.every(({ from, to }) => {
        const inside = Math.min(runLength(state, from, character, 1), runLength(state, to, character, -1))
        return hasMark(inside, size) && to - from > size * 2
      })
      const changes = pieces.flatMap(({ from, to }): ChangeSpec[] =>
        wrapped
          ? [
              { from, to: from + size },
              { from: to - size, to },
            ]
          : [
              { from, insert: mark },
              { from: to, insert: mark },
            ]
      )
      const set = state.changes(changes)
      const first = pieces[0]?.from ?? range.from
      const last = pieces.at(-1)?.to ?? range.to
      // One piece keeps its text selected, inside the marks: pressing again takes them back.
      const single = pieces.length === 1 && !wrapped
      return {
        changes,
        range: EditorSelection.range(set.mapPos(first, single ? 1 : -1), set.mapPos(last, single ? -1 : 1)),
      }
    })
    dispatch(state.update(spec, { userEvent: "input.format", scrollIntoView: true }))
    return true
  }
}

export const toggleBold = toggleInline("**")
export const toggleItalic = toggleInline("*")

/** Rewrites the start of each selected line; `rewrite` gets the lines with text, or the only one there is. */
function rewriteLines(rewrite: (lines: { text: string; indent: string }[]) => string[]): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const changes = new Map<number, ChangeSpec>()
    for (const range of state.selection.ranges) {
      const all = selectedLines(state, range.from, range.to)
      const lines = all.length > 1 ? all.filter((line) => line.text.trim()) : all
      const rewritten = rewrite(
        lines.map(({ text }) => ({ text: text.trimStart(), indent: /^[ \t]*/.exec(text)?.[0] ?? "" }))
      )
      for (const [index, line] of lines.entries()) {
        const next = rewritten[index] ?? line.text
        if (next === line.text) continue
        // Only the start changes, so the cursor keeps its place in the text.
        let kept = 0
        while (kept < Math.min(next.length, line.text.length) && next.at(-1 - kept) === line.text.at(-1 - kept)) kept++
        changes.set(line.from, {
          from: line.from,
          to: line.to - kept,
          insert: next.slice(0, next.length - kept),
        })
      }
    }
    const set = state.changes([...changes.values()])
    dispatch(
      state.update({
        changes: set,
        selection: state.selection.map(set, 1),
        userEvent: "input.format",
        scrollIntoView: true,
      })
    )
    return true
  }
}

const BULLET = /^[-+*][ \t]+(?:\[[ xX]\][ \t]+)?/
const NUMBER = /^\d{1,9}[.)][ \t]+/
const HEADING = /^#{1,6}[ \t]+/
const QUOTE = /^>[ \t]?/

/** Makes each line start with its mark, or takes the marks away when every line has one. */
function toggleLines(mark: RegExp, others: readonly RegExp[], insert: (index: number) => string): StateCommand {
  return rewriteLines((lines) => {
    const all = lines.every(({ text }) => mark.test(text))
    return lines.map(({ text, indent }, index) => {
      if (all) return indent + text.replace(mark, "")
      const bare = others.reduce((rest, other) => rest.replace(other, ""), text.replace(mark, ""))
      return indent + insert(index) + bare
    })
  })
}

export const toggleBulletList = toggleLines(BULLET, [NUMBER, HEADING], () => "- ")
export const toggleNumberedList = toggleLines(NUMBER, [BULLET, HEADING], (index) => `${index + 1}. `)
export const toggleQuote = toggleLines(QUOTE, [], () => "> ")

/** Level 2 to 6: the title is the page's level 1. */
export function toggleHeading(level: 2 | 3): StateCommand {
  const mark = `${"#".repeat(level)} `
  return rewriteLines((lines) => {
    const all = lines.every(({ text }) => text.startsWith(mark))
    return lines.map(({ text }) => (all ? "" : mark) + text.replace(HEADING, ""))
  })
}

const ADDRESS = /^(?:https?:\/\/|mailto:)\S+$/i

/** `[text](…)`, with the cursor where something is still missing: the address, or the text of a selected address. */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const spec = state.changeByRange((range) => {
    const selected = state.sliceDoc(range.from, range.to)
    const isAddress = ADDRESS.test(selected)
    const insert = isAddress ? `[](${selected})` : `[${selected}]()`
    const offset = isAddress || range.empty ? 1 : insert.length - 1
    return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(range.from + offset) }
  })
  dispatch(state.update(spec, { userEvent: "input.format", scrollIntoView: true }))
  return true
}

const FENCE = /^ {0,3}(`{3,})([^`]*)$/

/** The two fences right around these lines, if they are the whole of one block: read from the top, where fences pair up. */
function fencesAround(state: EditorState, first: number, last: number) {
  let open: { number: number; length: number } | null = null
  for (let number = 1; number <= Math.min(last + 1, state.doc.lines); number++) {
    const [, mark, info] = FENCE.exec(state.doc.line(number).text) ?? []
    if (!mark) continue
    if (!open) open = { number, length: mark.length }
    else if (mark.length >= open.length && !info?.trim()) {
      if (open.number === first - 1 && number === last + 1) return [state.doc.line(first - 1), state.doc.line(last + 1)]
      open = null
    }
  }
  return null
}

const backtickRuns = (text: string) => (text.match(/`+/g) ?? []).map((run) => run.length)

/** How far the marks of inline code right around the selection reach on each side: 0 when there are none. */
function codeMarksAround(state: EditorState, from: number, to: number) {
  const selected = state.sliceDoc(from, to)
  // Markdown takes one space off each side, where the code itself starts or ends with a backtick.
  const spaced = state.sliceDoc(from - 1, from) === " " && state.sliceDoc(to, to + 1) === " "
  const pad = /^`|`$/.test(selected) && spaced ? 1 : 0
  const length = runLength(state, from - pad, "`", -1)
  if (length === 0 || length !== runLength(state, to + pad, "`", 1) || backtickRuns(selected).includes(length)) return 0
  return length + pad
}

/** `` `code` `` within a line, a fenced block around several. */
export const toggleCode: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const spec = state.changeByRange((range) => {
    const selected = state.sliceDoc(range.from, range.to)
    const lines = selectedLines(state, range.from, range.to)
    const from = lines[0]?.from ?? range.from
    const to = lines.at(-1)?.to ?? range.to
    const several = selected.includes("\n")
    // A block of one line leaves that line selected without its break.
    if (several || (!range.empty && range.from === from && range.to === to)) {
      const fences = fencesAround(state, state.doc.lineAt(from).number, state.doc.lineAt(to).number)
      if (fences) {
        const [opening, closing] = fences
        return {
          changes: [
            { from: opening.from, to: from },
            { from: to, to: closing.to },
          ],
          range: EditorSelection.range(opening.from, opening.from + to - from),
        }
      }
    }
    if (several) {
      const longest = Math.max(2, ...backtickRuns(state.sliceDoc(from, to)))
      const fence = "`".repeat(longest + 1)
      return {
        changes: [
          { from, insert: `${fence}\n` },
          { from: to, insert: `\n${fence}` },
        ],
        range: EditorSelection.range(from + fence.length + 1, to + fence.length + 1),
      }
    }
    const around = codeMarksAround(state, range.from, range.to)
    if (around > 0)
      return {
        changes: [
          { from: range.from - around, to: range.from },
          { from: range.to, to: range.to + around },
        ],
        range: EditorSelection.range(range.from - around, range.to - around),
      }
    // Longer than any run inside, which would end the code.
    const mark = "`".repeat(Math.max(0, ...backtickRuns(selected)) + 1)
    const pad = /^`|`$/.test(selected) ? " " : ""
    return {
      changes: [
        { from: range.from, insert: mark + pad },
        { from: range.to, insert: pad + mark },
      ],
      range: EditorSelection.range(range.from + mark.length + pad.length, range.to + mark.length + pad.length),
    }
  })
  dispatch(state.update(spec, { userEvent: "input.format", scrollIntoView: true }))
  return true
}

const TABLE = "| Colonna 1 | Colonna 2 |\n| --- | --- |\n|  |  |"

/** A table of two columns under the cursor's line, with its first heading selected. */
export const insertTable: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const line = state.doc.lineAt(state.selection.main.to)
  const empty = !line.text.trim()
  const above = empty ? (line.number > 1 && state.doc.line(line.number - 1).text.trim() ? "\n" : "") : "\n\n"
  const below = line.number < state.doc.lines && state.doc.line(line.number + 1).text.trim() ? "\n" : ""
  const from = empty ? line.from : line.to
  const start = from + above.length + 2
  dispatch(
    state.update({
      changes: { from, to: line.to, insert: above + TABLE + below },
      selection: { anchor: start, head: start + "Colonna 1".length },
      userEvent: "input.format",
      scrollIntoView: true,
    })
  )
  return true
}
