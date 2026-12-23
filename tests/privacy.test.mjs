import assert from "node:assert/strict"
import { glob, readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { OwnWordsError } from "../src/lib/errors.ts"
import * as privacy from "../src/lib/privacy.ts"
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

const hidden = (text, numbers) =>
  sentenceParts(text, numbers)
    .filter((part) => part.sensitive)
    .map((part) => part.text)

test("a sentence hides its emails, usernames and identifiers, not its words, counts and dates", () => {
  for (const readable of [
    "680 groups managed by the bot",
    "12 of 1,318 people",
    "18,000 people the bot has seen",
    "57% of 2026/27 fees paid",
    "Since 04/09/2026, 10:05",
    "Group deleted.",
  ])
    assert.deepEqual(hidden(readable), [], readable)
  assert.deepEqual(hidden("Invite sent to anna.verdi@mail.polimi.it."), ["anna.verdi@mail.polimi.it"])
  assert.deepEqual(hidden("@anna_verdi left 3 groups"), ["@anna_verdi"])
  assert.deepEqual(hidden("P-0142's history moves to P-0007, with 3 roles."), ["P-0142", "P-0007"])
  assert.deepEqual(hidden("User 123456789 left chat -1001234567890"), ["123456789", "-1001234567890"])
  assert.deepEqual(hidden("RSSMRA80A01H501U belongs to socio 0042"), ["RSSMRA80A01H501U", "0042"])
  assert.deepEqual(hidden("Call +39 333 123 4567 now"), ["+39 333 123 4567"])
  assert.deepEqual(hidden("Account 3f2a9c1e-aaaa-bbbb-cccc-0123456789ab is linked"), [
    "3f2a9c1e-aaaa-bbbb-cccc-0123456789ab",
  ])
})

test("`numbers` hides every number too, and no text is lost", () => {
  const sentence = "Member number changed from 7 to 1042 for anna@polimi.it"
  assert.deepEqual(hidden(sentence, true), ["7", "1042", "anna@polimi.it"])
  for (const numbers of [false, true])
    assert.equal(
      sentenceParts(sentence, numbers)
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

/** A component module's exports, with `modules` in place of its imports and anything else stubbed. */
async function load(path, modules) {
  const source = await readFile(path, "utf8")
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
    Error,
    require: (name) =>
      name === "react" || name === "react/jsx-runtime" || name === "zod" ? require(name) : (modules[name] ?? stub),
  })
  return exports
}

test("a message that names two people hides the longer name whole when both start the same", async () => {
  const { hidingIn } = await load("src/features/people/people-ui.tsx", {
    "@/components/primitives": { Sensitive: ({ children }) => createElement("s", null, children) },
  })
  const html = (text, values) => renderToStaticMarkup(hidingIn(text, values))
  const handled = "Anna Moderatrice already handled this."
  assert.equal(html(handled, ["Anna", "Anna Moderatrice"]), "<s>Anna Moderatrice</s> already handled this.")
  assert.equal(html(handled, ["Anna Moderatrice", "Anna"]), "<s>Anna Moderatrice</s> already handled this.")
  assert.equal(html("Anna told Bruno.", ["Bruno", null, "Anna"]), "<s>Anna</s> told <s>Bruno</s>.")
  assert.equal(html("Group deleted.", ["Anna"]), "Group deleted.")
})

test("privacy mode keeps a failure in the dashboard's own words readable, and hides anyone else's", async () => {
  const { failureText } = await load("src/components/primitives/sensitive.tsx", {
    "@tanstack/react-start": { createIsomorphicFn: () => ({ server: () => ({ client: () => () => true }) }) },
    "@/lib/errors": { OwnWordsError },
    "@/lib/privacy": privacy,
  })
  const shown = (caught) => renderToStaticMarkup(createElement("p", null, failureText(caught, "Try again.")))
  assert.equal(
    shown(new OwnWordsError("Check the card in Telegram first.")),
    "<p>Check the card in Telegram first.</p>"
  )
  assert.doesNotMatch(shown(new Error("Anna already did it.")), /Anna|already/)
  assert.equal(shown(new Error("")), "<p>Try again.</p>")
  assert.equal(shown("lost"), "<p>Try again.</p>")
})

/** `sensitive.tsx` rendered with privacy mode on or off. */
const loadSensitive = (on) =>
  load("src/components/primitives/sensitive.tsx", {
    "@tanstack/react-start": { createIsomorphicFn: () => ({ server: () => ({ client: () => () => on }) }) },
    "@/lib/errors": { OwnWordsError },
    "@/lib/privacy": privacy,
    "@/lib/utils": { cn: (...names) => names.filter(Boolean).join(" ") },
  })

test("a sensitive link has its address only outside privacy mode", async () => {
  const link = async (on) => {
    const { Sensitive, SensitiveLink } = await loadSensitive(on)
    const text = createElement(Sensitive, null, "anna@polimi.it")
    return renderToStaticMarkup(
      createElement(SensitiveLink, { href: "mailto:anna@polimi.it", className: "link" }, text)
    )
  }
  assert.equal(await link(false), '<a href="mailto:anna@polimi.it" class="link">anna@polimi.it</a>')
  const hiddenLink = await link(true)
  assert.match(hiddenLink, /^<a class="link pointer-events-none">/)
  assert.doesNotMatch(hiddenLink, /href|anna|polimi/)
})

/** Addresses built from a contact or an account; a fixed one, like `mailto:it@polinetwork.org`, is public. */
const CONTACT_ADDRESS =
  /(?:mailto|tel):\$\{|wa\.me\/\$\{|t\.me\/\$\{|tg:\/\/|\b(?:mailtoHref|whatsappHref|whatsappUrl|telegramUrl)\(/
/** Contacts published on the website, shown in privacy mode too. */
const PUBLIC_CONTACTS = new Set(["src/features/association-portal/portal-ui.tsx: `mailto:${profile.email}`"])

/** Links whose address reaches the `href` through a variable, which the pattern can't see. */
const NAMED_LINKS = [
  "src/features/telegram/moderation/item-content.tsx: href",
  "src/features/telegram/user-detail/profile.tsx: link",
  "src/features/esign/request-page.tsx: line.href",
]

test("links to a person's contact or account go through SensitiveLink", async () => {
  const plain = []
  const sensitive = new Set()
  let checked = 0
  for await (const path of glob("src/**/*.tsx")) {
    const source = ts.createSourceFile(
      path,
      await readFile(path, "utf8"),
      ts.ScriptTarget.ESNext,
      true,
      ts.ScriptKind.TSX
    )
    const visit = (node) => {
      if (ts.isJsxAttribute(node) && node.name.getText() === "href" && node.initializer) {
        const value = node.initializer.getText().replace(/^\{|\}$/g, "")
        const guarded = node.parent.parent.tagName.getText() === "SensitiveLink"
        if (guarded) sensitive.add(`${path}: ${value}`)
        if (CONTACT_ADDRESS.test(value)) {
          checked++
          if (!guarded) plain.push(`${path}: ${value}`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.ok(checked > PUBLIC_CONTACTS.size, "no contact link was found: the pattern no longer matches the code")
  assert.deepEqual(
    plain.filter((link) => !PUBLIC_CONTACTS.has(link)),
    [],
    "use SensitiveLink (src/components/primitives/sensitive.tsx), so the address is hidden in privacy mode"
  )
  assert.deepEqual(
    NAMED_LINKS.filter((link) => !sensitive.has(link)),
    [],
    "these links hold a chat ID or a private file: keep them on SensitiveLink"
  )
})
