import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

// Run the agent-mode People and Soci APIs under Node, resolving the same extensionless source imports as Vite.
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

const { personDetailSchema, personRowSchema, myAreaSchema } = await import("../src/features/people/people.contract.ts")
const { hasSocioNumbers, TELEGRAM_TEST } = await import("../src/features/people/people-format.ts")
const { fakePeopleApi } = await import("../src/features/people/people.fake.server.ts")
const { fakeSociApi } = await import("../src/features/soci/soci.fake.server.ts")
const { socioDetailSchema } = await import("../src/features/soci/socio-detail.ts")

const HR = ["admin:access", "people:read", "people:write", "people:self"]
const DIRETTIVO = [...HR, "soci:read"]

void test("the person page joins the socio through the linked account, only for soci:read", async () => {
  const direttivo = fakePeopleApi({ permissions: DIRETTIVO, personId: "P-0002" })
  const giulia = personDetailSchema.parse(await direttivo.getPerson("P-0001"))
  assert.equal(giulia.identity?.name, "Giulia Rossi")
  assert.equal(giulia.identity?.nameVerified, true, "a PoliNetwork APS name is verified")
  assert.equal(giulia.identity?.microsoft365Linked, true)
  assert.equal(giulia.socio?.number, 1)
  assert.equal(giulia.socio?.status, "active")
  assert.equal(giulia.socio?.currentFee?.status, "paid")

  const luca = await direttivo.getPerson("P-0004")
  assert.equal(luca.socio?.status, "ended")
  assert.equal(luca.socio?.endReason, "resigned")

  // P-0005's PoliNetwork APS account is in the Soci group with no register entry.
  const chiara = await direttivo.getPerson("P-0005")
  assert.equal(chiara.identity?.microsoft365Linked, true)
  assert.equal(chiara.socio, null)

  // Socio 4 linked his record with Google: no PoliNetwork APS, so People can't find him.
  const marco = await direttivo.getPerson("P-0002")
  assert.equal(marco.identity?.microsoft365Linked, false)
  assert.equal(marco.identity?.nameVerified, false, "a Google name is self-declared")
  assert.equal(marco.socio, null)

  const unlinked = await direttivo.getPerson("P-0008")
  assert.equal(unlinked.identity, null)
  assert.equal(unlinked.socio, null)

  const hr = fakePeopleApi({ permissions: HR, personId: "P-0002" })
  const withoutSoci = await hr.getPerson("P-0001")
  assert.equal(withoutSoci.identity?.microsoft365Linked, true, "the account is people:read's")
  assert.equal("socio" in withoutSoci, false, "without soci:read the field is absent, so it says nothing")
})

void test("the contract takes the backend's answers the fakes never give", async () => {
  const direttivo = fakePeopleApi({ permissions: DIRETTIVO, personId: "P-0002" })
  const { socio, ...unreadable } = await direttivo.getPerson("P-0001")
  assert.ok(socio, "P-0001 is a socio")
  // soci:read, but the register couldn't be read: `socio` is absent, which the Socio card tells from `null`.
  assert.equal("socio" in personDetailSchema.parse(unreadable), false)
  // An older Auth that doesn't tell self-declared names apart: `nameVerified` is absent, and stays unknown.
  const { nameVerified, ...identity } = unreadable.identity
  assert.equal(nameVerified, true)
  assert.equal("nameVerified" in personDetailSchema.parse({ ...unreadable, identity }).identity, false)

  const row = (await direttivo.listPeople()).find((candidate) => candidate.id === "P-0001")
  const { socioNumber, ...withoutNumber } = row
  assert.equal(socioNumber, 1)
  assert.equal("socioNumber" in personRowSchema.parse(withoutNumber), false)
  assert.equal(hasSocioNumbers([withoutNumber]), false, "no column of dashes when the register can't be read")
  assert.equal(hasSocioNumbers([withoutNumber, row]), true)
})

void test("the lists add the member number only for soci:read", async () => {
  const direttivo = fakePeopleApi({ permissions: DIRETTIVO, personId: "P-0002" })
  const rows = (await direttivo.listPeople()).map((row) => personRowSchema.parse(row))
  const byId = new Map(rows.map((row) => [row.id, row]))
  assert.equal(byId.get("P-0001")?.socioNumber, 1)
  assert.equal(byId.get("P-0003")?.socioNumber, 7)
  assert.equal(byId.get("P-0002")?.socioNumber, null)
  const admins = await direttivo.listAdmins()
  assert.equal(admins.find((row) => row.person.id === "P-0009")?.person.socioNumber, 23)

  const hr = fakePeopleApi({ permissions: HR, personId: "P-0002" })
  assert.ok((await hr.listPeople()).every((row) => !("socioNumber" in row)))
  assert.ok((await hr.listAdmins()).every((row) => !("socioNumber" in row.person)))
})

