import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

// The search's own modules under Node, resolving the extensionless source imports as Vite does and stubbing the logos.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".svg")) return { url: "data:text/javascript,export default ''", shortCircuit: true }
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && context.parentURL?.includes("/src/") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { buildIndex, certainty, fold, highlight, matchedFact, nearlyStarts, parseQuery, searchIndex, searchSimilar } =
  await import("../src/features/search/search-engine.ts")
const { kindSection, kindVisible, SEARCH_KINDS, searchKind } = await import("../src/features/search/search-kinds.ts")
const { unpackUser } = await import("../src/features/search/search-doc.ts")
const docs = await import("../src/features/search/search-docs.ts")
const { createSearchStore } = await import("../src/features/search/search-store.ts")
const { NO_PEOPLE_ROLES } = await import("../src/components/shell/nav.ts")
const { PERMISSIONS } = await import("../src/server/permissions.ts")

const doc = (id, title, more = {}) => ({ id, title, path: `/${id}`, ...more })
const index = (list, kind = "people") => buildIndex(searchKind(kind), list)
const find = (list, text, kind) => searchIndex(index(list, kind), parseQuery(text)).map((entry) => entry.doc.id)

void test("text is compared without case, accents or apostrophes", () => {
  assert.equal(fold("Nicolò D'Angelo"), "nicolo dangelo")
  assert.equal(fold("D’Amico"), "damico")
  assert.deepEqual(find([doc("a", "Nicolò D'Angelo")], "nicolo d'angelo"), ["a"])
  assert.deepEqual(find([doc("a", "Nicolò D'Angelo")], "DANGELO"), ["a"])
})

void test("every word must be found, in any order and in any field", () => {
  const people = [
    doc("a", "Giulia Rossi", { detail: "Admin · Informatica", keys: ["giulia@example.org"] }),
    doc("b", "Marco Rossi", { detail: "HR" }),
  ]
  assert.deepEqual(find(people, "rossi giulia"), ["a"])
  assert.deepEqual(find(people, "rossi informatica"), ["a"])
  assert.deepEqual(find(people, "rossi design"), [])
  assert.deepEqual(find(people, "  "), ["a", "b"])
})

void test("the best match comes first: the exact title, its beginning, a word, then the rest", () => {
  const list = [
    doc("inside", "Superanalisi"),
    doc("word", "Corso di Analisi"),
    doc("start", "Analisi 2"),
    doc("exact", "Analisi"),
    doc("other", "Fisica", { words: "analisi" }),
  ]
  assert.deepEqual(find(list, "analisi"), ["exact", "start", "word", "inside", "other"])
})

void test("an identifier is found by its beginning, and a whole one beats every other match", () => {
  const list = [
    doc("a", "Mario 12345", { keys: ["99"] }),
    doc("b", "Anna", { keys: ["mbianchi", "12345"] }),
    doc("c", "Luca", { keys: ["1234567"] }),
  ]
  assert.deepEqual(find(list, "12345"), ["b", "a", "c"])
  assert.deepEqual(find(list, "@mbianchi"), ["b"])
  assert.deepEqual(find(list, "https://t.me/mbianchi"), ["b"])
  assert.deepEqual(find(list, "t.me/MBianchi/"), ["b"])
})

void test("a kind with a whole identifier comes first, then those whose names match, in the buttons' order", () => {
  const sure = (more, text) => certainty(index([doc("a", "Anna Rossi", more)]).entries[0], parseQuery(text))
  assert.equal(sure({ keys: ["annarossi", "42"] }, "42"), 3)
  assert.equal(sure({}, "anna"), 2)
  assert.equal(sure({}, "ros anna"), 2)
  assert.equal(certainty(index([doc("b", "Anna")]).entries[0], parseQuery("anna")), 2)
  assert.equal(sure({}, "ossi"), 1)
  assert.equal(sure({ words: "design" }, "design"), 1)
})

void test("one or two letters match only the beginning of a word", () => {
  const list = [doc("a", "Anna Bo"), doc("b", "Roberto Loi")]
  assert.deepEqual(find(list, "bo"), ["a"])
  assert.deepEqual(find(list, "b"), ["a"])
})

void test("past records follow, and newest-first kinds are by date", () => {
  assert.deepEqual(find([doc("a", "Anna Rossi", { past: true }), doc("b", "Zeno Rossi")], "rossi"), ["b", "a"])
  const events = [doc("old", "Festa", { at: "2026-01-01" }), doc("new", "Festa", { at: "2026-09-01" })]
  assert.deepEqual(find(events, "festa", "events"), ["new", "old"])
  assert.deepEqual(find([doc("z", "Zeta"), doc("a", "Alfa")], "", "pages"), ["z", "a"])
})

