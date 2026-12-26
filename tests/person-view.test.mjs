import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

// Run the person view against the agent-mode People and Soci APIs under Node, resolving extensionless imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

// `src/env.ts` checks them on import; nothing here reaches a backend.
process.env.NODE_ENV = "test"
process.env.BACKEND_URL = "http://127.0.0.1:1"

const { fakeDirectory } = await import("../src/features/azure/azure.fake.server.ts")
const joins = await import("../src/features/person/person-view.server.ts")
const views = await import("../src/features/person/person-view.ts")
const { personSources } = await import("../src/features/person/person-sources.server.ts")
const { personByMember, personByRecord, personBySocio } = joins

const ALL = ["admin:access", "people:read", "people:write", "people:link", "people:self", "soci:read", "soci:write"]

/** The sources a viewer with these permissions reads from, picked by the page's own code. */
const sources = (permissions = ALL) => personSources({ agentMode: true, permissions, session: {}, backend: {} })

const HISTORY = { firstName: "Ada", lastName: "Neri", activity: [], assignments: [] }

function record(fields = {}) {
  const data = {
    ...HISTORY,
    id: "P-0100",
    contactEmail: null,
    phone: null,
    telegram: null,
    identity: null,
    account: { status: "none" },
    needsAttention: false,
    ...fields,
  }
  return { status: "found", data }
}

function socio(fields = {}) {
  const data = {
    ...HISTORY,
    number: 12,
    mailbox: "ada.neri@polinetwork.org",
    phone: null,
    accountState: "active",
    accountNumber: "12",
    mismatch: null,
    endedOn: null,
    endReason: null,
    fee: null,
    fees: [],
    ...fields,
  }
  return { status: "found", data }
}

const linked = { status: "linked", sub: "sub-1", method: "invite", linkedOn: "2026-01-01", linkedBy: null }
const admin = { id: "a1", kind: "admin", status: "applied", since: "2026-02-01", endedOn: null }

void test("the same person is one view, whichever list opened them", async () => {
  const from = await sources()
  const [byRecord, bySocio, byMember] = await Promise.all([
    personByRecord(from, "P-0003"),
    personBySocio(from, 7),
    personByMember(from, fakeDirectory(), "acc-sara"),
  ])
  for (const view of [byRecord, bySocio, byMember]) {
    assert.equal(views.recordOf(view)?.id, "P-0003")
    assert.equal(views.socioOf(view)?.number, 7)
    assert.equal(views.displayName(view), "Sara Colombo")
    assert.deepEqual(views.visibleTabs(view), ["volunteer", "socio", "accounts", "history"])
    assert.deepEqual(views.contactsOf(view), views.contactsOf(byRecord))
    assert.deepEqual(views.historyOf(view), views.historyOf(byRecord))
  }
})

void test("an address is never proof that a record is a Microsoft 365 account's", async () => {
  const from = await sources()
  // Sara's address passed to another account: Sara's record, notes and actions must not show under it.
  const sara = fakeDirectory().find((member) => member.id === "acc-sara")
  const reused = await personByMember(from, [{ ...sara, id: "acc-someone-else" }], "acc-someone-else")
  assert.equal(reused.socio.status, "none")
  assert.equal(views.recordOf(reused), null)
  assert.equal(reused.record.status, "unmatched")
  assert.deepEqual(reused.suggested, { id: "P-0003", name: "Sara Colombo" }, "only to be checked by hand")
  assert.equal(views.volunteerSummary(reused.record, reused.suggested).detail, "A record has this address")
  assert.equal(views.contactsOf(reused).telegram, null)

  // Searching PoliNetwork Auth's accounts needs people:link, and an account may have no address.
  const unlinking = await sources(ALL.filter((permission) => permission !== "people:link"))
  const without = await personByMember(unlinking, [{ ...sara, id: "acc-someone-else" }], "acc-someone-else")
  assert.equal("suggested" in without, false)
  const unaddressed = await personByMember(from, [{ ...sara, id: "acc-x", mail: null }], "acc-x")
  assert.equal(unaddressed.record.status, "unmatched", "nothing was looked up, so nothing is denied")
  assert.equal(views.volunteerSummary(unaddressed.record).detail, "Can’t tell from this account")

  assert.equal(await personByMember(from, fakeDirectory(), "acc-nobody"), null)
})

