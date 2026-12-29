import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

import { history, redo, undo } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { Compartment, EditorSelection, EditorState } from "@codemirror/state"

// The same extensionless source imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) && context.parentURL?.includes("/src/")) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { drawMarkdown, linkAt } = await import("../src/features/blog/live-preview-decorations.ts")
const { livePreview } = await import("../src/features/blog/live-preview.ts")
const { outsideHiddenEdges } = await import("../src/features/blog/live-preview-edges.ts")

function stateOf(doc, extensions = []) {
  const language = markdown({ base: markdownLanguage, extensions: { remove: ["Subscript", "Superscript", "Emoji"] } })
  const state = EditorState.create({ doc, extensions: [language, extensions] })
  assert.ok(ensureSyntaxTree(state, doc.length, 5_000))
  return state
}

/** The decorations in order; `¦` in the text is the cursor, two of them a selection, and none is nobody writing. */
function draw(text, visible) {
  const [before, ...rest] = text.split("¦")
  const doc = [before, ...rest].join("")
  const state = stateOf(doc)
  const anchor = before.length
  const head = rest.length > 1 ? anchor + rest[0].length : anchor
  const selection = rest.length > 0 ? EditorSelection.single(anchor, head) : null
  const found = []
  const set = drawMarkdown(state, visible ?? [{ from: 0, to: doc.length }], selection)
  for (const cursor = set.iter(); cursor.value; cursor.next())
    found.push({ from: cursor.from, to: cursor.to, spec: cursor.value.spec })
  return { doc, found }
}

const isReplaced = ({ spec, from, to }) => from < to && !spec.class

/** The text on the page: what is replaced is gone, or is its widget's name in braces. */
function shown(text, visible) {
  const { doc, found } = draw(text, visible)
  let result = ""
  let at = 0
  for (const { from, to, spec } of found.filter(isReplaced)) {
    assert.ok(from >= at, "two replaced ranges overlap")
    assert.ok(!doc.slice(from, to).includes("\n"), "a replaced range goes over a line break")
    result += doc.slice(at, from)
    if (spec.widget) {
      const { checked } = spec.widget
      result += checked === undefined ? `{${spec.widget.constructor.name}}` : checked ? "{x}" : "{ }"
    }
    at = to
  }
  return result + doc.slice(at)
}

const classesAt = (text, position) =>
  draw(text)
    .found.filter(({ from, to, spec }) => spec.class && from <= position && to >= position)
    .map(({ spec }) => spec.class)
    .join(" ")

test("formatted text shows without its symbols", () => {
  assert.equal(shown("**a** *b* _c_ ~~d~~ `e` \\*f\\*"), "a b c d e *f*")
  assert.equal(shown("***a** b*"), "a b")
  assert.equal(shown("## Titolo ##\n\n### Altro"), "Titolo\n\nAltro")
  assert.equal(shown("Titolo\n---"), "Titolo\n")
  assert.equal(shown("> uno\n> > due"), "uno\ndue")
  assert.equal(shown("a\n\n---\n\nb"), "a\n\n{SeparatorWidget}\n\nb")
  assert.match(classesAt("## Titolo", 0), /cm-md-heading-2/)
})

test("the symbols come back in the element the selection touches, and only there", () => {
  assert.equal(shown("**a¦** *b*"), "**a** b")
  assert.equal(shown("**a**¦ *b*"), "**a** b")
  assert.equal(shown("**a** ¦ *b*"), "a  b")
  assert.equal(shown("¦x **a** *b*¦ ~~c~~"), "x **a** *b* c")
  assert.equal(shown("## Tito¦lo\n\n## Altro"), "## Titolo\n\nAltro")
  assert.equal(shown("> uno¦\n> due"), "> uno\ndue")
  assert.equal(shown("a\n\n--¦-\n\nb"), "a\n\n---\n\nb")
  assert.equal(shown("\\*¦a"), "\\*a")
})

test("a symbol without its text stays visible", () => {
  for (const text of ["## ", "- ", "-", "**", "[](https://example.org)", "- [ ]"]) {
    const visible = shown(text).trim()
    assert.notEqual(visible, "", text)
  }
})

