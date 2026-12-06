import assert from "node:assert/strict"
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

const { fakePeopleApi } = await import("../src/features/people/people.fake.server.ts")
const { myAreaSchema } = await import("../src/features/people/people.contract.ts")
const { telegramLabel, telegramSearchText, telegramUrl } = await import("../src/features/people/people-format.ts")

const ALL = ["people:read", "people:write", "people:appoint", "people:link", "people:self"]
const SELF = ["people:self"]
const hr = fakePeopleApi({ permissions: ALL, personId: "P-0002" })
const records = await Promise.all((await hr.listPeople()).map((person) => hr.getPerson(person.id)))

const current = (person, kind) => person.assignments.find((a) => a.kind === kind && a.endedOn === null)
const leadOf = (person) => person.assignments.find((a) => a.teamRole === "lead" && a.endedOn === null)
const capo = records.find((person) => current(person, "capo") && person.account.status === "linked")
const plain = records.find(
  (person) => !current(person, "capo") && !leadOf(person) && person.account.status === "linked"
)
const lead = records.find((person) => leadOf(person) && person.account.status === "linked" && person.id !== "P-0002")
const teamId = leadOf(lead).team
const teammate = records.find(
  (person) =>
    person.id !== lead.id &&
    person.assignments.some((a) => a.team === teamId && a.endedOn === null && a.teamRole === "member") &&
    !person.assignments.some((a) => a.status === "sent")
)

const unauthorized = { message: "UNAUTHORIZED" }

void test("agent mode covers linked and unlinked records and every assignment status", async () => {
  const accounts = new Set(records.map((person) => person.account.status))
  assert.deepEqual([...accounts].sort(), ["invite", "linked", "none"])
  const statuses = new Set(records.flatMap((person) => person.assignments.map((a) => a.status)))
  assert.deepEqual([...statuses].sort(), ["applied", "needs_approval", "pending", "refused", "sent"])
  for (const person of records)
    for (const assignment of person.assignments) {
      // Pending means not linked: Auth knows nothing of the record yet.
      if (assignment.status === "pending" && assignment.endedOn === null)
        assert.notEqual(person.account.status, "linked", `${person.id} ${assignment.id}`)
      if (assignment.status === "refused" || assignment.status === "needs_approval")
        assert.ok(assignment.refusal, `${person.id} ${assignment.id}`)
    }
  // An expired invite isn't open: its record counts as not linked, and `linking.invites` lists it as expired.
  const invites = await hr.listInvites()
  const expired = invites.find((invite) => invite.status === "expired")
  assert.ok(expired, "an expired invite")
  assert.equal(records.find((person) => person.id === expired.personId)?.account.status, "none")
  assert.ok(
    invites.some((invite) => invite.status === "open"),
    "an open invite"
  )
  assert.ok(
    invites.some((invite) => invite.mail.status === "failed" && invite.mail.error),
    "an invite whose email failed"
  )
})

void test("the Capo Admin area lists the admins who have the viewer as Capo Admin of reference, without contacts", async () => {
  const area = await fakePeopleApi({ permissions: SELF, personId: capo.id }).getCapoArea()
  assert.equal(area.scope, current(capo, "capo").capoScope)
  assert.ok(area.admins.length > 0, "the fixtures give the Capo Admin some admins")
  for (const admin of area.admins) {
    assert.equal(current(admin, "admin")?.capoOfReference?.id, capo.id)
    assert.equal(admin.contactEmail, null)
    assert.equal(admin.phone, null)
  }
  await assert.rejects(fakePeopleApi({ permissions: SELF, personId: plain.id }).getCapoArea(), unauthorized)
  await assert.rejects(fakePeopleApi({ permissions: SELF, personId: "none" }).getCapoArea(), unauthorized)
})