void test("records the viewer may not read are absent, and never asked for", async () => {
  const soci = await personBySocio(await sources(["admin:access", "soci:read"]), 7)
  assert.equal("record" in soci, false)
  assert.deepEqual(views.visibleTabs(soci), ["socio", "accounts", "history"])
  const contacts = views.contactsOf(soci)
  assert.equal("telegram" in contacts, false)
  assert.equal("emails" in contacts, false)

  const people = await personByRecord(await sources(["admin:access", "people:read"]), "P-0003")
  assert.equal("socio" in people, false)
  assert.deepEqual(views.visibleTabs(people), ["volunteer", "accounts", "history"])

  const both = await sources(["admin:access", "people:read", "soci:read"])
  assert.ok(both.people && both.soci)
  assert.equal(both.linking, false)
  assert.deepEqual(await sources(["admin:access"]), { people: undefined, soci: undefined, linking: false })
  const directory = await personByMember(await sources(["admin:access"]), fakeDirectory(), "acc-sara")
  assert.deepEqual(Object.keys(directory), ["member"])
  assert.deepEqual(views.visibleTabs(directory), ["accounts"])
  assert.equal("phones" in views.contactsOf(directory), false)
})

void test("a record that can't be read leaves the others", async () => {
  const from = await sources()
  const logged = []
  const { error } = console
  console.error = (value) => logged.push(value)
  try {
    const down = () => Promise.reject(new Error("backend down"))
    const view = await personByRecord({ ...from, soci: { ...from.soci, get: down } }, "P-0003")
    assert.equal(views.recordOf(view)?.id, "P-0003")
    assert.equal(view.socio.status, "failed")
    assert.equal(views.socioSummary(view.socio).headline, "Couldn't load")
    const member = await personByMember({ ...from, soci: { ...from.soci, list: down } }, fakeDirectory(), "acc-sara")
    assert.equal(member.socio.status, "failed")
    assert.equal(member.record.status, "failed", "it is found through the register")
    assert.deepEqual(views.unreadHistories(member), ["volunteer", "socio"])
    assert.equal(views.historySummary(member).headline, "Couldn't load", "never an empty history")
    assert.deepEqual(views.unreadHistories(view), ["socio"])
    const searchless = { ...from, people: { ...from.people, searchAccounts: down } }
    const stranger = { ...fakeDirectory().find(({ id }) => id === "acc-sara"), id: "acc-someone-else" }
    const unsearched = await personByMember(searchless, [stranger], "acc-someone-else")
    assert.equal(unsearched.suggested, "failed")
    assert.equal(views.volunteerSummary(unsearched.record, unsearched.suggested).headline, "Couldn't load")
    assert.equal(views.historySummary(view).detail, "Some changes couldn’t load")
  } finally {
    console.error = error
  }
  assert.equal(logged.length, 3)
})

void test("two records that no longer point at each other are not one person", async () => {
  const from = await sources()
  // Between the two reads, the account was linked elsewhere.
  const moved = { ...from.soci, get: async (input) => ({ ...(await from.soci.get(input)), person: null }) }
  const byRecord = await personByRecord({ ...from, soci: moved }, "P-0003")
  assert.equal(views.recordOf(byRecord)?.id, "P-0003")
  assert.equal(byRecord.socio.status, "failed", "reading them again tells")

  const getPerson = async (id) => ({ ...(await from.people.getPerson(id)), socio: { number: 8 } })
  const bySocio = await personBySocio({ ...from, people: { ...from.people, getPerson } }, 7)
  assert.equal(views.socioOf(bySocio)?.number, 7)
  assert.equal(bySocio.record.status, "failed")

  // The register couldn't be joined on the way back: nothing contradicts the first read.
  const unread = async (id) => ({ ...(await from.people.getPerson(id)), socio: undefined })
  const unjoined = await personBySocio({ ...from, people: { ...from.people, getPerson: unread } }, 7)
  assert.equal(views.recordOf(unjoined)?.id, "P-0003")
})