test("lists keep a mark, and give their source back only when the cursor goes into it", () => {
  assert.equal(shown("- uno\n  - due\n    continua"), "{BulletWidget}uno\n{BulletWidget}due\ncontinua")
  assert.equal(shown("1. uno\n2. due"), "1. uno\n2. due")
  assert.equal(shown("- ¦uno"), "{BulletWidget}uno")
  assert.equal(shown("-¦ uno"), "- uno")
  assert.equal(shown("- [ ] da ¦fare\n- [x] fatto"), "{ }da fare\n{x}fatto")
  assert.equal(shown("- [ ¦] da fare\n- [X] fatto"), "- [ ] da fare\n{x}fatto")
})

test("in a list a tab counts as the columns it takes", () => {
  assert.equal(shown("- voce\n\n  ```\n\tif x:\n\t\ty()\n  ```"), "{BulletWidget}voce\n\n\nif x:\n\ty()\n")
  assert.equal(shown("- voce\n\n\ttesto"), "{BulletWidget}voce\n\ntesto")
  assert.equal(shown("- voce\n\n  ```\n  if x:\n    y()\n  ```"), "{BulletWidget}voce\n\n\nif x:\n  y()\n")
})

/** Where the selection between the `¦` ends up, when nobody was writing: in the text, with its marks. */
function placed(text) {
  const [before, ...rest] = text.split("¦")
  const doc = [before, ...rest].join("")
  const state = stateOf(doc)
  const head = before.length + (rest.length > 1 ? rest[0].length : 0)
  const drawn = drawMarkdown(state, [{ from: 0, to: doc.length }], null)
  const mirrored = [EditorSelection.single(before.length, head), EditorSelection.single(head, before.length)].map(
    (selection) => outsideHiddenEdges(state, drawn, selection).main
  )
  assert.deepEqual([mirrored[0].from, mirrored[0].to], [mirrored[1].from, mirrored[1].to])
  const { from, to, empty } = mirrored[0]
  return empty
    ? `${doc.slice(0, from)}¦${doc.slice(from)}`
    : `${doc.slice(0, from)}¦${doc.slice(from, to)}¦${doc.slice(to)}`
}

test("the edge of a line is outside its hidden symbols", () => {
  assert.equal(placed("e [sito¦](https://example.org)"), "e [sito](https://example.org)¦")
  assert.equal(placed("e **forte¦**"), "e **forte**¦")
  assert.equal(placed("**¦forte** e altro"), "¦**forte** e altro")
  assert.equal(placed("e [**forte¦**](https://example.org)\n\nx"), "e [**forte**](https://example.org)¦\n\nx")
  assert.equal(placed("- [ ] **¦forte** e altro"), "- [ ] ¦**forte** e altro")
  assert.equal(placed("> **¦forte** e altro"), "> ¦**forte** e altro")
})

test("a selection up to the edge takes the symbols of what it covers, and no others", () => {
  assert.equal(placed("al¦tro e [sito¦](https://example.org)"), "al¦tro e [sito](https://example.org)¦")
  assert.equal(placed("**¦forte** e¦ altro"), "¦**forte** e¦ altro")
  assert.equal(placed("e **¦forte¦**"), "e **¦forte¦**")
  assert.equal(placed("e [a ¦**forte¦**](https://example.org)"), "e [a ¦**forte**¦](https://example.org)")
})

test("out of the symbols a selection keeps the column that Up and Down go back to", () => {
  const doc = "uno due **qui**"
  const state = stateOf(doc)
  const drawn = drawMarkdown(state, [{ from: 0, to: doc.length }], null)
  const moved = (range) => outsideHiddenEdges(state, drawn, EditorSelection.create([range])).main
  const cursor = moved(EditorSelection.cursor(13, -1, undefined, 30))
  assert.deepEqual([cursor.head, cursor.goalColumn], [15, 30])
  const forward = moved(EditorSelection.range(4, 13, 30))
  assert.deepEqual([forward.anchor, forward.head, forward.goalColumn], [4, 15, 30])
  const backward = moved(EditorSelection.range(13, 4, 30))
  assert.deepEqual([backward.anchor, backward.head, backward.goalColumn], [15, 4, 30])
})