void test("the socio page links the People record only for people:read", async () => {
  const withPeople = fakeSociApi({ socio: "none", permissions: ["admin:access", "soci:read", "people:read"] })
  const giulia = socioDetailSchema.parse(await withPeople.get({ number: 1 }))
  assert.equal(giulia.person?.id, "P-0001")
  assert.ok(giulia.person?.roles.some((role) => role.kind === "team" && role.team === "it"))
  assert.ok(
    giulia.person?.roles.every((role) => role.kind !== "admin"),
    "an ended role isn't current"
  )
  assert.equal((await withPeople.get({ number: 4 })).person, null, "a socio who signed in with Google")

  const sociOnly = fakeSociApi({ socio: "none", permissions: ["admin:access", "soci:read"] })
  assert.equal("person" in (await sociOnly.get({ number: 1 })), false)
})

void test("My area says what the signed-in account has set up", async () => {
  const sara = fakePeopleApi({ permissions: ["people:self"], personId: "P-0003" })
  const area = myAreaSchema.parse(await sara.getMyArea())
  assert.deepEqual(area.identity, { telegramLinked: true, microsoft365Linked: true, socio: true })

  const none = myAreaSchema.parse(await fakePeopleApi({ permissions: ["people:self"], personId: "none" }).getMyArea())
  assert.equal(none.state, "none")
  assert.deepEqual(none.identity, { telegramLinked: true, microsoft365Linked: false, socio: false })

  // AGENT_SOCIO: a socio without a People record, as Soci's fake shows them in My area.
  const socio = fakePeopleApi({ permissions: ["people:self"], personId: "none", socio: "7" })
  assert.deepEqual((await socio.getMyArea()).identity, { telegramLinked: true, microsoft365Linked: true, socio: true })

  // AGENT_SOCIO=none: no socio, as Soci's fake answers `me.get`, even for a record whose account is a socio's.
  const noSocio = fakePeopleApi({ permissions: ["people:self"], personId: "P-0003", socio: "none" })
  assert.deepEqual((await noSocio.getMyArea()).identity, {
    telegramLinked: true,
    microsoft365Linked: true,
    socio: false,
  })
})

void test("the Telegram filter keeps rows with or without a linked Telegram", () => {
  assert.equal(TELEGRAM_TEST.linked({ telegram: { id: "1", username: null } }), true)
  assert.equal(TELEGRAM_TEST.not_linked({ telegram: { id: "1", username: null } }), false)
  assert.equal(TELEGRAM_TEST.not_linked({ telegram: null }), true)
})

void test("My area keeps each account's checklist choices, and the first time everything was done", async () => {
  // Two linked records, so each has its own account: choices start unset, and one's never shows on the other's.
  const mine = fakePeopleApi({ permissions: ["people:self"], personId: "P-0030" })
  const other = fakePeopleApi({ permissions: ["people:self"], personId: "P-0033" })
  const unset = { notSocio: false, passkeyDismissed: false, doneSince: null }
  assert.deepEqual(myAreaSchema.parse(await mine.getMyArea()).checklist, unset)
  assert.deepEqual(myAreaSchema.parse(await other.getMyArea()).checklist, unset)
  assert.deepEqual(await mine.updateMyChecklist({ notSocio: true }), { ...unset, notSocio: true })
  const done = await mine.updateMyChecklist({ passkeyDismissed: true, done: true })
  assert.ok(done.doneSince)
  assert.equal((await mine.updateMyChecklist({ done: true })).doneSince, done.doneSince, "the first time stays")
  assert.deepEqual((await mine.getMyArea()).checklist, done)
  assert.deepEqual((await other.getMyArea()).checklist, unset, "another account's choices stay its own")
  await other.updateMyChecklist({ passkeyDismissed: true })
  assert.deepEqual((await mine.getMyArea()).checklist, done)
  assert.equal((await mine.updateMyChecklist({ done: false })).doneSince, null)
  await assert.rejects(fakePeopleApi({ permissions: [], personId: "P-0030" }).updateMyChecklist({ notSocio: true }))
})
