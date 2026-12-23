import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { privacyFromCookies, redact, sentenceParts } from "../src/lib/privacy.ts"

test("redact changes every letter and digit and keeps length, case and separators", () => {
  for (const text of [
    "Giulia Rossi",
    "giulia.rossi@example.org",
    "18,420",
    "IT60 X054 2811 1010 0000 0123 456",
    "È Ünal 7",
  ]) {
    const redacted = redact(text)
    assert.equal(Array.from(redacted).length, Array.from(text).length)
    for (const [index, original] of Array.from(text).entries()) {
      const shown = Array.from(redacted)[index]
      if (/[\p{L}\p{N}]/u.test(original)) assert.notEqual(shown, original, `${text}: ${original} is still there`)
      else assert.equal(shown, original)
      assert.equal(/\p{Lu}/u.test(shown), /\p{Lu}/u.test(original))
      assert.equal(/\p{N}/u.test(shown), /\p{N}/u.test(original))
    }
  }
})

test("redact gives the same result on the server and in the browser, and different ones for different texts", () => {
  assert.equal(redact("Marco Bianchi"), redact("Marco Bianchi"))
  assert.notEqual(redact("1111"), redact("1112"))
  assert.equal(redact(""), "")
})

test("a sentence hides its numbers, emails and usernames, not its words", () => {
  const hidden = (text) =>
    sentenceParts(text)
      .filter((part) => part.sensitive)
      .map((part) => part.text)
  assert.deepEqual(hidden("680 groups managed by the bot"), ["680"])
  assert.deepEqual(hidden("12 of 1,318 people"), ["12", "1,318"])
  assert.deepEqual(hidden("Invite sent to anna.verdi@mail.polimi.it."), ["anna.verdi@mail.polimi.it"])
  assert.deepEqual(hidden("@anna_verdi left the group"), ["@anna_verdi"])
  assert.deepEqual(hidden("Group deleted."), [])
  const sentence = "57% of 2026/27 fees paid"
  assert.equal(
    sentenceParts(sentence)
      .map((part) => part.text)
      .join(""),
    sentence
  )
})

test("only the exact cookie turns privacy mode on", () => {
  assert.equal(privacyFromCookies("a=1; polinetwork-privacy=on; b=2"), true)
  assert.equal(privacyFromCookies("polinetwork-privacy="), false)
  assert.equal(privacyFromCookies("x-polinetwork-privacy=on"), false)
  assert.equal(privacyFromCookies(""), false)
})

test("a message that names two people hides the longer name whole when both start the same", async () => {
  const source = await readFile("src/features/people/people-ui.tsx", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText
  const require = createRequire(import.meta.url)
  const stub = new Proxy({}, { get: () => () => null })
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (name === "react" || name === "react/jsx-runtime") return require(name)
      return name === "@/components/primitives"
        ? { Sensitive: ({ children }) => createElement("s", null, children) }
        : stub
    },
  })
  const html = (text, values) => renderToStaticMarkup(exports.hidingIn(text, values))
  const handled = "Anna Moderatrice already handled this."
  assert.equal(html(handled, ["Anna", "Anna Moderatrice"]), "<s>Anna Moderatrice</s> already handled this.")
  assert.equal(html(handled, ["Anna Moderatrice", "Anna"]), "<s>Anna Moderatrice</s> already handled this.")
  assert.equal(html("Anna told Bruno.", ["Bruno", null, "Anna"]), "<s>Anna</s> told <s>Bruno</s>.")
  assert.equal(html("Group deleted.", ["Anna"]), "Group deleted.")
})
