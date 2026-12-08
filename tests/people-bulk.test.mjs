import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { registerHooks } from "node:module"
import test from "node:test"

// Run the agent-mode People API under Node, resolving the same extensionless source imports as Vite.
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

const contract = await import("../src/features/people/people.contract.ts")
const bulk = await import("../src/features/people/people-bulk.ts")
const { fakePeopleApi } = await import("../src/features/people/people.fake.server.ts")

const ALL = ["people:read", "people:write", "people:appoint", "people:link", "people:self"]

void test("bulk inputs: dry run off unless asked, at most 500 rows, each person once", () => {
  const { assignAdminsInputSchema, addTeamMembersInputSchema, createPeopleInputSchema, personIdsInputSchema } = contract
  assert.deepEqual(personIdsInputSchema.parse({ personIds: ["P-0001"] }), { personIds: ["P-0001"], dryRun: false })
  assert.equal(personIdsInputSchema.safeParse({ personIds: [] }).success, false)
  assert.equal(personIdsInputSchema.safeParse({ personIds: ["P-0001", "P-0001"] }).success, false)
  assert.equal(personIdsInputSchema.safeParse({ personIds: ["someone"] }).success, false)
  const many = Array.from({ length: 501 }, (_, n) => `P-${String(n).padStart(4, "0")}`)
  assert.equal(personIdsInputSchema.safeParse({ personIds: many }).success, false)
  assert.equal(personIdsInputSchema.safeParse({ personIds: many.slice(0, 500) }).success, true)

  const person = { firstName: "Giulia", lastName: "Rossi", contactEmail: "", phone: "" }
  assert.deepEqual(createPeopleInputSchema.parse({ people: [person] }), {
    people: [person],
    allowDuplicates: [],
    dryRun: false,
  })
  assert.equal(createPeopleInputSchema.safeParse({ people: [{ ...person, contactEmail: "nope" }] }).success, false)
  assert.equal(createPeopleInputSchema.safeParse({ people: [person], allowDuplicates: [500] }).success, false)

  assert.deepEqual(assignAdminsInputSchema.parse({ personIds: ["P-0001"], since: "2026-12-01" }), {
    personIds: ["P-0001"],
    since: "2026-12-01",
    capoId: null,
    dryRun: false,
  })
  const members = [{ personId: "P-0001", role: "member" }]
  assert.deepEqual(addTeamMembersInputSchema.parse({ teamId: "it", since: "2026-12-01", members, dryRun: true }), {
    teamId: "it",
    since: "2026-12-01",
    members: [{ personId: "P-0001", role: "member", fields: {} }],
    dryRun: true,
  })
  assert.equal(
    addTeamMembersInputSchema.safeParse({ teamId: "it", since: "2026-12-01", members: [...members, ...members] })
      .success,
    false
  )
})

void test("bulk answers parse as the backend sends them", () => {
  const rows = [
    { index: 0, personId: "P-0001", status: "done", message: "Invite queued." },
    { index: 1, personId: "P-0002", status: "skipped", reason: "invite_open", message: "Already invited." },
    { index: 2, personId: null, status: "failed", reason: "no_contact_email", message: "No contact email." },
  ]
  assert.deepEqual(contract.sentInvitesSchema.parse({ rows, queuedEmails: 1, estimatedSeconds: 42 }).rows, rows)
  assert.equal(contract.roleBatchSchema.parse({ batchId: null, rows }).batchId, null)
  assert.equal(
    contract.batchStatusSchema.parse({
      batchId: "00000000-0000-4000-8000-000000000001",
      rows: [{ personId: "P-0001", status: "waiting", message: "Waiting to be sent to PoliNetwork Auth." }],
    }).rows[0].status,
    "waiting"
  )
  assert.equal(
    contract.personBulkRowSchema.safeParse({ index: 0, personId: null, status: "pending", message: "" }).success,
    false
  )
  const mail = { status: "failed", error: "Mailbox unavailable", attemptedAt: "2026-12-01T10:00:00.000Z" }
  const invite = { personId: "P-0001", name: "Giulia Rossi", email: "g@example.org", sentOn: "2026-11-01" }
  const parsed = contract.inviteSchema.parse({
    ...invite,
    expiresOn: "2026-11-15",
    sentBy: "sub",
    status: "expired",
    mail,
  })
  assert.equal(parsed.mail.status, "failed")
})

