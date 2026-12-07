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
const format = await import("../src/features/people/people-format.ts")
const { peopleReasonOf } = await import("../src/features/people/people-reasons.ts")
const { PERMISSIONS } = await import("../src/server/permissions.ts")
const { fakePeopleApi } = await import("../src/features/people/people.fake.server.ts")

const HR = ["people:read", "people:write", "people:link", "people:delete"]
/** HR's own account is P-0002's (`sub-0002`): an agent viewer acting as someone else. */
const hr = fakePeopleApi({ permissions: HR, personId: "P-0021" })

async function refusal(promise) {
  try {
    await promise
  } catch (error) {
    return { reason: peopleReasonOf(error), message: error.message }
  }
  assert.fail("expected a refusal")
}

void test("people:delete is a permission, and the inputs follow the backend's contract", () => {
  assert.ok(PERMISSIONS.includes("people:delete"))
  const { deletePersonInputSchema, mergePersonsInputSchema, personDetailSchema } = contract
  assert.deepEqual(deletePersonInputSchema.parse({ personId: "P-0041" }), { personId: "P-0041", dryRun: false })
  assert.equal(deletePersonInputSchema.safeParse({ personId: "someone" }).success, false)
  assert.deepEqual(mergePersonsInputSchema.parse({ keepId: "P-0042", removeId: "P-0027", dryRun: true }), {
    keepId: "P-0042",
    removeId: "P-0027",
    dryRun: true,
  })
  assert.equal(mergePersonsInputSchema.safeParse({ keepId: "P-0042", removeId: "P-0042" }).success, false)
  // persons.get says whether the record may be deleted.
  assert.equal(
    personDetailSchema.shape.deletion.safeParse({ allowed: true, reason: null, message: null }).success,
    true
  )
  for (const reason of ["record_was_linked", "role_was_sent", "mail_sending", "records_both_linked"])
    assert.ok(contract.PEOPLE_REASONS.includes(reason), reason)
})

void test("persons.get offers Delete only for a record that never became real", async () => {
  const test = await hr.getPerson("P-0041")
  assert.deepEqual(test.deletion, { allowed: true, reason: null, message: null })
  contract.personDetailSchema.parse(test)

  const linked = await hr.getPerson("P-0021")
  assert.equal(linked.deletion.allowed, false)
  assert.equal(linked.deletion.reason, "record_was_linked")
  assert.match(linked.deletion.message, /End their roles instead, or merge the record into the right one\./)

  // Unlinked now, but it was linked once: its history says so.
  const owner = fakePeopleApi({ permissions: [...HR, "people:appoint"], personId: "P-0007" })
  await owner.unlinkAccount({ personId: "P-0025", reason: "Wrong account" })
  assert.equal((await hr.getPerson("P-0025")).deletion.reason, "record_was_linked")

  // A row looks deletable when it is unlinked and every role is still pending; the dry run decides.
  const rows = await hr.listPeople()
  const row = (id) => rows.find((person) => person.id === id)
  assert.equal(format.mayBeDeleted(row("P-0041")), true)
  assert.equal(format.mayBeDeleted(row("P-0021")), false)
})

void test("Delete record: a dry run deletes nothing, then the record goes with its invite", async () => {
  const preview = await hr.deletePerson({ personId: "P-0041", dryRun: true })
  assert.deepEqual(preview, {
    person: { id: "P-0041", name: "Persona DiTest" },
    assignments: 1,
    note: true,
    activity: 2,
    invitesRevoked: 1,
  })
  assert.equal((await hr.getPerson("P-0041")).id, "P-0041")
  contract.deletedPersonSchema.parse(preview)

  assert.deepEqual(await hr.deletePerson({ personId: "P-0041", dryRun: false }), preview)
  await assert.rejects(hr.getPerson("P-0041"), /no longer exists/)
  assert.equal(
    (await hr.listInvites()).some((invite) => invite.personId === "P-0041"),
    false
  )
})

