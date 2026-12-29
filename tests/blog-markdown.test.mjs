import assert from "node:assert/strict"
import test from "node:test"

import { EditorState } from "@codemirror/state"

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
} from "../src/features/blog/markdown-commands.ts"

/** `‹` and `›` mark the selection, `|` the cursor. */
function run(command, marked, { readOnly = false } = {}) {
  const cursor = marked.indexOf("|")
  const anchor = cursor === -1 ? marked.indexOf("‹") : cursor
  const doc = marked.replace(/[|‹›]/g, "")
  const head = cursor === -1 ? marked.indexOf("›") - 1 : cursor
  let state = EditorState.create({
    doc,
    selection: { anchor, head },
    extensions: EditorState.readOnly.of(readOnly),
  })
  const done = command({ state, dispatch: (transaction) => (state = transaction.state) })
  const { from, to } = state.selection.main
  const text = state.doc.toString()
  const result =
    from === to
      ? `${text.slice(0, from)}|${text.slice(from)}`
      : `${text.slice(0, from)}‹${text.slice(from, to)}›${text.slice(to)}`
  return { done, result }
}
const after = (command, marked) => run(command, marked).result

void test("bold and italic wrap the selection, and pressing again takes them back", () => {
  assert.equal(after(toggleBold, "un ‹testo› qui"), "un **‹testo›** qui")
  assert.equal(after(toggleBold, "un **‹testo›** qui"), "un ‹testo› qui")
  assert.equal(after(toggleItalic, "un **‹testo›** qui"), "un ***‹testo›*** qui")
  assert.equal(after(toggleItalic, "un ***‹testo›*** qui"), "un **‹testo›** qui")
  assert.equal(after(toggleBold, "a |"), "a **|**")
})

void test("bold goes on each line's text, after its mark and without its spaces", () => {
  assert.equal(after(toggleBold, "‹- uno\n\n- due ›").replace(/[‹›]/g, ""), "- **uno**\n\n- **due** ")
})

void test("lists, quotes and headings mark each line with text, and are taken back", () => {
  assert.equal(after(toggleBulletList, "‹uno\n\ndue›").replace(/[‹›]/g, ""), "- uno\n\n- due")
  assert.equal(after(toggleBulletList, "‹- uno\n- due›").replace(/[‹›]/g, ""), "uno\ndue")
  assert.equal(after(toggleNumberedList, "‹- uno\n- due›").replace(/[‹›]/g, ""), "1. uno\n2. due")
  assert.equal(after(toggleQuote, "|"), "> |")
  assert.equal(after(toggleHeading(2), "Titolo|"), "## Titolo|")
  assert.equal(after(toggleHeading(3), "## Titolo|"), "### Titolo|")
  assert.equal(after(toggleHeading(2), "## Titolo|"), "Titolo|")
})

void test("a link leaves the cursor on what is missing", () => {
  assert.equal(after(insertLink, "vai ‹qui›"), "vai [qui](|)")
  assert.equal(after(insertLink, "‹https://example.org›"), "[|](https://example.org)")
  assert.equal(after(insertLink, "|"), "[|]()")
})

void test("code is inline in a line and a block around several, longer than the fences inside", () => {
  assert.equal(after(toggleCode, "un ‹tag›"), "un `‹tag›`")
  assert.equal(after(toggleCode, "un `‹tag›`"), "un ‹tag›")
  assert.equal(after(toggleCode, "‹a\nb›").replace(/[‹›]/g, ""), "```\na\nb\n```")
  assert.equal(after(toggleCode, "‹```\nb›").replace(/[‹›]/g, ""), "````\n```\nb\n````")
})

void test("a table stands apart from the text around it", () => {
  assert.equal(
    after(insertTable, "Prima|\nDopo"),
    "Prima\n\n| ‹Colonna 1› | Colonna 2 |\n| --- | --- |\n|  |  |\n\nDopo"
  )
})

void test("nothing changes in a post that is only read", () => {
  for (const command of [toggleBold, toggleBulletList, toggleHeading(2), insertLink, toggleCode, insertTable])
    assert.deepEqual(run(command, "un ‹testo›", { readOnly: true }), { done: false, result: "un ‹testo›" })
})

void test("pressing code again takes the fences back, only when they are this block's own", () => {
  assert.equal(after(toggleCode, "x\n```\n‹a\nb›\n```\ny"), "x\n‹a\nb›\ny")
  assert.equal(after(toggleCode, "```js\n‹a\nb›\n```"), "‹a\nb›")
  assert.equal(after(toggleCode, after(toggleCode, "‹```\nb›")), "‹```\nb›")
  // One whole line, selected with its break as a triple click does.
  assert.equal(after(toggleCode, "‹riga sola\n›y"), "```\n‹riga sola›\n```\ny")
  assert.equal(after(toggleCode, "```\n‹riga sola›\n```\ny"), "‹riga sola›\ny")
  assert.equal(after(toggleCode, "```\nriga ‹sola›\n```"), "```\nriga `‹sola›`\n```")
  assert.equal(after(toggleCode, "‹riga sola›"), "`‹riga sola›`")
  // The fence above closes a block, the one below opens another.
  const between = "```\nx\n```\n‹a\nb›\n```\ny\n```"
  assert.equal(after(toggleCode, between), "```\nx\n```\n```\n‹a\nb›\n```\n```\ny\n```")
})

void test("inline code with backticks inside gets longer marks, and is taken back", () => {
  for (const [text, code] of [
    ["un ‹a`b› qui", "un ``‹a`b›`` qui"],
    ["‹`a›", "`` ‹`a› ``"],
    ["‹a``b`›", "``` ‹a``b`› ```"],
  ]) {
    assert.equal(after(toggleCode, text), code)
    assert.equal(after(toggleCode, code), text)
  }
  assert.equal(after(toggleCode, "a |"), "a `|`")
  assert.equal(after(toggleCode, "a `|`"), "a |")
})