void test("the MCP offers the bulk operations, destructive when they email people or break links", async () => {
  const source = await readFile(new URL("../src/mcp/operations/people.ts", import.meta.url), "utf8")
  const expected = {
    "people.persons.createMany": ["write", "createPeopleInputSchema"],
    "people.admins.assignMany": ["write", "assignAdminsInputSchema"],
    "people.teams.addMembers": ["write", "addTeamMembersInputSchema"],
    "people.invites.sendMany": ["destructive", "personIdsInputSchema"],
    "people.invites.revokeMany": ["destructive", "personIdsInputSchema"],
    "people.batches.get": ["read", "batchInputSchema"],
  }
  for (const [name, [kind, input]] of Object.entries(expected)) {
    const match = source.match(
      new RegExp(`(read|write|destructive)\\("${name.replaceAll(".", "\\.")}"[^]*?input: (\\w+)`)
    )
    assert.ok(match, `${name} is an operation`)
    assert.equal(match[1], kind, name)
    assert.equal(match[2], input, name)
  }
  // Each bulk operation tells agents to show a dry run first.
  assert.match(source, /Always call it with dryRun: true first, show the user its rows/)
  assert.equal(source.match(/\$\{BULK_NOTE\}/g)?.length, 5)
})

void test("selection actions apply to the records they can change", () => {
  const sent = { status: "sent", error: null, attemptedAt: null }
  const failed = { ...sent, status: "failed", error: "Refused" }
  const record = (id, account, assignments = []) => ({ id, account, assignments })
  const invite = (mail) => ({ status: "invite", email: "", sentOn: "", expiresOn: "", sentBy: "", mail })
  const none = record("P-0001", { status: "none" })
  const expired = record("P-0002", { status: "none" })
  const open = record("P-0003", invite(sent))
  const bounced = record("P-0004", invite(failed))
  const linked = record("P-0005", { status: "linked" }, [{ kind: "admin", endedOn: null }])
  const invites = new Map([
    ["P-0002", { status: "expired", mail: sent }],
    ["P-0003", { status: "open", mail: sent }],
    ["P-0004", { status: "open", mail: failed }],
  ])
  const targets = bulk.bulkTargets([none, expired, open, bounced, linked], invites)
  const ids = (people) => people.map((person) => person.id)
  assert.deepEqual(ids(targets.invite), ["P-0001"])
  assert.deepEqual(ids(targets.resend), ["P-0002", "P-0004"])
  assert.deepEqual(ids(targets.revoke), ["P-0002", "P-0003", "P-0004"])
  assert.deepEqual(ids(targets.admin), ["P-0001", "P-0002", "P-0003", "P-0004"])
  assert.equal(targets.team.length, 5)
  assert.equal(bulk.sendingTimeText(0), "within a minute")
  assert.equal(bulk.sendingTimeText(340), "about 6 minutes")
})

void test("pasted rows and CSV files become rows of cells", () => {
  assert.deepEqual(bulk.parseTable("Nome\tCognome\nGiulia\tRossi\n\n"), [
    ["Nome", "Cognome"],
    ["Giulia", "Rossi"],
  ])
  assert.deepEqual(bulk.parseTable('﻿first,last,email\r\n"Rossi, jr",Bianchi,"a""b@example.org"\r\n'), [
    ["first", "last", "email"],
    ["Rossi, jr", "Bianchi", 'a"b@example.org'],
  ])
  assert.deepEqual(bulk.parseTable('a, "Rossi, M", b'), [["a", "Rossi, M", "b"]])
  // The delimiter comes from the first line that isn't blank, and ignores what quoted fields hold.
  assert.deepEqual(bulk.parseTable("\n\nGiulia\tRossi"), [["Giulia", "Rossi"]])
  assert.deepEqual(bulk.parseTable('"Anna, Maria";Rossi\nLuca;Verdi'), [
    ["Anna, Maria", "Rossi"],
    ["Luca", "Verdi"],
  ])
  assert.deepEqual(bulk.parseTable("Nome;Cognome\nLuca;Verdi"), [
    ["Nome", "Cognome"],
    ["Luca", "Verdi"],
  ])
})