void test("a Lead manages their team's members, but appointing or ending a Lead needs people:appoint", async () => {
  const asLead = fakePeopleApi({ permissions: SELF, personId: lead.id })
  const end = (api, personId) => api.endTeamMembership({ teamId, personId, reason: "Test" })

  // Nobody gives themselves a role, and a Lead is no Lead of Leads.
  const otherTeam = ["it", "hr", "design", "events"].find((team) => team !== teamId)
  await assert.rejects(
    asLead.addTeamMember({ teamId: otherTeam, personId: lead.id, role: "member", since: "2026-01-01", fields: {} }),
    /give themselves/
  )
  await assert.rejects(end(fakePeopleApi({ permissions: ["people:write"], personId: null }), lead.id), unauthorized)
  await end(asLead, teammate.id)
  const after = await hr.getPerson(teammate.id)
  const ended = after.assignments.find((a) => a.team === teamId && a.change === "end")
  assert.ok(ended?.endedOn, "the membership ended")
  assert.equal(ended.status, after.account.status === "linked" ? "sent" : "pending")
  // Giving up one's own role is always allowed, as in Auth.
  await end(asLead, lead.id)
  assert.ok(leadOf(await hr.getPerson(lead.id)) === undefined, "the Lead role ended")
})

void test("a Lead's team lists the memberships in effect, pending ones of unlinked records included", async () => {
  // A team whose Lead is linked and has a member whose record isn't: P-0030 leads Design & Marketing.
  const designLead = records.find((person) => leadOf(person)?.team === "design")
  const [design] = await fakePeopleApi({ permissions: SELF, personId: designLead.id }).listTeams()
  assert.equal(design.id, "design")
  const pending = records.find((person) =>
    person.assignments.some((a) => a.team === "design" && a.endedOn === null && a.status === "pending")
  )
  assert.ok(pending, "the fixtures have an unlinked Design & Marketing member")
  assert.ok(design.members.some((member) => member.id === pending.id))
  for (const member of design.members) {
    assert.ok(member.assignments.length > 0, member.id)
    assert.ok(
      member.assignments.every((a) => a.team === "design" && a.endedOn === null),
      member.id
    )
  }
})

void test("Auth's refusal reaches the record and the caller", async () => {
  const refusing = records.find((person) => person.account.status === "linked" && person.account.sub === "sub-0012")
  await assert.rejects(
    hr.addTeamMember({ teamId: "events", personId: refusing.id, role: "member", since: "2026-01-01", fields: {} }),
    /permissions/
  )
  const after = await hr.getPerson(refusing.id)
  const refused = after.assignments.find((a) => a.team === "events")
  assert.equal(refused.status, "refused")
  assert.ok(refused.endedOn, "a refused start never took effect")
})

void test("an unlinked record's new roles wait as pending, and go to Auth when it is linked", async () => {
  const { id } = await hr.createPerson({
    firstName: "Nuova",
    lastName: "Persona",
    contactEmail: "",
    phone: "",
  })
  await hr.assignAdmin({ personId: id, since: "2026-01-01", capoId: null })
  assert.equal(current(await hr.getPerson(id), "admin").status, "pending")
  await hr.linkAccount({ personId: id, accountId: "sub-0105", reason: "Checked in person" })
  const linked = await hr.getPerson(id)
  assert.equal(linked.account.status, "linked")
  assert.equal(current(linked, "admin").status, "sent")
  // sub-0105 has no Telegram linked in Auth.
  assert.equal(linked.telegram, null)
  // Roles waiting for Auth block another change, and the account can't be linked twice.
  await assert.rejects(hr.unlinkAccount({ personId: id, reason: "Test" }), /waiting/)
  await assert.rejects(hr.linkAccount({ personId: "P-0040", accountId: "sub-0105", reason: "Test" }), /already linked/)
})

void test("a linked Telegram opens t.me by username, or the chat by ID in Telegram's apps without one", () => {
  const named = { id: "7", username: "giulia_r" }
  const anonymous = { id: "7", username: null }
  assert.equal(telegramUrl(named), "https://t.me/giulia_r")
  assert.equal(telegramLabel(named), "@giulia_r")
  assert.equal(telegramUrl(anonymous), "tg://user?id=7")
  assert.equal(telegramLabel(anonymous), "ID 7")
  assert.equal(telegramSearchText(named), "giulia_r 7")
  assert.equal(telegramSearchText(null), "")
})