void test("a typo in a name still finds it, a wrong digit does not", () => {
  for (const typed of ["rosi", "rosssi", "rozsi", "orssi", "rossi"]) assert.ok(nearlyStarts("rossi", typed), typed)
  assert.equal(nearlyStarts("rossi", "russo"), false)
  const list = index([doc("a", "Giulia Rossi"), doc("b", "Marco Verdi")])
  const similar = (text) => searchSimilar(list, parseQuery(text)).map((entry) => entry.doc.id)
  assert.deepEqual(similar("giuila rossi"), ["a"])
  assert.deepEqual(similar("verid"), ["b"])
  assert.deepEqual(similar("abc"), [])
  assert.deepEqual(similar("rossi1"), [])
})

void test("marks cover the accented text the query found, at the beginning of a word when there is one", () => {
  const marked = (text, query) =>
    highlight(text, parseQuery(query).tokens)
      .map((part) => (part.match ? `[${part.text}]` : part.text))
      .join("")
  assert.equal(marked("Nicolò D'Angelo", "nicolo dangelo"), "[Nicolò] [D'Angelo]")
  assert.equal(marked("Sanna Anna", "anna"), "Sanna [Anna]")
  assert.equal(marked("Rossi", "x"), "Rossi")
  assert.equal(marked("Rossi", ""), "Rossi")
})

void test("a row says which fact it was found by only when it doesn't show it already", () => {
  const phone = { label: "Phone", value: "+39 333 123 4567", id: true }
  const person = doc("a", "Giulia Rossi", { detail: "HR", facts: [phone] })
  assert.equal(matchedFact(person, ["giulia"]), null)
  assert.equal(matchedFact(person, ["giulia", "3331234567"]), phone)
  assert.equal(matchedFact(person, ["zzz"]), null)
})

void test("each kind follows the rule of its own section", () => {
  const visible = (permissions, roles = NO_PEOPLE_ROLES) =>
    SEARCH_KINDS.filter((kind) => kindVisible(kind, permissions, roles))
  for (const kind of SEARCH_KINDS) assert.ok(kindSection(kind).section, `${kind} names a section that exists`)
  assert.deepEqual(visible(PERMISSIONS), [...SEARCH_KINDS])
  // Anyone signed in: the portals, open to every account.
  assert.deepEqual(visible([]), ["associations", "projects", "pages"])
  // The permission alone, without the dashboard's, opens nothing more.
  assert.deepEqual(visible(["people:read", "soci:read", "tg:users:read"]), ["associations", "projects", "pages"])
  assert.equal(visible(["admin:access"]).includes("people"), false)
  assert.equal(visible(["admin:access"]).includes("telegram-users"), false)
  assert.equal(visible(["admin:access"]).includes("m365-accounts"), false)
  assert.equal(visible(["admin:access", "soci:read"]).includes("soci"), true)
  assert.equal(visible([], { ...NO_PEOPLE_ROLES, regulations: true }).includes("drafts"), true)
  assert.equal(visible([]).includes("drafts"), false)
  for (const permission of ["web:posts:write", "web:posts:publish", "web:posts:manage"])
    assert.equal(visible(["admin:access", permission]).includes("posts"), true, permission)
  assert.equal(visible(["admin:access", "web:content:write"]).includes("posts"), false)
})

void test("Telegram users travel packed and unpack to the same result", () => {
  const packed = docs.packUsers([
    { id: 42, firstName: "Giulia", lastName: "Rossi", username: "giu", isBot: false },
    { id: 43, firstName: "", lastName: undefined, username: undefined, isBot: false },
  ])
  assert.deepEqual(packed, [
    [42, "Giulia Rossi", "giu"],
    [43, "User 43", null],
  ])
  const [giulia, unnamed] = packed.map(unpackUser)
  assert.equal(giulia.contact, "@giu · 42")
  assert.equal(giulia.path, "/dashboard/telegram/users/42")
  assert.deepEqual(giulia.keys, ["giu", "42"])
  assert.deepEqual(unnamed.keys, ["43"])
})

void test("reports about one group are one result per status, the latest of them", () => {
  const report = (id, status, day, more = {}) => ({
    id,
    groupId: "g1",
    type: "tg",
    reportType: "broken_link",
    reportedLink: "https://t.me/+a",
    label: null,
    details: null,
    status,
    groupTitle: "Analisi & Geometria",
    createdAt: new Date(`2026-10-${day}T10:00:00Z`),
    ...more,
  })
  const results = docs.reportDocs([
    report(1, "pending", "01"),
    report(2, "pending", "03"),
    report(3, "resolved", "02"),
    report(4, "pending", "02", { groupId: null, type: null, reportType: "missing", label: "didattica.design" }),
  ])
  assert.equal(results.length, 3)
  const [open, closed, missing] = results
  assert.match(open.detail, /2 reports/)
  assert.equal(open.at, "2026-10-03T10:00:00.000Z")
  assert.equal(open.path, "/dashboard/reports/group-links?q=Analisi+%26+Geometria")
  assert.equal(closed.path, "/dashboard/reports/resolved?q=Analisi+%26+Geometria")
  assert.equal(missing.title, "Didattica › Design")

  // The router reads `?q=2024` as a number, which the page's search isn't.
  const [numeric] = docs.reportDocs([report(5, "pending", "01", { groupTitle: "2024" })])
  assert.equal(numeric.path, "/dashboard/reports/group-links?q=%222024%22")
})