void test("columns are guessed from headers, else in the usual order with addresses as the email", () => {
  assert.deepEqual(bulk.guessColumns([["Cognome", "Nome", "E-mail", "Note"]]), {
    header: true,
    mapping: ["lastName", "firstName", "contactEmail", null],
  })
  assert.deepEqual(bulk.guessColumns([["Giulia", "Rossi", "giulia@example.org"]]), {
    header: false,
    mapping: ["firstName", "lastName", "contactEmail"],
  })
  assert.deepEqual(bulk.guessColumns([["giulia@example.org", "Giulia", "Rossi"]]).mapping, [
    "contactEmail",
    "firstName",
    "lastName",
  ])
  // An unknown header over a column of addresses still names the columns.
  assert.deepEqual(
    bulk.guessColumns([
      ["Nome completo", "Indirizzo"],
      ["Giulia Rossi", "giulia@example.org"],
    ]),
    { header: true, mapping: ["firstName", "contactEmail"] }
  )
  // A first person without an address, or with a mistyped one, is still a person.
  for (const first of ["", "giulia@"])
    assert.equal(
      bulk.guessColumns([
        ["Anna Bianchi", first],
        ["Giulia Rossi", "giulia@example.org"],
      ]).header,
      false
    )
  assert.equal(bulk.mappingProblem(["firstName", null]), "Choose the columns with the first and last names.")
  assert.equal(bulk.mappingProblem(["firstName", "firstName", "lastName"]), "Two columns are First name: choose one.")
  assert.equal(bulk.mappingProblem(["firstName", "lastName"]), null)
})

