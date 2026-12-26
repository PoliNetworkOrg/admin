import { createHash } from "node:crypto"

import { fakeAccountSocio, fakeSocioAccount } from "@/features/soci/soci.fake.server"
import { addMonths, dayOf, lastMonths } from "@/lib/calendar"

import { foldName } from "./people-format"
import { peopleReasonOf } from "./people-reasons"
import type { PeopleApi, PeopleViewer } from "./people.api.server"
import {
  addDays,
  assignmentId,
  BOUND_TEAM_ROLES,
  buildPeopleStore,
  type DirectoryAccount,
  LOST_PERMISSION,
  type PeopleStore,
  REFUSAL,
  AGENT_ACCOUNT_TELEGRAM,
  REFUSING_ACCOUNTS,
  SAMPLE_COURSES,
  type StoredAssignment,
  type StoredInvite,
  type StoredPerson,
} from "./people.fixtures.server"
import type { CreatePersonInput } from "./people.validation"
import {
  type Account,
  type Assignment,
  type AssignmentIssue,
  type BulkRow,
  type BatchRow,
  CAMPUSES,
  type DeletedPerson,
  type Deletion,
  type Identity,
  type MyArea,
  type MyChecklist,
  type MergeResult,
  type MyIdentity,
  type PeopleReason,
  type PersonBulkRow,
  type PersonDetail,
  type PersonRecord,
  type PersonRow,
  REPRESENTATIVE_LABELS,
  REPRESENTATIVE_ROLES,
  SEATS_NEEDING_COURSE,
  TEAM_IDS,
  TEAMS,
  type TeamId,
  type TeamRole,
  type Telegram,
  type Volunteer,
} from "./types"

/** An error carrying a reason code where the real backend puts it (`error.data.reason`), for `peopleReasonOf`. */
function reasoned(reason: PeopleReason, message: string) {
  return Object.assign(new Error(message), { data: { reason } })
}

/**
 * Agent mode's stand-in for the backend's `people.*` procedures, over `people.fixtures.server.ts`. State lives for the
 * dev server's lifetime, so mutations show up on reload. It follows the backend's rules where a page depends on them:
 * contacts and notes only with `people:read`; `people:write` for admins and team members, `people:appoint` for Leads
 * and Capo Admins, a Lead for their team's members; nobody gives themselves a role, though anyone may give one up.
 * Fake Auth confirms a change to a linked record a few seconds after it is sent, and refuses every change for
 * `REFUSING_ACCOUNTS`.
 */

let store: PeopleStore | null = null
/** The record the agent user linked through an invite link, which replaces `AGENT_PERSON`. */
let invitedId: string | null = null
/** Accepted invite tokens and when, so reopening one says it was used, as the backend does; per process, like the rest. */
const usedInvites = new Map<string, string>()
/** My area's setup checklist choices, by account `sub`; per process, like the rest. */
const checklists = new Map<string, MyChecklist>()
const NO_CHECKLIST: MyChecklist = { notSocio: false, passkeyDismissed: false, doneSince: null }
/** How long fake Auth takes to confirm a change. */
const AUTH_DELAY = 4000
/** The fake outbox's pace, as the backend's default: 20 emails a minute. */
const MAIL_INTERVAL = 3000
/** When the fake outbox sends the last email it has queued. */
let outboxFreeAt = 0
/** The role changes of each bulk call: `batches.get` reports their assignments' statuses. */
const batches = new Map<string, { personId: string; assignmentId: string; actor: string; answer: BatchRow | null }[]>()

function data() {
  store ??= buildPeopleStore()
  settle(store)
  return store
}

/**
 * Fake Auth answers: changes sent long enough ago are confirmed. As in the backend, a confirmed end of a Capo Admin
 * role leaves their admins without a Capo Admin of reference.
 */
function settle(current: PeopleStore) {
  const now = Date.now()
  for (const person of current.people) {
    const invite = person.invite
    if (invite?.mail.status === "pending" && invite.sendsAt !== null && invite.sendsAt <= now) {
      invite.mail = { status: "sent", error: null, attemptedAt: new Date(invite.sendsAt).toISOString() }
      invite.sendsAt = null
    }
  }
  for (const person of current.people)
    for (const assignment of person.assignments)
      if (assignment.status === "sent" && assignment.settlesAt !== null && assignment.settlesAt <= now) {
        Object.assign(assignment, { status: "applied", settlesAt: null })
        log(person, "system", "PoliNetwork Auth confirmed the change")
        if (assignment.kind === "capo" && assignment.change === "end") clearCapoReferences(current, person, "system")
      }
}