void test("what the viewer may no longer read leaves the page", async () => {
  const view = await personByMember(await sources(), fakeDirectory(), "acc-sara")
  const all = { people: true, linking: true, soci: true, members: true }
  assert.deepEqual(views.allowedView(view, all), view)
  assert.deepEqual(Object.keys(views.allowedView(view, { ...all, people: false })), ["socio", "member"])
  assert.deepEqual(Object.keys(views.allowedView(view, { ...all, soci: false })), ["record", "member"])
  assert.deepEqual(Object.keys(views.allowedView(view, { ...all, members: false })), ["record", "socio"])
  const suggested = { ...view, suggested: { id: "P-0003", name: "Sara Colombo" } }
  assert.equal("suggested" in views.allowedView(suggested, all), true)
  assert.equal("suggested" in views.allowedView(suggested, { ...all, people: false }), false)
  assert.equal("suggested" in views.allowedView(suggested, { ...all, linking: false }), false)
})

void test("only the account with the socio's object ID is the page's own", () => {
  const found = { status: "found", member: { id: "acc-ada", mail: "ada.verdi@polinetwork.org" } }
  const own = { socio: socio({ entraObjectId: "acc-ada" }) }
  assert.deepEqual(views.directoryKey(own), { id: "acc-ada" })
  assert.equal(views.contactsOf(views.withDirectory(own, found)).mailbox.value, "ada.verdi@polinetwork.org")
  assert.equal(views.withDirectory(own, { status: "loading" }), own)
  assert.equal(views.directoryKey({ socio: socio({ entraObjectId: "acc-ada", accountState: "deleted" }) }), null)

  const identity = { name: "Ada Neri", email: "ada.neri@polinetwork.org", microsoft365Linked: true, telegram: null }
  const volunteer = { record: record({ identity, account: linked }) }
  assert.deepEqual(views.directoryKey(volunteer), { mail: "ada.neri@polinetwork.org" })
  assert.equal(views.withDirectory(volunteer, found), volunteer, "an address may have passed to somebody else")
})

void test("the tab asked for opens when the viewer has it, else the list's own", () => {
  const both = { record: record(), socio: socio() }
  assert.equal(views.openTab(both, { kind: "record", personId: "P-0100" }, undefined), "volunteer")
  assert.equal(views.openTab(both, { kind: "socio", number: "12" }, undefined), "socio")
  assert.equal(views.openTab(both, { kind: "member", memberId: "x" }, undefined), "accounts")
  assert.equal(views.openTab(both, { kind: "record", personId: "P-0100" }, "history"), "history")
  assert.equal(views.openTab({ socio: socio() }, { kind: "socio", number: "12" }, "volunteer"), "socio")
})