void test("Telegram is the linked account's: null until the record is linked, by ID when it has no username", async () => {
  const people = await hr.listPeople()
  for (const person of people) if (person.account.status !== "linked") assert.equal(person.telegram, null, person.id)
  const linked = people.filter((person) => person.account.status === "linked")
  assert.ok(linked.some((person) => person.telegram?.username))
  assert.ok(linked.some((person) => person.telegram && person.telegram.username === null))
  assert.ok(
    linked.some((person) => person.telegram === null),
    "a linked account without Telegram"
  )
  const { id } = await hr.createPerson({ firstName: "Con", lastName: "Telegram", contactEmail: "", phone: "" })
  await hr.linkAccount({ personId: id, accountId: "sub-0101", reason: "Checked in person" })
  assert.deepEqual((await hr.getPerson(id)).telegram, { id: "5100000101", username: "saracolombo" })
  // My area's contacts and roster carry the same shape as the backend's, which the page parses.
  const area = await fakePeopleApi({ permissions: SELF, personId: capo.id }).getMyArea()
  assert.equal(area.state, "linked")
  assert.deepEqual(myAreaSchema.parse(area), area)
  assert.ok(area.contacts.some((contact) => contact.telegram !== null))
})

void test("a team without a bound Lead role can't get a Lead, and only bound roles are offered", async () => {
  const teams = await hr.listTeams()
  const events = teams.find((team) => team.id === "events")
  assert.equal(events.assignable.lead, false)
  await assert.rejects(
    hr.addTeamMember({ teamId: "events", personId: plain.id, role: "lead", since: "2026-01-01", fields: {} }),
    /No role is bound/
  )
})

void test("linking by hand and unlinking need people:link", async () => {
  const writer = fakePeopleApi({ permissions: ["people:read", "people:write"], personId: null })
  await assert.rejects(writer.searchAccounts({ query: "" }), unauthorized)
  await assert.rejects(writer.unlinkAccount({ personId: plain.id, reason: "Test" }), unauthorized)
  assert.ok((await hr.searchAccounts({ query: "gmail" })).length > 0)
})

void test("My area shows the record, or nothing yet for a sign-in without one", async () => {
  const mine = await fakePeopleApi({ permissions: SELF, personId: capo.id }).getMyArea()
  assert.equal(mine.state, "linked")
  assert.equal(mine.person.id, capo.id)
  assert.deepEqual(mine.person.activity, [], "the activity needs people:read")
  assert.equal(mine.person.notes, null)
  const none = await fakePeopleApi({ permissions: SELF, personId: "none" }).getMyArea()
  assert.equal(none.state, "none")
  assert.equal("person" in none, false)
  await assert.rejects(fakePeopleApi({ permissions: [], personId: capo.id }).getMyArea(), unauthorized)
})

// Last: accepting an invite makes agent mode act as the invited record from then on.
void test("an account with no permissions can preview and accept an invite, which works once", async () => {
  const { createHash } = await import("node:crypto")
  // Without current roles, so it can be unlinked at once below (fake Auth applies roles after a delay)
  const invited = records.find(
    (person) =>
      person.account.status === "none" &&
      person.contactEmail &&
      !person.assignments.some((assignment) => assignment.endedOn === null)
  )
  await hr.sendInvite({ personId: invited.id })
  const { account } = await hr.getPerson(invited.id)
  assert.equal(account.status, "invite")
  const token = createHash("sha256").update(`people-invite:${invited.id}:${account.sentOn}`).digest("base64url")
  const nobody = fakePeopleApi({ permissions: [], personId: "none" })
  const preview = await nobody.previewInvite({ token })
  assert.equal(preview.personId, invited.id)
  assert.deepEqual(preview.account, { linkedTo: null })
  await nobody.acceptInvite({ token })
  const linked = await hr.getPerson(invited.id)
  assert.equal(linked.account.status, "linked")
  assert.equal(linked.account.method, "invite")
  // The agent's own account has Telegram linked, as the backend reads it from the caller's access snapshot
  assert.equal(linked.telegram?.username, "agent_admin")
  assert.ok(linked.assignments.filter((a) => a.endedOn === null).every((a) => a.status === "sent"))
  // The spent link says it was used, with the reason code the real backend sends
  await assert.rejects(nobody.previewInvite({ token }), (error) => error.data.reason === "invite_used")
  assert.ok((await hr.listRecentLinks()).some((link) => link.person.id === invited.id && link.method === "invite"))
  // Unlinked and invited again the same day: the new invite works, though its token is the accepted one
  await hr.unlinkAccount({ personId: invited.id, reason: "Wrong account" })
  await hr.sendInvite({ personId: invited.id })
  assert.equal((await nobody.previewInvite({ token })).personId, invited.id)
})