void test("Delete record is refused with a reason, and needs people:delete", async () => {
  const linked = await hr.getPerson("P-0021")
  assert.deepEqual(await refusal(hr.deletePerson({ personId: "P-0021", dryRun: true })), {
    reason: "record_was_linked",
    message: `${linked.firstName} ${linked.lastName} is or was linked to an account, so the record can't be deleted. End their roles instead, or merge the record into the right one.`,
  })
  const writer = fakePeopleApi({ permissions: ["people:read", "people:write"], personId: "P-0021" })
  await assert.rejects(writer.deletePerson({ personId: "P-0042", dryRun: true }), /UNAUTHORIZED/)
})

void test("Merge records: the automatic record folds into HR's, with its link and roles", async () => {
  const auto = await hr.getPerson("P-0027")
  const made = await hr.getPerson("P-0042")
  assert.equal(auto.account.status, "linked")
  assert.equal(made.account.status, "none")
  // HR's record is suggested as a duplicate of the automatic one.
  assert.deepEqual(format.duplicateHints(auto, made), ["name", "email"])
  assert.deepEqual(format.duplicateHints(made, auto), ["name", "email", "auth"])

  const input = { keepId: "P-0042", removeId: "P-0027" }
  const preview = await hr.mergePersons({ ...input, dryRun: true })
  contract.mergeResultSchema.parse(preview)
  assert.equal((await hr.getPerson("P-0027")).id, "P-0027", "a dry run changes nothing")
  assert.equal(preview.link, "moved")
  assert.equal(preview.noteAppended, false)
  assert.deepEqual(preview.filled, [])
  const hrTeam = preview.assignments.filter((a) => a.team === "hr")
  // Both held HR membership: the one Auth holds stays, from the earlier start date; HR's is dropped.
  assert.deepEqual(
    hrTeam.map(({ from, outcome }) => ({ from, outcome })),
    [
      { from: "P-0027", outcome: "moved" },
      { from: "P-0042", outcome: "dropped" },
    ]
  )
  const kept = hrTeam.find((a) => a.outcome === "moved")
  assert.ok(kept.since <= hrTeam.find((a) => a.outcome === "dropped").since)
  assert.deepEqual(
    preview.assignments.filter((a) => a.kind === "admin").map(({ from, outcome }) => ({ from, outcome })),
    [{ from: "P-0042", outcome: "kept" }]
  )

  const result = await hr.mergePersons({ ...input, dryRun: false })
  assert.equal(result.link, "moved")
  await assert.rejects(hr.getPerson("P-0027"), /no longer exists/)
  const merged = await hr.getPerson("P-0042")
  assert.equal(merged.account.status, "linked")
  assert.equal(merged.account.method, "auth")
  assert.equal(merged.phone, "+39 345 112 2334")
  assert.equal(merged.deletion.reason, "record_was_linked")
  // The pending admin role goes to Auth now that the record is linked, acting as whoever merged.
  assert.equal(merged.assignments.find((a) => a.kind === "admin").status, "sent")
  assert.equal(merged.assignments.filter((a) => a.team === "hr" && a.endedOn === null).length, 1)
  assert.match(merged.activity[0].text, /^Merged P-0027 \(.+\) into this record: 1 assignment moved; 1 held by both/)
  assert.ok(merged.activity.some((entry) => /Created the record for the account's roles/.test(entry.text)))
})

void test("Merge records is refused for two linked records, and moving a link needs people:link", async () => {
  const both = await refusal(hr.mergePersons({ keepId: "P-0021", removeId: "P-0022", dryRun: true }))
  assert.equal(both.reason, "records_both_linked")
  assert.match(both.message, /Merge the two accounts in PoliNetwork Auth first/)

  const writer = fakePeopleApi({ permissions: ["people:read", "people:write"], personId: "P-0021" })
  await assert.rejects(writer.mergePersons({ keepId: "P-0040", removeId: "P-0031", dryRun: true }), /people:link/)
  // An unlinked pair needs people:write alone.
  const notes = await writer.mergePersons({ keepId: "P-0040", removeId: "P-0039", dryRun: true })
  assert.equal(notes.link, "none")
})

void test("the MCP offers delete and merge as destructive, behind their own middleware", async () => {
  const source = await readFile(new URL("../src/mcp/operations/people.ts", import.meta.url), "utf8")
  const expected = {
    "people.persons.delete": ["destructive", "peopleDeleteMiddleware", "deletePersonInputSchema"],
    "people.persons.merge": ["destructive", "peopleWriteMiddleware", "mergePersonsInputSchema"],
  }
  for (const [name, [kind, guard, input]] of Object.entries(expected)) {
    const match = source.match(
      new RegExp(`(read|write|destructive)\\("${name.replaceAll(".", "\\.")}"[^]*?guard: "(\\w+)",\\s*input: (\\w+)`)
    )
    assert.ok(match, `${name} is an operation`)
    assert.deepEqual(match.slice(1), [kind, guard, input], name)
  }
  assert.match(source, /people\.persons\.delete[^]*?dryRun: true first/)
  assert.match(source, /people\.persons\.merge[^]*?dryRun: true first/)
})

void test("Merge records onto a linked record sends the roles that move, and closes the removed record's invite", async () => {
  // Acting as P-0007, so neither record is the viewer's own.
  const owner = fakePeopleApi({ permissions: HR, personId: "P-0007" })
  const input = { keepId: "P-0030", removeId: "P-0034" }
  const preview = await owner.mergePersons({ ...input, dryRun: true })
  assert.equal(preview.link, "kept")
  assert.equal(preview.invitesClosed, 1)
  const moved = preview.assignments.filter((a) => a.outcome === "moved")
  assert.deepEqual(moved.map((a) => a.kind).sort(), ["admin", "team"])
  // Once on a linked record, the pending roles go to Auth, acting as whoever merged.
  assert.ok(moved.every((a) => a.status === "sent"))
  await owner.mergePersons(input)
  assert.equal(
    (await owner.listInvites()).some((invite) => invite.personId === "P-0034"),
    false
  )
  await assert.rejects(owner.getPerson("P-0034"), /no longer exists/)
})

void test("Merge records is refused for the viewer's own record and while a change waits for Auth", async () => {
  // `hr` acts as P-0021's account.
  const own = await refusal(hr.mergePersons({ keepId: "P-0021", removeId: "P-0040", dryRun: true }))
  assert.equal(own.reason, "self_link")
  const owner = fakePeopleApi({ permissions: HR, personId: "P-0007" })
  // P-0019's admin role was sent to Auth, which hasn't answered.
  const waiting = await refusal(owner.mergePersons({ keepId: "P-0019", removeId: "P-0040", dryRun: true }))
  assert.equal(waiting.reason, "auth_pending")
})

void test("rows and suggestions leave out what the backend always refuses", async () => {
  // A role Auth held once, even ended, means the record can't be deleted.
  const ended = { status: "applied", assignedBy: "sub-0002", endedOn: "2026-01-01" }
  assert.equal(format.mayBeDeleted({ account: { status: "none" }, assignments: [ended] }), false)
  assert.equal(format.mayBeDeleted({ account: { status: "none" }, assignments: [] }), true)
  // A linked record isn't offered every record Auth created: two linked records can't be merged.
  const automatic = { firstName: "A", lastName: "B", contactEmail: null, account: { status: "linked", method: "auth" } }
  const linked = { firstName: "C", lastName: "D", contactEmail: null, account: { status: "linked", method: "invite" } }
  const unlinked = { ...linked, account: { status: "none" } }
  assert.deepEqual(format.duplicateHints(linked, automatic), [])
  assert.deepEqual(format.duplicateHints(unlinked, automatic), ["auth"])
})

void test("a record created after a delete or merge gets a new ID, never a gone record's", async () => {
  const owner = fakePeopleApi({ permissions: HR, personId: "P-0007" })
  const before = (await owner.listPeople()).map((person) => person.id)
  const { id } = await owner.createPerson({ firstName: "Nuova", lastName: "Persona" })
  assert.equal(before.includes(id), false)
  // The deleted P-0041 and the merged P-0027 and P-0034 aren't handed out again either.
  assert.equal(["P-0041", "P-0027", "P-0034"].includes(id), false)
  assert.equal((await owner.listPeople()).filter((person) => person.id === id).length, 1)
})