void test("contacts are listed once, and what no record says is not known", () => {
  const identity = { name: "Ada Neri", email: "ada.neri@polinetwork.org", microsoft365Linked: true, telegram: null }
  const same = views.contactsOf({
    record: record({ contactEmail: "Ada.Neri@polinetwork.org", phone: "+39 333 123 4567", identity, account: linked }),
    socio: socio({ phone: "3331234567" }),
  })
  assert.equal(same.mailbox.value, "ada.neri@polinetwork.org")
  assert.equal(same.emails, "mailbox", "the contact email is the PoliNetwork address")
  assert.deepEqual(same.phones, [{ value: "+39 333 123 4567", from: "Volunteer profile" }])
  assert.equal(same.telegram, null, "Auth tells Telegram only for accounts that hold a role")

  const google = { ...identity, email: "ada@gmail.com", microsoft365Linked: false }
  const separate = views.contactsOf({
    record: record({ contactEmail: "ada@example.org", identity: google, account: linked, assignments: [admin] }),
  })
  assert.equal(separate.mailbox, null, "an address someone typed is never the PoliNetwork one")
  assert.deepEqual(
    separate.emails.map(({ value }) => value),
    ["ada@example.org", "ada@gmail.com"]
  )
  assert.deepEqual(separate.phones, [], "the record says there is none")
  assert.equal(separate.telegram, "none")

  const unmatched = views.contactsOf({ record: { status: "unmatched" }, socio: socio({ accountState: "deleted" }) })
  assert.equal(unmatched.emails, null)
  assert.equal(unmatched.telegram, null)
  assert.equal(unmatched.mailbox.deleted, true)

  const renamed = views.contactsOf({ socio: socio(), member: { mail: "ada.verdi@polinetwork.org" } })
  assert.equal(renamed.mailbox.value, "ada.verdi@polinetwork.org", "the register only noted the address at admission")

  assert.equal(views.formatPhone("+393331234567"), "+39 333 123 4567")
  assert.equal(views.formatPhone("+33612345678"), "+33612345678")
})

void test("each tab says the most urgent thing first", () => {
  const roles = (...assignments) => views.volunteerSummary(record({ assignments }))
  assert.equal(roles(admin).headline, "Admin")
  assert.equal(roles(admin).detail, "Since 1 Feb 2026")
  assert.equal(roles(admin, { ...admin, id: "a2", status: "needs_approval" }).tone, "warning")
  assert.equal(roles({ ...admin, status: "pending" }).detail, "Pending until linked")
  assert.equal(roles().detail, "Never had one")

  const unmatched = views.socioSummary({ status: "unmatched" })
  assert.equal(unmatched.detail, "Can’t tell without PoliNetwork APS", "never says they aren't a socio")
  const due = { label: "2026/27", status: "due" }
  assert.equal(views.socioSummary(socio({ fee: due, fees: [due] })).detail, "Fee 2026/27 due")
  const ended = socio({ endedOn: "2025-12-31", endReason: "resigned", mismatch: "ended_still_in_group" })
  assert.equal(views.socioSummary(ended).detail, "Still in the Soci group")
  assert.equal(views.socioSummary(ended).tone, "warning")

  assert.equal(views.accountsSummary({ record: record() }).headline, "None linked")
  assert.equal(views.accountsSummary({ record: record({ account: linked }) }).headline, "Sign-in only")
  assert.equal(views.accountsSummary({ member: { isMember: false } }).headline, "Microsoft 365")
})

void test("both histories read as one, newest first", () => {
  const entries = views.historyOf({
    record: record({ activity: [{ at: "2026-01-02T10:00:00.000Z", actor: "a", text: "Created the record" }] }),
    socio: socio({
      activity: [
        { at: "2026-03-01T10:00:00.000Z", actor: "b", text: "Paid" },
        { at: "2025-01-01T10:00:00.000Z", actor: "b", text: "Admitted" },
      ],
    }),
  })
  assert.deepEqual(
    entries.map(({ text, source }) => [text, source]),
    [
      ["Paid", "socio"],
      ["Created the record", "volunteer"],
      ["Admitted", "socio"],
    ]
  )
})

void test("the fees in view are this year's and every open one", () => {
  const fee = (label, status) => ({ label, status })
  const fees = [fee("2026/27", "paid"), fee("2025/26", "due"), fee("2024/25", "paid"), fee("2023/24", "exempt")]
  const { shown, settled } = views.splitFees({ fees, fee: fees[0] })
  assert.deepEqual(
    shown.map(({ label }) => label),
    ["2026/27", "2025/26"]
  )
  assert.equal(settled.length, 2)
  // Ended: no fee this year, so what was paid is all history.
  assert.equal(views.splitFees({ fees: fees.slice(2), fee: null }).shown.length, 0)
})