void test("imported rows are checked as Add person checks one", () => {
  const course = (code, name, regulation, active = true) => ({
    code,
    name,
    level: "bachelor",
    school: "3i",
    regulation,
    campuses: [],
    languages: [],
    active,
  })
  const courses = [
    course(1, "Ingegneria Informatica", "96/23"),
    course(2, "Ingegneria Informatica", "270"),
    course(3, "Design della Comunicazione", "96/23", false),
  ]
  const mapping = ["firstName", "lastName", "contactEmail", "course", "campus"]
  const rows = bulk.importRows(
    [
      ["Nome", "Cognome", "Email", "Corso", "Sede"],
      ["Giulia", "Rossi", "giulia@example.org", "ingegneria informatica", "Milano Leonardo"],
      ["Luca", "Verdi", "", "2", "Esterno"],
      ["Anna", "Neri", "not-an-email", "", ""],
      ["Marco", "Blu", "", "Design della Comunicazione", ""],
      ["Sara", "Gialli", "", "", "Roma"],
      ["", "Solo", "", "", ""],
    ],
    true,
    mapping,
    courses
  )
  assert.deepEqual(
    rows.map((row) => row.line),
    [2, 3, 4, 5, 6, 7]
  )
  assert.deepEqual(rows[0], {
    line: 2,
    name: "Giulia Rossi",
    ok: true,
    person: {
      firstName: "Giulia",
      lastName: "Rossi",
      contactEmail: "giulia@example.org",
      phone: "",
      courseCode: 1,
      campus: "leonardo",
    },
  })
  // By code, a course under the old regulation too; by name, the current one.
  assert.equal(rows[1].ok, true)
  assert.equal(rows[1].person.courseCode, 2)
  assert.equal(rows[1].person.campus, "external")
  assert.match(rows[2].problem, /isn't an email address/)
  assert.match(rows[3].problem, /No active course/)
  assert.match(rows[4].problem, /Unknown campus/)
  assert.match(rows[5].problem, /First name is missing/)
})

void test("agent mode's bulk invites: a dry run changes nothing, rows pass or fail on their own", async () => {
  const hr = fakePeopleApi({ permissions: ALL, personId: "P-0002" })
  const people = await hr.listPeople()
  const unlinked = people.filter((person) => person.account.status === "none").map((person) => person.id)
  const noEmail = people.find((person) => !person.contactEmail)
  assert.ok(noEmail && unlinked.includes(noEmail.id), "a record without a contact email to invite")
  const linked = people.find((person) => person.account.status === "linked")

  const dry = await hr.sendInvites({ personIds: [...unlinked, linked.id], dryRun: true })
  assert.equal(dry.rows.length, unlinked.length + 1)
  assert.equal(dry.rows.find((row) => row.personId === noEmail.id).reason, "no_contact_email")
  assert.equal(dry.rows.find((row) => row.personId === linked.id).status, "skipped")
  assert.equal(dry.queuedEmails, dry.rows.filter((row) => row.status === "done").length)
  assert.ok(dry.queuedEmails > 0 && dry.estimatedSeconds > 0)
  assert.deepEqual(await hr.listPeople(), people, "a dry run changes nothing")

  const failed = (await hr.listInvites()).find((invite) => invite.mail.status === "failed")
  const real = await hr.sendInvites({ personIds: [failed.personId, ...unlinked] })
  assert.match(real.rows[0].message, /again: the last email failed/)
  const after = await hr.listPeople()
  for (const row of real.rows.filter((candidate) => candidate.status === "done")) {
    const account = after.find((person) => person.id === row.personId).account
    assert.equal(account.status, "invite")
    assert.equal(account.mail.status, "pending")
  }

  const again = await hr.sendInvites({ personIds: [failed.personId], dryRun: true })
  assert.equal(again.rows[0].reason, "invite_open", "an invite that still works is skipped")
  const revoked = await hr.revokeInvites({ personIds: [failed.personId, linked.id] })
  assert.deepEqual(
    revoked.map((row) => row.status),
    ["done", "skipped"]
  )
})

void test("agent mode's overlapping dry runs leave nothing behind", async () => {
  const hr = fakePeopleApi({ permissions: ALL, personId: "P-0002" })
  const before = await hr.listInvites()
  const unlinked = (await hr.listPeople())
    .filter((person) => person.account.status === "none" && person.contactEmail)
    .map((person) => person.id)
  // React runs a dialog's check twice in development, at the same time.
  const [first, second] = await Promise.all([
    hr.sendInvites({ personIds: unlinked, dryRun: true }),
    hr.sendInvites({ personIds: unlinked, dryRun: true }),
  ])
  assert.deepEqual(first, second)
  assert.deepEqual(await hr.listInvites(), before)
})

void test("agent mode's bulk adds flag likely duplicates, and role changes skip what's already there", async () => {
  const hr = fakePeopleApi({ permissions: ALL, personId: "P-0002" })
  const [existing] = await hr.listPeople()
  const person = (firstName, lastName, contactEmail = "") => ({ firstName, lastName, contactEmail, phone: "" })
  const input = [
    person("Nuova", "Persona", "nuova@example.org"),
    person(existing.firstName, existing.lastName),
    person("Altra", "Persona", "NUOVA@example.org"),
  ]
  const dry = await hr.createPeople({ people: input, dryRun: true })
  assert.deepEqual(
    dry.map((row) => [row.status, row.reason ?? null, row.personId]),
    [
      ["done", null, null],
      ["skipped", "possible_duplicate", existing.id],
      ["skipped", "possible_duplicate", null],
    ]
  )
  assert.match(dry[2].message, /row 1/)
  const created = await hr.createPeople({ people: input, allowDuplicates: [1] })
  assert.deepEqual(
    created.map((row) => row.status),
    ["done", "done", "skipped"]
  )
  const ids = created.filter((row) => row.status === "done").map((row) => row.personId)

  const admins = await hr.assignAdmins({
    personIds: [...ids, ...(await hr.listAdmins()).slice(0, 1).map((a) => a.person.id)],
    since: new Date().toISOString().slice(0, 10),
  })
  assert.deepEqual(
    admins.rows.map((row) => row.status),
    ["done", "done", "skipped"]
  )
  assert.equal(admins.batchId, null, "unlinked records send nothing to Auth")

  // A row's own checks come before the duplicate check, with their reason codes, as in the backend.
  const [invalid] = await hr.createPeople({
    people: [{ ...person(existing.firstName, existing.lastName), courseCode: 999999 }],
    dryRun: true,
  })
  assert.deepEqual([invalid.status, invalid.reason], ["failed", "course_invalid"])
  // Without people:read, a duplicate doesn't say which record it looks like.
  const writer = fakePeopleApi({ permissions: ["people:write"], personId: "P-0002" })
  const [hidden] = await writer.createPeople({ people: [person(existing.firstName, existing.lastName)], dryRun: true })
  assert.equal(hidden.personId, null)
  assert.doesNotMatch(hidden.message, /P-\d{4}/)
})

void test("agent mode's overlapping role batches keep their own changes", async () => {
  const hr = fakePeopleApi({ permissions: ALL, personId: "P-0002" })
  const linked = (await hr.listPeople())
    .filter(
      (person) =>
        person.id !== "P-0002" &&
        person.account.status === "linked" &&
        !person.assignments.some((a) => a.endedOn === null && (a.kind === "admin" || a.status === "sent"))
    )
    .map((person) => person.id)
  assert.ok(linked.length >= 2, "the fixtures have linked records to make admins")
  const since = new Date().toISOString().slice(0, 10)
  // The second call skips the record the first makes admin: that change isn't its own.
  const [first, second] = await Promise.all([
    hr.assignAdmins({ personIds: [linked[0]], since }),
    hr.assignAdmins({ personIds: [linked[0], linked[1]], since }),
  ])
  assert.deepEqual(
    second.rows.map((row) => row.status),
    ["skipped", "done"]
  )
  for (const [result, personId] of [
    [first, linked[0]],
    [second, linked[1]],
  ]) {
    assert.ok(result.batchId)
    const batch = await hr.getBatch(result.batchId)
    assert.deepEqual(
      batch.rows.map((row) => row.personId),
      [personId]
    )
  }
})