void test("Auth refusal on linking leaves roles open for approval and ending a Capo clears references", async () => {
  const personId = "P-0012"
  await hr.unlinkAccount({ personId, reason: "Test" })
  await hr.appointCapo({ personId, scope: "Test", since: "2026-01-01" })
  await hr.setCapoOfReference({ personId: "P-0014", capoId: personId })
  await hr.linkAccount({ personId, accountId: "sub-0012", reason: "Test" })

  const roles = (await hr.listApprovals()).filter(({ person }) => person.id === personId)
  assert.deepEqual(roles.map(({ assignment }) => assignment.kind).sort(), ["admin", "capo"])
  for (const role of roles) assert.match(role.problem, /permissions/)

  const assignmentIds = roles.map(({ assignment }) => assignment.id)
  const preview = await hr.approveAssignments({ assignmentIds, dryRun: true })
  assert.deepEqual(
    preview.map(({ status }) => status),
    ["done", "done"]
  )
  const assignedBy = new Map(roles.map(({ assignment }) => [assignment.id, assignment.assignedBy]))
  const result = await hr.approveAssignments({ assignmentIds })
  assert.deepEqual(
    result.map(({ reason }) => reason),
    ["auth_refused", "auth_refused"]
  )
  // A refused approval approved nothing: still waiting, still assigned by whoever gave it, and logged as refused
  const refused = await hr.getPerson(personId)
  for (const assignment of refused.assignments.filter(({ id }) => assignedBy.has(id))) {
    assert.equal(assignment.status, "needs_approval")
    assert.equal(assignment.assignedBy, assignedBy.get(assignment.id))
  }
  assert.ok(!refused.activity.some(({ text }) => text.startsWith("Approved")))

  await hr.endCapo({ personId, reason: "Test" })
  assert.equal(current(await hr.getPerson("P-0014"), "admin").capoOfReference, null)
  // Auth never held it: an ended change, which `endedBeforeApproval` tells apart from a start Auth refused
  const ended = (await hr.getPerson(personId)).assignments.find(
    (a) => a.kind === "capo" && a.endedOn !== null && a.endReason === "Test"
  )
  assert.equal(ended.status, "refused")
  assert.equal(ended.change, "end")
})

void test("manual linking sends only the roles the linker can grant", async () => {
  const { id } = await hr.createPerson({
    firstName: "Manuale",
    lastName: "Collegamento",
    contactEmail: "",
    phone: "",
    telegramUsername: "",
  })
  await hr.assignAdmin({ personId: id, since: "2026-01-01", capoId: null })
  await hr.appointCapo({ personId: id, scope: "Test", since: "2026-01-01" })
  const linker = fakePeopleApi({ permissions: ["people:link", "people:write"], personId: "P-0002" })
  await linker.linkAccount({ personId: id, accountId: "sub-0104", reason: "Test" })

  const linked = await hr.getPerson(id)
  assert.equal(linked.account.status, "linked")
  assert.equal(current(linked, "admin").status, "sent")
  assert.equal(current(linked, "capo").status, "needs_approval")
  assert.match(current(linked, "capo").refusal, /people:appoint/)
})