void test("a result opens the record itself, or its list on that one record", () => {
  const [telegram] = docs.telegramGroupDocs(
    [{ telegramId: -1001, title: "Analisi 1", tag: null, link: null, hide: false }],
    []
  )
  assert.equal(telegram.path, "/dashboard/telegram/groups?q=%22-1001%22")
  const [microsoft] = docs.m365GroupDocs([
    { id: "x", displayName: "Direttivo", mailAddress: "direttivo@example.org", members: [] },
  ])
  assert.equal(microsoft.path, "/dashboard/azure/groups?q=direttivo%40example.org")
})

void test("documents that aren't public are marked, for privacy mode", () => {
  const document = { id: 1, title: "Modulo", description: null, versions: [] }
  const [open, unlisted] = docs.webDocumentDocs([
    { id: 1, title: "Statuto", listed: true, documents: [document] },
    { id: 2, title: "Non pubblicati", listed: false, documents: [{ ...document, id: 2 }] },
  ])
  assert.equal(open.hidden, false)
  assert.equal(unlisted.hidden, true)
  assert.equal(searchKind("signatures").personal, true)
  assert.equal(searchKind("telegram-groups").personal, undefined)
})

void test("the store keeps old results while it reloads, reports failures and forgets what became forbidden", async () => {
  let answer = { status: "ok", docs: JSON.stringify([doc("a", "Anna")]) }
  let calls = 0
  let time = 0
  const store = createSearchStore(
    () => {
      calls++
      return Promise.resolve(answer)
    },
    () => time
  )
  const settle = () => new Promise((resolve) => setTimeout(resolve))
  store.refresh(["people"])
  assert.equal(store.getSnapshot().get("people").status, "loading")
  await settle()
  assert.equal(store.getSnapshot().get("people").status, "ready")

  store.refresh(["people"])
  assert.equal(calls, 1, "still fresh")
  time = 10 * 60_000
  answer = { status: "error" }
  store.refresh(["people"])
  assert.equal(store.getSnapshot().get("people").index.entries.length, 1, "searchable while it reloads")
  await settle()
  assert.equal(calls, 2)
  assert.equal(store.getSnapshot().get("people").status, "error")
  assert.equal(store.getSnapshot().get("people").index.entries.length, 1)

  answer = { status: "forbidden" }
  store.reload("people")
  await settle()
  assert.equal(store.getSnapshot().has("people"), false)
})

void test("a change in the dashboard reloads every kind but Telegram's users", async () => {
  const calls = []
  const store = createSearchStore((kind) => {
    calls.push(kind)
    return Promise.resolve(
      kind === "telegram-users" ? { status: "ok", users: "[]", age: 0 } : { status: "ok", docs: "[]" }
    )
  })
  const settle = () => new Promise((resolve) => setTimeout(resolve))
  store.refresh(["people", "telegram-users"])
  await settle()
  store.expire()
  store.refresh(["people", "telegram-users"])
  await settle()
  assert.deepEqual(calls, ["people", "telegram-users", "people"])
})

void test("Telegram's users are fresh for five minutes in all, counting the time the server had kept them", async () => {
  let time = 0
  let calls = 0
  const store = createSearchStore(
    () => {
      calls++
      return Promise.resolve({ status: "ok", users: "[]", age: 4 * 60_000 })
    },
    () => time
  )
  const settle = () => new Promise((resolve) => setTimeout(resolve))
  store.refresh(["telegram-users"])
  await settle()
  time = 59_000
  store.refresh(["telegram-users"])
  assert.equal(calls, 1)
  time = 60_000
  store.refresh(["telegram-users"])
  assert.equal(calls, 2)
})

void test("a search over every Telegram user stays within a frame or two", () => {
  const names = ["Giulia", "Marco", "Anna", "Luca", "Sofia", "Matteo", "Chiara", "Davide"]
  const surnames = ["Rossi", "Bianchi", "Verdi", "Ferrari", "Russo", "Gallo", "Conti"]
  const users = Array.from({ length: 50_000 }, (_, n) =>
    unpackUser([100_000 + n, `${names[n % 8]} ${surnames[n % 7]}`, n % 3 ? `user${n}` : null])
  )
  const all = index(users, "telegram-users")
  searchIndex(all, parseQuery("warm up"))
  const started = performance.now()
  const entries = searchIndex(all, parseQuery("giulia ros"))
  const took = performance.now() - started
  assert.ok(entries.length > 0)
  // Far above what it takes (about 10 ms), to fail on an accidental quadratic step and not on a slow runner.
  assert.ok(took < 250, `${took.toFixed(1)} ms`)
})