/** Once a Capo Admin's role has ended, the admins who had them as reference have none. */
function clearCapoReferences(current: PeopleStore, capo: StoredPerson, actor: string) {
  for (const other of current.people) {
    const admin = other.assignments.find((a) => a.endedOn === null && a.kind === "admin")
    if (admin?.capoOfReference?.id !== capo.id) continue
    admin.capoOfReference = null
    log(other, actor, `Their Capo Admin of reference, ${capo.id}, ended`)
  }
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function fullName(person: Pick<StoredPerson, "firstName" | "lastName">) {
  return `${person.firstName} ${person.lastName}`
}

function ref(person: StoredPerson) {
  return { id: person.id, name: fullName(person) }
}

function find(id: string) {
  const person = data().byId.get(id)
  if (!person) throw new Error("This person no longer exists.")
  return person
}

function log(person: StoredPerson, actor: string, text: string) {
  person.activity.unshift({ actor, text, at: new Date().toISOString() })
}

function touch(person: StoredPerson, actor: string) {
  person.updatedBy = actor
  person.updatedAt = new Date().toISOString()
}

function require(viewer: PeopleViewer, permission: string) {
  if (!viewer.permissions.includes(permission)) throw new Error("UNAUTHORIZED")
}

/**
 * An invite link's token. Agent mode derives it from the record and the send date, so links survive a dev server
 * restart; the backend issues random tokens and stores them hashed.
 */
function inviteToken(personId: string, sentOn: string) {
  return createHash("sha256").update(`people-invite:${personId}:${sentOn}`).digest("base64url")
}

function current(person: StoredPerson, kind: Assignment["kind"], team?: TeamId) {
  return person.assignments.find(
    (a) => a.endedOn === null && a.kind === kind && (team === undefined || a.team === team)
  )
}

/**
 * Current and in effect, as the backend's `confirmed`: not ended, and not a start still waiting for Auth or for
 * someone to approve it.
 */
function confirmed(assignment: Assignment) {
  return (
    assignment.endedOn === null &&
    !(assignment.change === "start" && (assignment.status === "sent" || assignment.status === "needs_approval"))
  )
}

/** The current assignment of a kind (and team) when it is in effect. */
function confirmedOf(person: StoredPerson, kind: Assignment["kind"], team?: TeamId) {
  const assignment = current(person, kind, team)
  return assignment && confirmed(assignment) ? assignment : undefined
}

function leadsOf(person: StoredPerson | null): TeamId[] {
  if (!person) return []
  return person.assignments.flatMap((a) =>
    a.kind === "team" && a.teamRole === "lead" && confirmed(a) && a.team ? [a.team] : []
  )
}

function account(person: StoredPerson): Account {
  if (person.accountSub)
    return {
      status: "linked",
      sub: person.accountSub,
      method: person.linkMethod ?? "manual",
      linkedOn: person.linkedOn,
      linkedBy: person.linkedBy,
    }
  // As the backend's `openInvite`: an expired invite isn't open.
  if (person.invite && !isExpiredInvite(person.invite)) return { status: "invite", ...inviteView(person.invite) }
  return { status: "none" }
}

function isExpiredInvite(invite: StoredInvite) {
  return invite.expiresOn < today()
}

function inviteView(invite: StoredInvite) {
  const { email, sentOn, expiresOn, sentBy, mail } = invite
  return { email, sentOn, expiresOn, sentBy, mail }
}

/** Queues an invite's email in the fake outbox, 20 a minute. */
function queueMail(): Pick<StoredInvite, "mail" | "sendsAt"> {
  outboxFreeAt = Math.max(outboxFreeAt, Date.now()) + MAIL_INTERVAL
  return { mail: { status: "pending", error: null, attemptedAt: null }, sendsAt: outboxFreeAt }
}

/** About how long until the fake outbox has sent everything it has queued, as the backend's `estimatedSeconds`. */
function sendingTime() {
  return Math.max(0, Math.ceil((outboxFreeAt - Date.now()) / 1000))
}

/** The bulk call running now: calls run one at a time, as the backend's transactions don't see each other's writes. */
let running: Promise<unknown> = Promise.resolve()

/**
 * Runs a bulk call's rows; a dry run runs them on a copy of the register and throws it away, as the backend rolls its
 * transaction back. Calls wait for each other: a dry run started while another runs (React runs a dialog's check twice
 * in development) would otherwise keep the other's changes.
 */
function transaction<T>(dryRun: boolean, run: () => Promise<T>): Promise<T> {
  const next = running.then(() => isolated(dryRun, run))
  running = next.catch((error) => console.error(error))
  return next
}

async function isolated<T>(dryRun: boolean, run: () => Promise<T>): Promise<T> {
  if (!dryRun) return run()
  const saved = structuredClone(data())
  const savedOutbox = outboxFreeAt
  const savedInvites = new Map(usedInvites)
  try {
    return await run()
  } finally {
    store = saved
    outboxFreeAt = savedOutbox
    usedInvites.clear()
    for (const [token, on] of savedInvites) usedInvites.set(token, on)
  }
}

/** A refused row: the error's reason code when it has one, and its message (or a generic one for UNAUTHORIZED). */
function failedRow<Cause>(error: Cause, fallback: PeopleReason): Pick<PersonBulkRow, "status" | "reason" | "message"> {
  const message = error instanceof Error ? error.message : String(error)
  if (message === "UNAUTHORIZED")
    return { status: "failed", reason: "missing_permission", message: "You can't make this change for this person." }
  return { status: "failed", reason: peopleReasonOf(error) ?? fallback, message }
}

/** A role Auth binds to People: `admin`, `capo`, or `team:<team>:<role>`. */
type Binding = { kind: "admin" } | { kind: "capo" } | { kind: "team"; team: TeamId; role: TeamRole }

function bindingOf(assignment: Assignment): Binding {
  if (assignment.kind === "team" && assignment.team && assignment.teamRole)
    return { kind: "team", team: assignment.team, role: assignment.teamRole }
  return assignment.kind === "capo" ? { kind: "capo" } : { kind: "admin" }
}

function assignmentView({ settlesAt, ...assignment }: StoredAssignment): Assignment {
  void settlesAt
  return assignment
}

type Profile = Pick<
  StoredPerson,
  "courseCode" | "campus" | "otherAssociations" | "representativeRoles" | "representativeOther"
>

function courseOf(code: number | null) {
  return code === null ? null : (SAMPLE_COURSES.find((course) => course.code === code) ?? null)
}

function courseText(code: number) {
  return `${courseOf(code)?.name ?? "Unknown course"} (${code})`
}

function seatsText(profile: Pick<Profile, "representativeRoles" | "representativeOther">) {
  return profile.representativeRoles
    .map((role) =>
      role === "other"
        ? `${REPRESENTATIVE_LABELS.other} (${profile.representativeOther ?? ""})`
        : REPRESENTATIVE_LABELS[role]
    )
    .join(", ")
}

/**
 * The profile as it will be saved, with the backend's rules: on create an omitted field is empty, on update unchanged;
 * a course being set must be active; the Other seat has its name and nothing else does; a CCS or school seat needs a
 * course. Associations keep their first spelling, in input order.
 */
function mergeProfile(
  input: Omit<CreatePersonInput, "firstName" | "lastName" | "contactEmail" | "phone">,
  stored: Profile | null
): Profile {
  const courseCode = input.courseCode === undefined ? (stored?.courseCode ?? null) : input.courseCode
  if (courseCode !== null && courseCode !== stored?.courseCode) {
    const course = courseOf(courseCode)
    if (!course) throw reasoned("course_invalid", `No course has code ${courseCode}.`)
    if (!course.active)
      throw reasoned("course_retired", `${course.name} (${course.code}) is no longer offered: choose an active course.`)
  }
  const seen = new Set<string>()
  const otherAssociations = (input.otherAssociations ?? stored?.otherAssociations ?? []).filter((name) => {
    const key = name.toLocaleLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const roles = new Set(input.representativeRoles ?? stored?.representativeRoles ?? [])
  const representativeRoles = REPRESENTATIVE_ROLES.filter((role) => roles.has(role))
  const other =
    input.representativeOther === undefined ? (stored?.representativeOther ?? null) : input.representativeOther
  let representativeOther: string | null = null
  if (roles.has("other")) {
    if (!other) throw reasoned("seat_invalid", "Say which other seat they hold.")
    representativeOther = other
  } else if (input.representativeOther) throw reasoned("seat_invalid", "Another seat's name needs the Other seat.")
  if (courseCode === null && representativeRoles.some((role) => SEATS_NEEDING_COURSE.includes(role)))
    throw reasoned(
      "seat_invalid",
      "A CCS or school seat is on the council of the person's own course: set their course first."
    )
  return {
    courseCode,
    campus: input.campus === undefined ? (stored?.campus ?? null) : input.campus,
    otherAssociations,
    representativeRoles,
    representativeOther,
  }
}

/** What changed in the profile, as the record's activity says it. */
function profileChanges(before: Profile | null, after: Profile) {
  const changes: string[] = []
  const verb = (wasEmpty: boolean) => (wasEmpty ? "set" : "changed")
  if (after.courseCode !== (before?.courseCode ?? null))
    changes.push(
      after.courseCode === null
        ? "Course cleared"
        : `Course ${verb((before?.courseCode ?? null) === null)} to ${courseText(after.courseCode)}`
    )
  if (after.campus !== (before?.campus ?? null))
    changes.push(
      after.campus === null
        ? "Campus cleared"
        : `Campus ${verb((before?.campus ?? null) === null)} to ${CAMPUSES[after.campus]}`
    )
  if (after.otherAssociations.join("\n") !== (before?.otherAssociations ?? []).join("\n"))
    changes.push(
      after.otherAssociations.length
        ? `Other associations ${verb(!before?.otherAssociations.length)} to ${after.otherAssociations.join(", ")}`
        : "Other associations cleared"
    )
  if (seatsText(after) !== (before ? seatsText(before) : ""))
    changes.push(
      after.representativeRoles.length
        ? `Representative roles ${verb(!before?.representativeRoles.length)} to ${seatsText(after)}`
        : "Representative roles cleared"
    )
  return changes
}

/** The Telegram account linked to the record's account, as the backend serves it: `null` until the record is linked. */
function telegramOf(person: StoredPerson): Telegram {
  if (!person.accountSub) return null
  return directoryAccount(person.accountSub)?.telegram ?? null
}

/**
 * The account in the fake directory: the agent user's own (`sub-agent`, a fresh Google account that accepted an invite)
 * or a sample one.
 */
function directoryAccount(sub: string): DirectoryAccount | null {
  if (sub === "sub-agent")
    return {
      sub,
      name: "Preview Agent",
      email: "preview.agent@gmail.com",
      telegram: AGENT_ACCOUNT_TELEGRAM,
      entraObjectId: null,
      nameVerified: false,
    }
  return data().directory.find((entry) => entry.sub === sub) ?? null
}

/** The socio of a record's linked account, through its PoliNetwork APS account, as the backend joins them. */
function socioOf(person: StoredPerson) {
  const objectId = person.accountSub ? directoryAccount(person.accountSub)?.entraObjectId : null
  return objectId ? fakeAccountSocio(objectId) : null
}

/**
 * The record linked to the account whose PoliNetwork APS account is `entraObjectId`, with its current roles, for a
 * socio's page in Soci (the backend's `volunteerOf`); `null` when no record is linked to it. The caller checks
 * `people:read`.
 */
export function fakeVolunteerOf(entraObjectId: string): Volunteer | null {
  const person = data().people.find(
    (candidate) => candidate.accountSub && directoryAccount(candidate.accountSub)?.entraObjectId === entraObjectId
  )
  if (!person) return null
  return {
    ...ref(person),
    roles: person.assignments
      .filter((assignment) => assignment.endedOn === null)
      .map(({ kind, team, teamRole, capoScope }) => ({ kind, team, teamRole, capoScope })),
  }
}

/** The PoliNetwork APS accounts linked to the sample sign-in accounts, for agent mode's Microsoft 365 directory. */
export function fakeAssociationAccounts() {
  return data().directory.flatMap(({ entraObjectId, name, email }) =>
    entraObjectId ? [{ id: entraObjectId, name, mail: email }] : []
  )
}

/** History that shows a record was linked to an account at some point, as the backend reads it. */
const LINK_HISTORY = /^(Linked account|Unlinked account|Account merged in PoliNetwork Auth|Absorbed P-)|moved here$/
const INSTEAD = "End their roles instead, or merge the record into the right one."
const WAITING_FOR_AUTH = "A role change for this person is still waiting for PoliNetwork Auth: try again in a minute."

/**
 * Why `persons.delete` refuses a record, or null, as the backend's `deletionProblem`: only a record never linked to an
 * account (not now, not in its history, not created for a role held in Auth) and none of whose roles was ever sent to
 * PoliNetwork Auth may go; while an email to it is being sent, it waits.
 */
function deletionProblem(person: StoredPerson): { reason: PeopleReason; message: string } | null {
  const name = fullName(person)
  if (
    person.accountSub ||
    person.linkMethod ||
    person.createdBy === "auth" ||
    person.activity.some((entry) => LINK_HISTORY.test(entry.text))
  )
    return {
      reason: "record_was_linked",
      message: `${name} is or was linked to an account, so the record can't be deleted. ${INSTEAD}`,
    }
  if (person.assignments.some((a) => a.status !== "pending" || a.assignedBy === "auth"))
    return {
      reason: "role_was_sent",
      message: `A role of ${name} was sent to PoliNetwork Auth, so the record can't be deleted. ${INSTEAD}`,
    }
  if (person.invite?.mail.status === "sending")
    return { reason: "mail_sending", message: `An email to ${name} is being sent right now: try again in a minute.` }
  return null
}

function deletionOf(person: StoredPerson): Deletion {
  const problem = deletionProblem(person)
  return { allowed: !problem, reason: problem?.reason ?? null, message: problem?.message ?? null }
}

/** Where a record's roles are tracked by the backend's role concept: `admin`, `capo` or `team:<team>`. */
function conceptOf(assignment: Assignment) {
  return assignment.kind === "team" ? `team:${assignment.team}` : assignment.kind
}

const MERGE_FIELD_LABELS = {
  contactEmail: "contact email",
  phone: "phone",
  courseCode: "course",
  campus: "campus",
  otherAssociations: "other associations",
  representativeRoles: "representative seats",
} satisfies Record<MergeResult["filled"][number], string>

export function fakePeopleApi(viewer: PeopleViewer): PeopleApi {
  const canReadSoci = viewer.permissions.includes("soci:read")
  const canRead = viewer.permissions.includes("people:read")
  /** The record the signed-in person acts as: the one an invite linked, or `AGENT_PERSON`. */
  const mine = () => {
    if (invitedId) return data().byId.get(invitedId) ?? null
    if (!viewer.personId || viewer.personId === "none") return null
    const person = data().byId.get(viewer.personId) ?? null
    return person?.accountSub ? person : null
  }
  const sub = () => mine()?.accountSub ?? "sub-agent"
  const leads = (team: TeamId) => viewer.permissions.includes("people:self") && leadsOf(mine()).includes(team)

  function row(person: StoredPerson, scopedContacts = false): PersonRow {
    const own = person.accountSub !== null && person.accountSub === sub()
    const contacts = own || canRead || scopedContacts
    return {
      id: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      contactEmail: contacts ? person.contactEmail : null,
      phone: contacts ? person.phone : null,
      telegram: telegramOf(person),
      account: own || canRead ? account(person) : { status: "none" },
      assignments: person.assignments.map(assignmentView),
      course: courseOf(person.courseCode),
      campus: person.campus,
      // The backend's attention flags (`linking.attention`) aren't sampled here.
      needsAttention: null,
    }
  }

  function record(person: StoredPerson): PersonRecord {
    return {
      ...row(person),
      notes: canRead ? person.notes : null,
      otherAssociations: canRead ? [...person.otherAssociations] : [],
      representativeRoles: canRead ? [...person.representativeRoles] : [],
      representativeOther: canRead ? person.representativeOther : null,
      activity: canRead ? [...person.activity].sort((a, b) => b.at.localeCompare(a.at)) : [],
      createdBy: person.createdBy,
      createdAt: person.createdAt,
      updatedBy: person.updatedBy,
      updatedAt: person.updatedAt,
    }
  }

  /** `persons.get`: the record, its linked account and, for `soci:read`, the socio found through it. */
  function detail(person: StoredPerson): PersonDetail {
    const found = person.accountSub ? directoryAccount(person.accountSub) : null
    let identity: Identity | null = null
    if (person.accountSub) {
      identity = {
        name: found?.name ?? null,
        email: found?.email ?? null,
        telegram: telegramOf(person),
        microsoft365Linked: !!found?.entraObjectId,
      }
      // Absent when Auth doesn't say, as for an account it doesn't list.
      if (found) identity.nameVerified = found.nameVerified
    }
    const view: PersonDetail = { ...record(person), identity, deletion: deletionOf(person) }
    // Without soci:read the field is absent, so that its absence says nothing.
    if (canReadSoci) view.socio = socioOf(person)
    return view
  }

  /** The member number the lists add for viewers with `soci:read`. */
  function withSocioNumber(view: PersonRow, person: StoredPerson): PersonRow {
    return canReadSoci ? { ...view, socioNumber: socioOf(person)?.number ?? null } : view
  }

  function rolePermissionProblem(binding: Binding): string | null {
    if (binding.kind === "capo")
      return viewer.permissions.includes("people:appoint")
        ? null
        : "Appointing or ending a Capo Admin needs people:appoint and admin:access."
    if (binding.kind === "team" && binding.role === "lead")
      return viewer.permissions.includes("people:appoint")
        ? null
        : "Appointing or ending a Lead needs people:appoint and admin:access."
    if (viewer.permissions.includes("people:write")) return null
    if (binding.kind === "team")
      return leads(binding.team) ? null : "Changing this role needs people:write and admin:access, or leading the team."
    return "Changing this role needs people:write and admin:access."
  }

  /**
   * The same gate as the backend's `rules.ts`, for the bindings agent mode knows. Nobody gives themselves a role, but
   * giving one up is always allowed; a role that isn't bound can still be ended.
   */
  function authorize(person: StoredPerson, binding: Binding, action: "assign" | "unassign") {
    if (action === "assign" && binding.kind === "team" && !BOUND_TEAM_ROLES[binding.team][binding.role])
      throw new Error(
        `No role is bound to team:${binding.team}:${binding.role} in PoliNetwork Auth, so it can't be assigned.`
      )
    const own = person.accountSub !== null && person.accountSub === sub()
    if (own && action === "assign") throw new Error("Nobody can give themselves a role.")
    if (!own && rolePermissionProblem(binding)) throw new Error("UNAUTHORIZED")
    if (person.accountSub && person.assignments.some((a) => a.status === "sent"))
      throw new Error("A change for this person is waiting for PoliNetwork Auth: try again once it answers.")
  }

  /** A change to the record's roles: pending while it isn't linked, sent to fake Auth once it is. */
  function push(person: StoredPerson, assignment: StoredAssignment) {
    // Auth never held one waiting for approval: ending it is People's alone, and keeps why it waited.
    if (assignment.endedOn !== null && assignment.status === "needs_approval") {
      assignment.status = "refused"
      return
    }
    if (!person.accountSub) {
      assignment.status = "pending"
      return
    }
    if (REFUSING_ACCOUNTS.has(person.accountSub)) {
      if (assignment.change === "start")
        Object.assign(assignment, { endedOn: today(), endReason: "Refused by PoliNetwork Auth" })
      else Object.assign(assignment, { endedOn: null, endReason: null })
      Object.assign(assignment, { status: "refused", refusal: REFUSAL })
      log(person, sub(), `PoliNetwork Auth refused: ${REFUSAL}`)
      throw new Error(REFUSAL)
    }
    Object.assign(assignment, { status: "sent", refusal: null, settlesAt: Date.now() + AUTH_DELAY })
  }

  function start(person: StoredPerson, fields: Partial<StoredAssignment> & Pick<Assignment, "kind" | "since">) {
    if (fields.since > today()) throw new Error("Start date is in the future")
    const assignment: StoredAssignment = {
      id: assignmentId(data().nextAssignment++),
      team: null,
      teamRole: null,
      capoScope: null,
      capoOfReference: null,
      fields: {},
      endedOn: null,
      endReason: null,
      assignedBy: sub(),
      change: "start",
      status: "pending",
      refusal: null,
      settlesAt: null,
      ...fields,
    }
    person.assignments.push(assignment)
    touch(person, sub())
    return assignment
  }

  function end(person: StoredPerson, assignment: StoredAssignment, reason: string) {
    Object.assign(assignment, { endedOn: today(), endReason: reason, change: "end" })
    touch(person, sub())
  }

  function capoRef(capoId: string | null, personId: string) {
    if (!capoId) return null
    const capo = find(capoId)
    if (capo.id === personId || !current(capo, "capo")) throw new Error("Choose a current Capo Admin")
    return ref(capo)
  }

  function teamAccess(team: TeamId, write: boolean) {
    if (viewer.permissions.includes(write ? "people:write" : "people:read")) return
    if (!leads(team)) throw new Error("You do not lead this team")
  }

  function inviteAccess(person: StoredPerson) {
    if (viewer.permissions.includes("people:write")) return
    const teams = person.assignments.flatMap((a) => (a.kind === "team" && a.endedOn === null && a.team ? [a.team] : []))
    if (!teams.some(leads))
      throw new Error("Inviting needs people:write and admin:access, or leading one of the person's teams")
  }

  function inviteFor(token: string) {
    const used = usedInvites.get(token)
    if (used) throw reasoned("invite_used", `This invite was already used on ${used}. If that wasn't you, tell HR.`)
    const person = data().people.find(
      (candidate) =>
        candidate.invite && !candidate.accountSub && inviteToken(candidate.id, candidate.invite.sentOn) === token
    )
    if (!person)
      throw reasoned(
        "invite_invalid",
        "This invite link isn't valid. Check that you opened the whole link from the email, or ask HR for a new one."
      )
    if ((person.invite?.expiresOn ?? "") < today())
      throw reasoned(
        "invite_expired",
        `This invite expired on ${person.invite?.expiresOn}. Ask whoever invited you for a new one.`
      )
    return person
  }

  /**
   * Links the account and sends the pending assignments to fake Auth, acting as whoever links by hand or, for an
   * invite, as each assigner. One its actor can't give now waits for approval, as in the backend.
   */
  function link(person: StoredPerson, accountSub: string, actor: string, method: "invite" | "manual", how: string) {
    if (person.accountSub) throw new Error("Unlink the existing account first")
    const other = data().people.find((candidate) => candidate.accountSub === accountSub)
    if (other)
      throw reasoned(
        "account_linked",
        `This account is already linked to ${fullName(other)} (${other.id}). Sign out and use another account, or tell HR if both are you.`
      )
    Object.assign(person, { accountSub, linkMethod: method, linkedOn: today(), linkedBy: actor, invite: null })
    touch(person, actor)
    log(person, actor, `Linked account ${accountSub} (${method === "invite" ? "email invite" : "by hand"}): ${how}`)
    for (const assignment of person.assignments) {
      if (assignment.endedOn !== null || assignment.status !== "pending") continue
      const by = method === "invite" ? assignment.assignedBy : actor
      const problem =
        by === accountSub
          ? "Nobody can give themselves a role."
          : ((method === "manual" ? rolePermissionProblem(bindingOf(assignment)) : LOST_PERMISSION.get(by)) ??
            (REFUSING_ACCOUNTS.has(accountSub) ? REFUSAL : null))
      if (problem) Object.assign(assignment, { status: "needs_approval", refusal: problem })
      else Object.assign(assignment, { status: "sent", settlesAt: Date.now() + AUTH_DELAY })
    }
  }

  /**
   * Check against the same starting state for dry runs and writes. The backend groups all approved roles for
   * one person into a single Auth command, so no row in that group waits on any other row in the same request.
   */
  function bulk(
    ids: string[],
    dryRun: boolean,
    check: (
      person: StoredPerson,
      assignment: StoredAssignment
    ) => Omit<BulkRow, "index" | "assignmentId" | "personId"> | null,
    apply: (person: StoredPerson, assignment: StoredAssignment) => Pick<BulkRow, "message"> & Partial<BulkRow>
  ): BulkRow[] {
    const found = ids.map((id) => {
      for (const person of data().people) {
        const assignment = person.assignments.find((candidate) => candidate.id === id)
        if (assignment) return { person, assignment }
      }
      return null
    })
    const rows = ids.map((assignmentId, index): BulkRow => {
      const entry = found[index]
      const row = { index, assignmentId, personId: entry?.person.id ?? null }
      if (!entry) return { ...row, status: "failed", reason: "assignment_not_found", message: "No such assignment." }
      const problem = check(entry.person, entry.assignment)
      if (problem) return { ...row, ...problem }
      try {
        authorize(entry.person, bindingOf(entry.assignment), "assign")
      } catch (error) {
        console.error(error)
        const message =
          error instanceof Error && error.message !== "UNAUTHORIZED" ? error.message : "You can't give this role."
        return { ...row, status: "failed", reason: "role_change_forbidden", message }
      }
      return { ...row, status: "done", message: "It can be done." }
    })
    if (dryRun) return rows
    return rows.map((row, index) => {
      const entry = found[index]
      return row.status === "done" && entry ? { ...row, ...apply(entry.person, entry.assignment) } : row
    })
  }

  function issue(person: StoredPerson, assignment: StoredAssignment, problem: string): AssignmentIssue {
    return { person: ref(person), assignment: assignmentView(assignment), problem }
  }

  const api: PeopleApi = {
    listPeople: async () => {
      require(viewer, "people:read")
      return data().people.map((person) => withSocioNumber(row(person), person))
    },
    countPeople: async () => {
      require(viewer, "people:read")
      const teamsOf = data().people.map((person) => ({
        volunteer: person.assignments.some((assignment) => assignment.endedOn === null),
        teams: new Set(person.assignments.flatMap(({ team, endedOn }) => (team && endedOn === null ? [team] : []))),
      }))
      return {
        volunteers: teamsOf.filter(({ volunteer }) => volunteer).length,
        inTeams: teamsOf.filter(({ teams }) => teams.size > 0).length,
        teams: TEAM_IDS.map((team) => ({ team, people: teamsOf.filter(({ teams }) => teams.has(team)).length })),
      }
    },
    volunteersByMonth: async ({ months }) => {
      require(viewer, "people:read")
      const now = new Date()
      const today = dayOf(now)
      return lastMonths(now, months).map((month) => {
        const end = addDays(`${addMonths(month, 1)}-01`, -1)
        const day = end < today ? end : today
        const held = ({ since, endedOn }: { since: string; endedOn: string | null }) =>
          since.slice(0, 10) <= day && (endedOn === null || endedOn.slice(0, 10) > day)
        return { month, count: data().people.filter((person) => person.assignments.some(held)).length }
      })
    },
    getPerson: async (id) => {
      require(viewer, "people:read")
      return detail(find(id))
    },
    createPerson: async (input) => {
      require(viewer, "people:write")
      const current = data()
      const { people, byId } = current
      const id = `P-${String(current.nextPerson++).padStart(4, "0")}`
      const now = new Date().toISOString()
      const profile = mergeProfile(input, null)
      const person: StoredPerson = {
        id,
        firstName: input.firstName,
        lastName: input.lastName,
        contactEmail: input.contactEmail || null,
        phone: input.phone || null,
        notes: null,
        accountSub: null,
        linkMethod: null,
        linkedOn: null,
        linkedBy: null,
        invite: null,
        ...profile,
        assignments: [],
        activity: [],
        createdBy: sub(),
        createdAt: now,
        updatedBy: sub(),
        updatedAt: now,
      }
      log(person, sub(), "Created the record")
      for (const change of profileChanges(null, profile)) log(person, sub(), change)
      people.push(person)
      byId.set(id, person)
      return { id }
    },
    updatePerson: async (input) => {
      require(viewer, "people:write")
      const person = find(input.id)
      const before: Profile = {
        ...person,
        otherAssociations: [...person.otherAssociations],
      }
      const profile = mergeProfile(input, before)
      const contacts = {
        firstName: input.firstName,
        lastName: input.lastName,
        contactEmail: input.contactEmail || null,
        phone: input.phone || null,
      }
      const contactsChanged =
        contacts.firstName !== person.firstName ||
        contacts.lastName !== person.lastName ||
        contacts.contactEmail !== person.contactEmail ||
        contacts.phone !== person.phone
      const changes = profileChanges(before, profile)
      Object.assign(person, contacts, profile)
      touch(person, sub())
      if (contactsChanged || !changes.length) log(person, sub(), "Updated the record")
      for (const change of changes) log(person, sub(), change)
    },
    setNote: async (input) => {
      require(viewer, "people:write")
      const person = find(input.id)
      person.notes = input.note || null
      touch(person, sub())
      log(person, sub(), "Updated the HR note")
    },
    deletePerson: async (input) =>
      transaction(input.dryRun, async (): Promise<DeletedPerson> => {
        require(viewer, "people:delete")
        const current = data()
        const person = find(input.personId)
        const problem = deletionProblem(person)
        if (problem) throw reasoned(problem.reason, problem.message)
        const invitesRevoked = person.invite && !isExpiredInvite(person.invite) ? 1 : 0
        for (const other of current.people) {
          if (other === person) continue
          for (const assignment of other.assignments) {
            if (assignment.capoOfReference?.id !== person.id) continue
            assignment.capoOfReference = null
            if (assignment.endedOn === null)
              log(other, sub(), `Their Capo Admin of reference, ${person.id}, was deleted`)
          }
        }
        current.people.splice(current.people.indexOf(person), 1)
        current.byId.delete(person.id)
        return {
          person: ref(person),
          assignments: person.assignments.length,
          note: !!person.notes,
          activity: person.activity.length,
          invitesRevoked,
        }
      }),
    mergePersons: async (input) =>
      transaction(input.dryRun, async (): Promise<MergeResult> => {
        require(viewer, "people:write")
        if (input.keepId === input.removeId) throw new Error("Choose two different records.")
        const current = data()
        const keep = find(input.keepId)
        const remove = find(input.removeId)
        if (keep.accountSub && remove.accountSub)
          throw reasoned(
            "records_both_linked",
            `${fullName(keep)} (${keep.id}) and ${fullName(remove)} (${remove.id}) are linked to different accounts. Merge the two accounts in PoliNetwork Auth first, then merge the records.`
          )
        if (remove.accountSub && !viewer.permissions.includes("people:link"))
          throw new Error("Missing people:link or admin:access")
        const accountSub = keep.accountSub ?? remove.accountSub
        if (accountSub && accountSub === sub())
          throw reasoned(
            "self_link",
            "One of these records is linked to your own account, so you can't merge them: ask someone else in HR to do it."
          )
        const waiting = (person: StoredPerson) => person.assignments.some((a) => a.status === "sent")
        if (waiting(keep) || waiting(remove)) throw reasoned("auth_pending", WAITING_FOR_AUTH)

        const moves = !!remove.accountSub
        const outcome = new Map<string, "kept" | "moved">(keep.assignments.map((a) => [a.id, "kept"]))
        const dropped: MergeResult["assignments"] = []
        /** Auth holds a current assignment of a linked record, unless it waits for the account or for approval. */
        const held = (person: StoredPerson, a: Assignment) =>
          !!person.accountSub && a.status !== "pending" && a.status !== "needs_approval"
        // A copy: the loop moves assignments out of `remove`.
        for (const a of remove.assignments.slice()) {
          const mine =
            a.endedOn === null
              ? keep.assignments.find((k) => k.endedOn === null && conceptOf(k) === conceptOf(a))
              : null
          let movesOver = true
          if (mine) {
            const [stays, goes] = held(remove, a) ? [a, mine] : [mine, a]
            const goesFrom = goes === a ? remove : keep
            if (goes.since < stays.since) stays.since = goes.since
            stays.fields = { ...goes.fields, ...stays.fields }
            stays.capoScope ??= goes.capoScope
            stays.capoOfReference ??= goes.capoOfReference
            dropped.push({ ...assignmentView(goes), from: goesFrom.id, outcome: "dropped" })
            outcome.delete(goes.id)
            goesFrom.assignments.splice(goesFrom.assignments.indexOf(goes), 1)
            movesOver = goes !== a
          }
          if (movesOver) {
            remove.assignments.splice(remove.assignments.indexOf(a), 1)
            keep.assignments.push(a)
            outcome.set(a.id, "moved")
          }
        }
        for (const person of current.people)
          for (const a of person.assignments) {
            if (a.capoOfReference?.id === remove.id) a.capoOfReference = ref(keep)
            if (person === keep && a.capoOfReference?.id === keep.id) a.capoOfReference = null
          }

        let invitesClosed = 0
        if (remove.invite && !isExpiredInvite(remove.invite)) invitesClosed++
        if (moves && keep.invite) {
          if (!isExpiredInvite(keep.invite)) invitesClosed++
          keep.invite = null
        }

        const filled: MergeResult["filled"] = []
        for (const key of ["contactEmail", "phone", "courseCode", "campus"] as const)
          if (keep[key] === null && remove[key] !== null) {
            Object.assign(keep, { [key]: remove[key] })
            filled.push(key)
          }
        const associations = [...keep.otherAssociations, ...remove.otherAssociations].filter(
          (name, i, all) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i
        )
        if (associations.length > keep.otherAssociations.length) {
          keep.otherAssociations = associations
          filled.push("otherAssociations")
        }
        if (!keep.representativeRoles.length && remove.representativeRoles.length) {
          keep.representativeRoles = remove.representativeRoles
          keep.representativeOther = remove.representativeOther
          filled.push("representativeRoles")
        }
        const noteAppended = !!remove.notes
        if (remove.notes)
          keep.notes = [keep.notes, `--- From ${remove.id} (${fullName(remove)}) ---\n${remove.notes}`]
            .filter(Boolean)
            .join("\n\n")
        if (moves)
          Object.assign(keep, {
            accountSub: remove.accountSub,
            linkMethod: remove.linkMethod,
            linkedOn: remove.linkedOn,
            linkedBy: remove.linkedBy,
          })
        keep.activity.push(...remove.activity)
        current.people.splice(current.people.indexOf(remove), 1)
        current.byId.delete(remove.id)
        touch(keep, sub())

        const moved = [...outcome.values()].filter((o) => o === "moved").length
        const parts = [
          `${moved} assignment${moved === 1 ? "" : "s"} moved`,
          ...(dropped.length
            ? [
                `${dropped.length} held by both kept once, from the earlier start date (${dropped.map(conceptOf).join(", ")})`,
              ]
            : []),
          ...(filled.length ? [`filled ${filled.map((key) => MERGE_FIELD_LABELS[key]).join(", ")}`] : []),
          ...(noteAppended ? ["HR note appended"] : []),
          ...(moves ? [`account ${keep.accountSub} moved here`] : []),
          ...(invitesClosed ? [`${invitesClosed} open invite${invitesClosed === 1 ? "" : "s"} closed`] : []),
        ]
        log(keep, sub(), `Merged ${remove.id} (${fullName(remove)}) into this record: ${parts.join("; ")}`)
        // Once linked, its pending roles go to fake Auth acting as whoever merged, as after a link by hand.
        if (keep.accountSub)
          for (const a of keep.assignments) {
            if (a.endedOn !== null || a.status !== "pending") continue
            const problem =
              rolePermissionProblem(bindingOf(a)) ?? (REFUSING_ACCOUNTS.has(keep.accountSub) ? REFUSAL : null)
            if (problem) Object.assign(a, { status: "needs_approval", refusal: problem })
            else Object.assign(a, { status: "sent", settlesAt: Date.now() + AUTH_DELAY })
          }
        return {
          keep: ref(keep),
          remove: ref(remove),
          assignments: [
            ...keep.assignments.map((a) => {
              const result = outcome.get(a.id) ?? "kept"
              return { ...assignmentView(a), from: result === "moved" ? remove.id : keep.id, outcome: result }
            }),
            ...dropped,
          ],
          filled,
          noteAppended,
          link: moves ? "moved" : keep.accountSub ? "kept" : "none",
          invitesClosed,
        }
      }),
    listCourses: async () => {
      require(viewer, "people:read")
      return SAMPLE_COURSES.map((course) => ({ ...course }))
    },
    suggestAssociations: async () => {
      require(viewer, "people:read")
      const uses = new Map<string, number>()
      for (const person of data().people)
        for (const name of person.otherAssociations) uses.set(name, (uses.get(name) ?? 0) + 1)
      return [...uses].sort(([a, aUses], [b, bUses]) => bUses - aUses || a.localeCompare(b, "it")).map(([name]) => name)
    },

    listAdmins: async () => {
      require(viewer, "people:read")
      return data().people.flatMap((person) => {
        const admin = current(person, "admin")
        if (!admin) return []
        const capo = current(person, "capo")
        return [
          {
            person: withSocioNumber(row(person), person),
            admin: assignmentView(admin),
            capo: capo ? assignmentView(capo) : null,
          },
        ]
      })
    },
    assignAdmin: async (input) => {
      const person = find(input.personId)
      authorize(person, { kind: "admin" }, "assign")
      if (current(person, "admin")) throw new Error("Already an admin")
      const assignment = start(person, {
        kind: "admin",
        since: input.since,
        capoOfReference: capoRef(input.capoId, person.id),
      })
      log(person, sub(), "Made admin")
      push(person, assignment)
    },
    endAdmin: async (input) => {
      const person = find(input.personId)
      const assignment = current(person, "admin")
      if (!assignment) throw new Error("Not a current admin")
      authorize(person, { kind: "admin" }, "unassign")
      if (current(person, "capo")) throw new Error("End their Capo Admin appointment first")
      end(person, assignment, input.reason)
      log(person, sub(), `Ended admin: ${input.reason}`)
      push(person, assignment)
    },
    setCapoOfReference: async (input) => {
      require(viewer, "people:write")
      const person = find(input.personId)
      const assignment = current(person, "admin")
      if (!assignment) throw new Error("Not a current admin")
      assignment.capoOfReference = capoRef(input.capoId, person.id)
      touch(person, sub())
      log(
        person,
        sub(),
        input.capoId ? `Capo Admin of reference: ${input.capoId}` : "Cleared the Capo Admin of reference"
      )
    },

    listCapos: async () => {
      require(viewer, "people:read")
      return data().people.flatMap((person) => {
        const capo = current(person, "capo")
        if (!capo) return []
        const admins = data().people.filter((other) => current(other, "admin")?.capoOfReference?.id === person.id)
        return [{ person: row(person), capo: assignmentView(capo), admins: admins.map(ref) }]
      })
    },
    appointCapo: async (input) => {
      const person = find(input.personId)
      authorize(person, { kind: "capo" }, "assign")
      if (!current(person, "admin")) throw new Error("Make them an admin first")
      if (current(person, "capo")) throw new Error("Already a Capo Admin")
      const assignment = start(person, { kind: "capo", since: input.since, capoScope: input.scope })
      log(person, sub(), `Appointed Capo Admin for ${input.scope}`)
      push(person, assignment)
    },
    setCapoScope: async (input) => {
      require(viewer, "people:appoint")
      const person = find(input.personId)
      const assignment = current(person, "capo")
      if (!assignment) throw new Error("Not a current Capo Admin")
      assignment.capoScope = input.scope
      touch(person, sub())
      log(person, sub(), `Capo Admin scope: ${input.scope}`)
    },
    endCapo: async (input) => {
      const person = find(input.personId)
      const assignment = current(person, "capo")
      if (!assignment) throw new Error("Not a current Capo Admin")
      authorize(person, { kind: "capo" }, "unassign")
      end(person, assignment, input.reason)
      // For a linked record, once Auth confirms (`settle`): a refusal keeps them Capo Admin of the same admins.
      if (!person.accountSub || assignment.status === "needs_approval") clearCapoReferences(data(), person, sub())
      log(person, sub(), `Ended Capo Admin: ${input.reason}`)
      push(person, assignment)
    },

    listTeams: async () => {
      const allowed = TEAM_IDS.filter((team) => canRead || leads(team))
      if (!allowed.length) throw new Error("UNAUTHORIZED")
      return allowed.map((id) => {
        const members = data().people.filter((person) =>
          person.assignments.some((a) => a.team === id && (canRead || confirmed(a)))
        )
        const lead = members.find((person) => leadsOf(person).includes(id))
        return {
          id,
          name: TEAMS[id].name,
          assignable: BOUND_TEAM_ROLES[id],
          lead: lead ? ref(lead) : null,
          members: members.map((person) => {
            const result = row(person, true)
            if (!canRead) result.assignments = result.assignments.filter((a) => a.team === id && a.endedOn === null)
            return result
          }),
        }
      })
    },
    listTeamCandidates: async (input) => {
      teamAccess(input.teamId, false)
      return data()
        .people.filter((person) => !current(person, "team", input.teamId))
        .map(ref)
    },
    addTeamMember: async (input) => {
      const person = find(input.personId)
      authorize(person, { kind: "team", team: input.teamId, role: input.role }, "assign")
      if (current(person, "team", input.teamId)) throw new Error("Already in this team")
      if (
        input.role === "lead" &&
        data().people.some((other) => current(other, "team", input.teamId)?.teamRole === "lead")
      )
        throw new Error("End the existing Lead appointment first")
      const assignment = start(person, {
        kind: "team",
        team: input.teamId,
        teamRole: input.role,
        since: input.since,
        fields: input.fields,
      })
      log(person, sub(), `Joined ${input.teamId} as ${input.role}`)
      push(person, assignment)
    },
    updateTeamFields: async (input) => {
      teamAccess(input.teamId, true)
      const person = find(input.personId)
      const assignment = current(person, "team", input.teamId)
      if (!assignment) throw new Error("Not in this team")
      assignment.fields = input.fields
      touch(person, sub())
      log(person, sub(), `Updated ${input.teamId} fields`)
    },
    endTeamMembership: async (input) => {
      const person = find(input.personId)
      const assignment = current(person, "team", input.teamId)
      if (!assignment?.teamRole) throw new Error("Not in this team")
      authorize(person, { kind: "team", team: input.teamId, role: assignment.teamRole }, "unassign")
      end(person, assignment, input.reason)
      log(person, sub(), `Left ${input.teamId}: ${input.reason}`)
      push(person, assignment)
    },

    listInvites: async () => {
      require(viewer, "people:read")
      return data().people.flatMap((person) =>
        person.invite && !person.accountSub
          ? [
              {
                personId: person.id,
                name: fullName(person),
                ...inviteView(person.invite),
                status: isExpiredInvite(person.invite) ? ("expired" as const) : ("open" as const),
              },
            ]
          : []
      )
    },
    listRecentLinks: async () => {
      require(viewer, "people:read")
      const since = addDays(today(), -30)
      const { people, directory } = data()
      return people
        .filter((person) => person.accountSub && person.linkedOn && person.linkedOn >= since)
        .sort((a, b) => ((a.linkedOn ?? "") < (b.linkedOn ?? "") ? 1 : -1))
        .map((person) => ({
          person: ref(person),
          sub: person.accountSub ?? "",
          email: directory.find((entry) => entry.sub === person.accountSub)?.email ?? null,
          method: person.linkMethod ?? "manual",
          linkedOn: person.linkedOn ?? today(),
          linkedBy: person.linkedBy,
        }))
    },
    sendInvite: async (input) => {
      const person = find(input.personId)
      inviteAccess(person)
      if (person.accountSub || !person.contactEmail) throw new Error("Account already linked or contact email missing")
      const sentOn = today()
      person.invite = {
        email: person.contactEmail,
        sentOn,
        expiresOn: addDays(sentOn, 14),
        sentBy: sub(),
        ...queueMail(),
      }
      // The token comes from the record and the day: a new invite on the day an earlier one was accepted reuses it
      usedInvites.delete(inviteToken(person.id, sentOn))
      log(person, sub(), "Queued an account invite")
      console.info(`[agent mode] Invite link for ${person.id}: /people/invite?token=${inviteToken(person.id, sentOn)}`)
    },
    revokeInvite: async (input) => {
      const person = find(input.personId)
      inviteAccess(person)
      if (!person.invite) throw new Error("No open invite")
      person.invite = null
      log(person, sub(), "Revoked the account invite")
    },
    searchAccounts: async (input) => {
      require(viewer, "people:link")
      const query = input.query.toLowerCase()
      const { directory, people } = data()
      return directory
        .filter((entry) => !query || `${entry.name} ${entry.email} ${entry.sub}`.toLowerCase().includes(query))
        .slice(0, 100)
        .map((entry) => {
          const linked = people.find((person) => person.accountSub === entry.sub)
          return { id: entry.sub, name: entry.name, email: entry.email, linkedTo: linked ? ref(linked) : null }
        })
    },
    linkAccount: async (input) => {
      require(viewer, "people:link")
      const entry = data().directory.find((candidate) => candidate.sub === input.accountId)
      if (!entry) throw new Error("IdP account not found")
      if (entry.sub === sub()) throw new Error("Ask someone else to link your own account")
      link(find(input.personId), entry.sub, sub(), "manual", input.reason)
    },
    unlinkAccount: async (input) => {
      require(viewer, "people:link")
      const person = find(input.personId)
      if (!person.accountSub) throw new Error("Account not linked")
      if (person.assignments.some((a) => a.status === "sent"))
        throw new Error("A change for this person is waiting for PoliNetwork Auth: try again once it answers.")
      for (const assignment of person.assignments)
        if (assignment.endedOn === null) {
          authorize(person, bindingOf(assignment), "unassign")
        }
      // Fake Auth takes the roles back at once; the assignments wait for the next link.
      log(person, sub(), `Unlinked account ${person.accountSub}: ${input.reason}`)
      for (const assignment of person.assignments)
        if (assignment.endedOn === null)
          Object.assign(assignment, { status: "pending", change: "start", refusal: null, settlesAt: null })
      Object.assign(person, { accountSub: null, linkMethod: null, linkedOn: null, linkedBy: null })
      touch(person, sub())
    },

    listApprovals: async () => {
      require(viewer, "people:read")
      return data().people.flatMap((person) =>
        person.assignments
          .filter((assignment) => assignment.endedOn === null && assignment.status === "needs_approval")
          .map((assignment) => issue(person, assignment, assignment.refusal ?? ""))
      )
    },
    countApprovals: async () => (await api.listApprovals()).length,
    approveAssignments: async (input) =>
      bulk(
        input.assignmentIds,
        input.dryRun ?? false,
        (_person, assignment) =>
          assignment.endedOn !== null || assignment.status !== "needs_approval"
            ? { status: "skipped", reason: "not_awaiting_approval", message: "It isn't waiting for approval." }
            : null,
        (person, assignment) => {
          if (person.accountSub && REFUSING_ACCOUNTS.has(person.accountSub)) {
            // Still waiting, and still assigned by whoever gave it: only the reason changes
            assignment.refusal = REFUSAL
            log(person, sub(), `PoliNetwork Auth refused approving ${assignment.kind}: ${REFUSAL}`)
            touch(person, sub())
            return {
              status: "failed",
              reason: "auth_refused",
              message: `PoliNetwork Auth refused the change: ${REFUSAL}`,
            }
          }
          log(person, sub(), `Approved ${assignment.kind}, assigned by ${assignment.assignedBy}`)
          assignment.assignedBy = sub()
          touch(person, sub())
          Object.assign(assignment, { status: "sent", refusal: null, settlesAt: Date.now() + AUTH_DELAY })
          return { message: "Sent to PoliNetwork Auth, which hasn't answered yet: it is sent again." }
        }
      ),
    checkPending: async () => {
      require(viewer, "people:read")
      return data().people.flatMap((person) =>
        person.accountSub
          ? []
          : person.assignments.flatMap((assignment) => {
              const problem = assignment.status === "pending" ? LOST_PERMISSION.get(assignment.assignedBy) : undefined
              return assignment.endedOn === null && problem ? [issue(person, assignment, problem)] : []
            })
      )
    },
    adoptAssignments: async (input) =>
      bulk(
        input.assignmentIds,
        input.dryRun ?? false,
        (_person, assignment) =>
          assignment.endedOn !== null || assignment.status !== "pending"
            ? { status: "skipped", reason: "not_pending", message: "It isn't waiting for its record to be linked." }
            : assignment.assignedBy === sub()
              ? { status: "skipped", message: "You assigned it already." }
              : null,
        (person, assignment) => {
          log(person, sub(), `Took over ${assignment.kind}, assigned by ${assignment.assignedBy}`)
          assignment.assignedBy = sub()
          touch(person, sub())
          return { message: "It will be given acting as you." }
        }
      ),
    getMyStatus: async () => {
      const person = mine()
      return {
        person: person ? ref(person) : null,
        assignments: (person?.assignments ?? [])
          .filter((assignment) => assignment.endedOn === null)
          .map(({ kind, team, teamRole, since, status, refusal }) => ({
            kind,
            team,
            teamRole,
            since,
            status,
            refusal,
          })),
      }
    },

    getCapoArea: async () => {
      require(viewer, "people:self")
      const person = mine()
      const scope = person ? confirmedOf(person, "capo")?.capoScope : null
      if (!person || !scope) throw new Error("UNAUTHORIZED")
      return {
        scope,
        admins: data()
          .people.filter((other) => confirmedOf(other, "admin")?.capoOfReference?.id === person.id)
          .map((other) => ({ ...row(other, true), contactEmail: null, phone: null })),
      }
    },
    getMyRoles: async () => {
      require(viewer, "people:self")
      const person = mine()
      return { capoScope: (person && confirmedOf(person, "capo")?.capoScope) ?? null, leads: leadsOf(person) }
    },
    getMyArea: async (): Promise<MyArea> => {
      require(viewer, "people:self")
      const person = mine()
      // The signed-in account's own setup: the agent user's when no sample record stands for it. Its PoliNetwork APS is
      // the one of the socio Soci's fake shows in My area (`AGENT_SOCIO`), as `soci.me.get` finds it: `none` is no socio,
      // as there. Only a viewer that doesn't pick one (the tests) is a socio through the record's own account.
      const own = directoryAccount(person?.accountSub ?? "sub-agent")
      const socioAccount = viewer.socio === undefined ? (own?.entraObjectId ?? null) : fakeSocioAccount(viewer.socio)
      const identity: MyIdentity = {
        telegramLinked: !!own?.telegram,
        microsoft365Linked: (socioAccount ?? own?.entraObjectId ?? null) !== null,
        socio: socioAccount ? fakeAccountSocio(socioAccount) !== null : false,
      }
      const checklist = checklists.get(sub()) ?? NO_CHECKLIST
      if (!person) return { state: "none", identity, checklist }
      const teams = person.assignments.flatMap((a) => (a.kind === "team" && confirmed(a) && a.team ? [a.team] : []))
      const contacts: Extract<MyArea, { state: "linked" }>["contacts"] = []
      const capoId = confirmedOf(person, "admin")?.capoOfReference?.id
      const capo = capoId ? data().byId.get(capoId) : undefined
      if (capo && confirmedOf(capo, "capo"))
        contacts.push({ role: "capo", name: fullName(capo), telegram: telegramOf(capo), team: null })
      for (const other of data().people) {
        for (const team of leadsOf(other).filter((led) => teams.includes(led)))
          contacts.push({ role: "lead", name: fullName(other), telegram: telegramOf(other), team })
        if (confirmedOf(other, "team", "hr"))
          contacts.push({ role: "hr", name: fullName(other), telegram: telegramOf(other), team: "hr" })
      }
      const [team] = teams
      return {
        state: "linked",
        identity,
        checklist,
        person: record(person),
        contacts,
        roster: team
          ? {
              team,
              members: data().people.flatMap((other) => {
                const assignment = confirmedOf(other, "team", team)
                return assignment?.teamRole
                  ? [{ ...ref(other), role: assignment.teamRole, telegram: telegramOf(other) }]
                  : []
              }),
            }
          : null,
      }
    },
    previewInvite: async (input) => {
      const person = inviteFor(input.token)
      // Agent mode accepts as "sub-agent": warn when that account already holds another record
      const linked = data().people.find(
        (candidate) => candidate.accountSub === "sub-agent" && candidate.id !== person.id
      )
      return {
        personId: person.id,
        name: fullName(person),
        expiresOn: person.invite?.expiresOn ?? today(),
        account: { linkedTo: linked ? ref(linked) : null },
      }
    },
    updateMyChecklist: async (input) => {
      require(viewer, "people:self")
      const before = checklists.get(sub()) ?? NO_CHECKLIST
      const after: MyChecklist = {
        notSocio: input.notSocio ?? before.notSocio,
        passkeyDismissed: input.passkeyDismissed ?? before.passkeyDismissed,
        doneSince:
          input.done === undefined
            ? before.doneSince
            : input.done
              ? (before.doneSince ?? new Date().toISOString())
              : null,
      }
      checklists.set(sub(), after)
      return after
    },

    acceptInvite: async (input) => {
      const person = inviteFor(input.token)
      // Agent mode accepts as a fresh account; from then on it acts as the invited record.
      link(person, "sub-agent", "sub-agent", "invite", "Accepted the email invite")
      usedInvites.set(input.token, today())
      invitedId = person.id
    },

    createPeople: async (input) => {
      require(viewer, "people:write")
      const dryRun = input.dryRun ?? false
      const allowed = new Set(input.allowDuplicates ?? [])
      return transaction(dryRun, async () => {
        /** The row each record created in this call came from. */
        const rowOf = new Map<string, number>()
        const rows: PersonBulkRow[] = []
        for (const [index, person] of input.people.entries()) {
          // The row's own checks first, as the backend: a row flagged as a duplicate can be created anyway.
          try {
            mergeProfile(person, null)
          } catch (error) {
            console.error(error)
            rows.push({ index, personId: null, ...failedRow(error, "course_invalid") })
            continue
          }
          const email = person.contactEmail?.toLowerCase() || null
          const name = foldName(`${person.firstName} ${person.lastName}`)
          const like = allowed.has(index)
            ? null
            : data()
                .people.map((other) =>
                  email && other.contactEmail?.toLowerCase() === email
                    ? { other, same: "contact email" }
                    : foldName(fullName(other)) === name
                      ? { other, same: "name" }
                      : null
                )
                .find((match) => match !== null)
          if (like) {
            const earlier = rowOf.get(like.other.id)
            // As the backend: which record, only for someone who may read the register.
            const which = !canRead
              ? null
              : earlier === undefined
                ? `already in People as ${like.other.id}`
                : `the same person as row ${earlier + 1}`
            rows.push({
              index,
              personId: which && earlier === undefined ? like.other.id : null,
              status: "skipped",
              reason: "possible_duplicate",
              message: `Possibly ${which ?? "already in People"}, with the same ${like.same}. If it's someone else, create it anyway.`,
            })
            continue
          }
          try {
            const { id } = await api.createPerson(person)
            rowOf.set(id, index)
            rows.push(
              dryRun
                ? { index, personId: null, status: "done", message: "Will be created." }
                : { index, personId: id, status: "done", message: `Created as ${id}.` }
            )
          } catch (error) {
            console.error(error)
            rows.push({ index, personId: null, ...failedRow(error, "course_invalid") })
          }
        }
        return rows
      })
    },
    assignAdmins: async (input) =>
      roleBatch(input.personIds, input.dryRun ?? false, async (person) => {
        if (current(person, "admin"))
          return { status: "skipped", reason: "already_admin", message: `${fullName(person)} is already an admin.` }
        await api.assignAdmin({ personId: person.id, since: input.since, capoId: input.capoId ?? null })
        return {
          status: "done",
          message: input.dryRun
            ? "Will be made admin."
            : person.accountSub
              ? "Sent to PoliNetwork Auth, which hasn't answered yet: the batch shows when it does."
              : "Made admin: given in PoliNetwork Auth once the record is linked.",
        }
      }),
    addTeamMembers: async (input) => {
      const roles = new Map(input.members.map((member) => [member.personId, member]))
      return roleBatch(
        input.members.map((member) => member.personId),
        input.dryRun ?? false,
        async (person) => {
          const member = roles.get(person.id)
          if (!member) throw new Error("Not in this call")
          if (current(person, "team", input.teamId))
            return {
              status: "skipped",
              reason: "already_in_team",
              message: `${fullName(person)} is already in ${TEAMS[input.teamId].name}.`,
            }
          await api.addTeamMember({
            teamId: input.teamId,
            personId: person.id,
            role: member.role,
            since: input.since,
            fields: member.fields ?? {},
          })
          return {
            status: "done",
            message: input.dryRun
              ? `Will join ${TEAMS[input.teamId].name}.`
              : person.accountSub
                ? "Sent to PoliNetwork Auth, which hasn't answered yet: the batch shows when it does."
                : `Joined ${TEAMS[input.teamId].name}: given in PoliNetwork Auth once the record is linked.`,
          }
        }
      )
    },
    sendInvites: async (input) => {
      const dryRun = input.dryRun ?? false
      return transaction(dryRun, async () => {
        const rows = await personRows(input.personIds, async (person) => {
          inviteAccess(person)
          if (person.accountSub)
            return {
              status: "skipped",
              reason: "record_linked",
              message: `${fullName(person)} is already linked to an account.`,
            }
          const open = person.invite && !isExpiredInvite(person.invite) ? person.invite : null
          const failed = open?.mail.status === "failed"
          if (open && !failed)
            return {
              status: "skipped",
              reason: "invite_open",
              message: `${fullName(person)} already has an invite, sent on ${open.sentOn}: send it again from their record to replace it.`,
            }
          if (!person.contactEmail)
            return {
              status: "failed",
              reason: "no_contact_email",
              message: `${fullName(person)} has no contact email: add one to their record first.`,
            }
          await api.sendInvite({ personId: person.id })
          const again = failed ? " again: the last email failed" : ""
          return { status: "done", message: dryRun ? `Will be invited${again}.` : `Invite queued${again}.` }
        })
        const queuedEmails = rows.filter((row) => row.status === "done").length
        return { rows, queuedEmails, estimatedSeconds: queuedEmails ? sendingTime() : 0 }
      })
    },
    revokeInvites: async (input) => {
      const dryRun = input.dryRun ?? false
      return transaction(dryRun, () =>
        personRows(input.personIds, async (person) => {
          inviteAccess(person)
          if (!person.invite || person.accountSub)
            return {
              status: "skipped",
              reason: "invite_not_open",
              message: `${fullName(person)} has no invite to withdraw.`,
            }
          await api.revokeInvite({ personId: person.id })
          return { status: "done", message: dryRun ? "Will be withdrawn." : "Invite withdrawn." }
        })
      )
    },
    getBatch: async (batchId) => {
      const changes = batches.get(batchId)
      if (!changes || !(canRead || changes.every((change) => change.actor === sub())))
        throw reasoned("batch_not_found", "No such batch: check its ID, which the bulk call returned.")
      return {
        batchId,
        // Each change keeps Auth's answer, as the backend's commands do, whatever happens to the role afterwards.
        rows: changes.map((change): BatchRow => {
          if (change.answer) return change.answer
          const { personId, assignmentId } = change
          // By its ID wherever it is now: a merge may have moved it to the record that stayed.
          const assignment = data()
            .people.flatMap((person) => person.assignments)
            .find((candidate) => candidate.id === assignmentId)
          if (assignment?.status === "sent")
            return { personId, status: "waiting", message: "Waiting to be sent to PoliNetwork Auth." }
          change.answer =
            assignment?.status === "refused"
              ? {
                  personId,
                  status: "failed",
                  reason: "auth_refused",
                  message: `PoliNetwork Auth refused the change: ${assignment.refusal ?? REFUSAL}`,
                }
              : { personId, status: "done", message: "Given in PoliNetwork Auth." }
          return change.answer
        }),
      }
    },
  }

  type RowOutcome = Pick<PersonBulkRow, "status" | "reason" | "message">

  /** One row per person, in input order, each passing or failing on its own. */
  async function personRows(ids: string[], run: (person: StoredPerson) => Promise<RowOutcome>) {
    const rows: PersonBulkRow[] = []
    for (const [index, personId] of ids.entries()) {
      const person = data().byId.get(personId)
      if (!person) {
        rows.push({
          index,
          personId,
          status: "failed",
          reason: "person_not_found",
          message: `${personId} doesn't exist.`,
        })
        continue
      }
      try {
        rows.push({ index, personId, ...(await run(person)) })
      } catch (error) {
        console.error(error)
        rows.push({ index, personId, ...failedRow(error, "role_change_forbidden") })
      }
    }
    return rows
  }

  /**
   * A bulk role change: the rows, and a batch of the changes sent to fake Auth for linked records. A refusal by fake
   * Auth fails its row and leaves the others alone.
   */
  async function roleBatch(ids: string[], dryRun: boolean, run: (person: StoredPerson) => Promise<RowOutcome>) {
    // All in one call's turn, so another call's assignments can't land in this batch.
    return transaction(dryRun, async () => {
      const before = data().nextAssignment
      const rows = await personRows(ids, run)
      if (dryRun) return { batchId: null, rows }
      const changes = data().people.flatMap((person) =>
        person.accountSub && ids.includes(person.id)
          ? person.assignments
              .filter((assignment) => Number(assignment.id.slice(-12)) >= before && assignment.status !== "pending")
              .map((assignment) => ({ personId: person.id, assignmentId: assignment.id, actor: sub(), answer: null }))
          : []
      )
      if (!changes.length) return { batchId: null, rows }
      const batchId = crypto.randomUUID()
      batches.set(batchId, changes)
      return { batchId, rows }
    })
  }

  return api
}