test("inside a line, and before a heading or a quote, the cursor stays where it was put", () => {
  assert.equal(placed("e **forte¦** e altro"), "e **forte¦** e altro")
  assert.equal(placed("## ¦Titolo"), "## ¦Titolo")
  assert.equal(placed("> ¦uno"), "> ¦uno")
})

test("links show their text, and those that lead nowhere their source", () => {
  assert.equal(shown('vai [al sito](https://example.org "x") ora'), "vai al sito ora")
  assert.equal(shown("[al s¦ito](https://example.org)"), "[al sito](https://example.org)")
  assert.equal(shown("<https://example.org>"), "https://example.org")
  assert.equal(shown("[uno][Sito]\n\n[sito]: https://example.org"), "uno\n\n[sito]: https://example.org")
  assert.equal(shown("[Sito][] e [sito]\n\n[sito]: https://example.org"), "Sito e sito\n\n[sito]: https://example.org")
  assert.equal(shown("[uno][boh] e nota[^1]\n\n[^1]: testo"), "[uno][boh] e nota[^1]\n\n[^1]: testo")
})

test("code, tables and images keep their text", () => {
  assert.equal(shown("```js\n**a**\n```\n\nx"), "js\n**a**\n\n\nx")
  assert.equal(shown("```js\n**a¦**\n```"), "```js\n**a**\n```")
  const table = "| a | b |\n| --- | --- |\n| **c** | `d` |"
  assert.equal(shown(table), table)
  assert.match(classesAt(table, 0), /cm-md-table/)
  assert.equal(shown('![**foto**](image:12 "x")'), '![**foto**](image:12 "x")')
})

test("a line visible in several parts is drawn once", () => {
  const text = `> - ${"parola **forte** ".repeat(50)}`
  const whole = draw(text)
  const parts = draw(text, [
    { from: 0, to: 100 },
    { from: 400, to: 600 },
  ])
  assert.deepEqual(
    parts.found.map(({ from, to, spec }) => [from, to, spec.class, spec.attributes]),
    whole.found.map(({ from, to, spec }) => [from, to, spec.class, spec.attributes])
  )
})

test("only the visible part is drawn", () => {
  const text = "**a**\n\n".repeat(1_000)
  assert.ok(draw(text, [{ from: 700, to: 760 }]).found.length < 40)
})

test("the link at a position has the address that is written", () => {
  const at = (doc, text) => linkAt(stateOf(doc), doc.indexOf(text) + 1)
  assert.equal(at("vai [al sito](https://example.org/a\\_b)", "sito"), "https://example.org/a_b")
  assert.equal(at("vai [al **sito**](</progetti>)", "sito"), "/progetti")
  assert.equal(at("www.example.org", "example"), "http://www.example.org")
  assert.equal(at("<info@example.org>", "info"), "mailto:info@example.org")
  assert.equal(at("[uno][S]\n\n[s]: https://example.org", "uno"), "https://example.org")
  assert.equal(at("testo e [link](https://example.org)", "testo"), null)
  assert.equal(at("![foto](image:12)", "foto"), null)
})

test("changing mode many times leaves the text and its history as they were", () => {
  const doc = "## Città\r\n\r\n- [ ] **è** `x`  \n\t> \\*a\\*\n\n\n[a](https://example.org)\n"
  const mode = new Compartment()
  let state = stateOf(doc, [history(), mode.of(livePreview)])
  const before = state.sliceDoc()
  const run = (command) => command({ state, dispatch: (transaction) => (state = transaction.state) })
  state = state.update({ changes: { from: 0, insert: "z" }, userEvent: "input.type" }).state
  for (let i = 0; i < 101; i++) state = state.update({ effects: mode.reconfigure(i % 2 ? livePreview : []) }).state
  assert.equal(state.sliceDoc(), `z${before}`)
  assert.ok(run(undo))
  assert.equal(state.sliceDoc(), before)
  assert.ok(run(redo))
  assert.equal(state.sliceDoc(), `z${before}`)
})
