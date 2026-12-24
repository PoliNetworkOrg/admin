// Agent mode runs the same registry rules over its in-memory store: a copy of the backend service's rules
// (`src/associations/service.ts`), typed from `AppRouter`. Keep the rules in sync with the backend.

import { createHash, randomBytes, randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"

import { TRPCError } from "@trpc/server"
import type { z } from "zod"

import {
  describeContactChanges,
  isPublicContact,
  uniqueContacts,
  workingProposal,
} from "./portal-association-contacts.ts"
import { isPersonalContact } from "./portal-handover.ts"
import {
  type CatalogueCourse,
  type Collaboration,
  type Command,
  type Contact,
  type createSchema,
  type Event,
  type Handover,
  MAX_OTHER_CONTACTS,
  MAX_PUBLIC_CONTACTS,
  type Member,
  type Profile,
  type ProfileInput,
  type Request,
  type RequesterIdentity,
} from "./portal.contract.ts"
import {
  completeRefusal,
  contactsRefusal,
  handoverChecklist,
  handoverEnded,
  personalContacts,
  NO_OPEN_WORK,
  type OpenWork,
} from "./portal.fake-handover.server.ts"

/** The input once validated, as the backend sees it: with the profile's defaults. */
type CreateInput = z.infer<typeof createSchema>

/**
 * Who is calling. `operator` approves (`admin:access` + `associations:review`). A representative needs no permission:
 * the approved representation in the association's record is what lets them act on it, and only on it. `override`
 * (an operator with `associations:override`, which only the Master Admin holds) may also publish a Direttivo's event
 * without the associations' answers, to fix extreme cases.
 */
export type Viewer = {
  sub: string
  name: string
  operator: boolean
  override?: boolean
  /** Reviews promotion requests: `admin:access` and `associations:promotions:review`, apart from `operator`. */
  promotionReviewer?: boolean
  /** Manages promotion credits: `admin:access` and `associations:credits:manage`. */
  creditsManager?: boolean
  email?: string
  identity?: RequesterIdentity
}
export type Invitation = { requestId: string; hash: string; expiresAt: string }
export type Record = {
  id: string
  legacyId: number | null
  revision: number
  creator: string
  registered: boolean
  status: "pending" | "active" | "suspended" | "archived"
  profile: Profile
  published: Profile | null
  members: Member[]
  requests: Request[]
  events: Event[]
  invitations: Invitation[]
  notes: string
  commands: CommandReceipt[]
  creationFingerprint?: string
  /** Deleted by the Direttivo (see `retire`): kept, with its history, for approvers only. */
  deletedAt?: string
  deletedReason?: string
  /** The requests of an unregistered application its deletion closed, with what they were, for `restore`. */
  deletionClosed?: { id: string; status: Request["status"]; response: string }[]
  /** Invitations already accepted, until they would have expired: accepting again with that account answers the same. */
  acceptedInvitations?: (Invitation & { sub: string })[]
  /** The association it was merged into, when deleted by a merge. */
  mergedInto?: string
  /** Contacts visible to other associations or to PoliNetwork only; public ones live in the profile. */
  contacts: Contact[]
  collaboration: Collaboration
  /** The handover in progress (backend#281), at most one; none on a record that predates it. */
  handover?: Handover | null
}
/** An account PoliNetwork Auth knows, found by its address for a representative the Direttivo adds directly. */
export type Account = { sub: string; name: string; email: string | null }
/** An email in the outbox; `text` is one paragraph per line, `action` the button (its URL scrubbed once sent). */
type CommandReceipt = { key: string; fingerprint: string; id: string }
/**
 * A calendar event a merge moved to the destination. `waiting` when it still waits for answers (`submitted`); `invite`
 * when it now waits for the destination's answer, which it was never asked for: the source's invitation, still
 * unanswered, moved with it.
 */
export type MovedEvent = { id: string; invite: boolean; waiting: boolean }
export type Mail = {
  id: string
  to: string
  subject: string
  text: string
  action?: { label: string; url: string }
  invitation?: { associationId: string; requestId: string; hash: string }
  /** Sent only while `sub` still represents the association. */
  recipient?: { associationId: string; sub: string }
  accessConfirmation?: { associationId: string; requestId: string; sub: string }
}
/** What a change may emit besides the record, and the requester's requests in the last day, counted under a lock. */
export type ChangeEffects = { mail: Mail[]; recentRequests: number; recentInvitation: boolean }
export type Store = {
  list(): Promise<Record[]>
  get(id: string): Promise<Record | null>
  byInvitation(hash: string): Promise<Record | null>
  published(): Promise<Record[]>
  /** `check` runs only for a new registration, once no saved one answers the command, and refuses it by throwing. */
  create(
    record: Record,
    commandId: string,
    actor: string,
    check?: () => void
  ): Promise<{ id: string; replayed: boolean }>
  /** Changes two records; with `moveEvents`, the source's calendar events move to the destination too. */
  transfer<T>(
    from: string,
    to: string,
    operation: (source: Record, destination: Record) => T,
    actor?: string,
    moveEvents?: (moved: MovedEvent[]) => void
  ): Promise<T>
  /**
   * Changes one record under its row lock. With `requester`, first takes that account's lock and counts its access and
   * representative requests of the last day (`recentRequests`), so concurrent requests can't pass the limit together.
   */
  change<T>(
    id: string,
    operation: (record: Record, effects: ChangeEffects) => T,
    options?: { requester?: string; actor?: string; recipient?: string }
  ): Promise<T>
}
function fail(
  code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST" | "TOO_MANY_REQUESTS",
  message: string
): never {
  throw new TRPCError({ code, message })
}
const MAX_COMMAND_KEYS = 200
/** A decided request, as the update email words it. */
const STATUS_IT = {
  draft: "salvata in bozza",
  submitted: "inviata",
  changes: "rimandata indietro: servono altre informazioni",
  approved: "approvata",
  rejected: "respinta",
  withdrawn: "ritirata",
} satisfies { [S in Request["status"]]: string }
/** Access and representative requests an account may open per day, across associations. */
export const MAX_DAILY_REQUESTS = 20
/** Representatives per association, active ones and those awaiting approval together. */
export const MAX_REPRESENTATIVES = 10
const hash = (token: string) => createHash("sha256").update(token).digest("hex")
type CommandPayload = Omit<Command, "commandId" | "revision">
type RegistrationPayload = Omit<CreateInput, "commandId">

const fingerprint = <T>(input: T) =>
  hash(
    JSON.stringify(input, (_key, value) =>
      value?.constructor === Object
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]])
          )
        : value
    )
  )
/**
 * As the backend, for a registration: the course fields count only once they leave their defaults, as a profile was
 * fingerprinted before they existed. A command leaves out the ones its client does not know.
 */
function registrationFingerprint(input: RegistrationPayload) {
  const { courses, crossProgramme, campuses, contacts, ...rest } = input.profile
  const fingerprinted: Partial<Profile> = rest
  if (courses.length) fingerprinted.courses = courses
  if (crossProgramme) fingerprinted.crossProgramme = crossProgramme
  if (campuses.length) fingerprinted.campuses = campuses
  if (contacts.length) fingerprinted.contacts = contacts
  return fingerprint({ ...input, profile: fingerprinted })
}
/**
 * As the backend: the profile a `save` or `publish` leaves, with the courses, campuses and contacts its client left out as they are now,
 * in the request being edited, else in the published profile, else in the registered one. The contacts made non-public
 * meanwhile, which a client may still send as a profile listed them, are left out.
 */
function completeProfile(input: ProfileInput, r: Record, requestId: string | null = null): Profile {
  const edited = r.requests.find((q) => q.id === requestId)?.profile
  const current = edited ?? r.published ?? r.profile
  const contacts = input.contacts ?? current.contacts
  return {
    ...input,
    courses: input.courses ?? current.courses,
    crossProgramme: input.crossProgramme ?? current.crossProgramme,
    campuses: input.campuses ?? current.campuses,
    contacts: withoutRestricted(r, contacts),
  }
}
/** Politecnico's courses (`polimi_courses`), every one: active or no longer offered. */
export type CourseCatalogue = () => Promise<CatalogueCourse[]>
const SCHOOL_ORDER = ["auic", "icat", "3i", "design"]
const LEVEL_ORDER = ["bachelor", "master", "single-cycle"]
/** By school, level and name, in People's order (`people.courses.list`). */
export function sortCatalogue(list: CatalogueCourse[]) {
  return [...list].sort(
    (a, b) =>
      SCHOOL_ORDER.indexOf(a.school) - SCHOOL_ORDER.indexOf(b.school) ||
      LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) ||
      a.name.localeCompare(b.name, "it") ||
      a.code - b.code
  )
}
/** The campuses a profile may name: those of the courses still offered. */
export function campusesOf(list: CatalogueCourse[]) {
  return [...new Set(list.filter((c) => c.active).flatMap((c) => c.campuses))].sort((a, b) => a.localeCompare(b, "it"))
}
/** Whether a profile names courses or campuses, which only the catalogue can check. */
const namesCourses = (p: Profile) => p.courses.length > 0 || p.campuses.length > 0
/**
 * A profile's courses and campuses, against the catalogue. A course no longer offered, or a campus none of the courses
 * still offered lists, stays only on a profile whose published version already lists it; it cannot be chosen again.
 */
function checkProfileCourses(p: Profile, catalogue: CatalogueCourse[], published: Profile | null) {
  if (p.crossProgramme && p.courses.length) fail("BAD_REQUEST", "A cross-programme association lists no courses")
  const byCode = new Map(catalogue.map((c) => [c.code, c]))
  for (const code of p.courses) {
    const course = byCode.get(code)
    if (!course) fail("BAD_REQUEST", `Unknown course ${code}`)
    else if (!course.active && !published?.courses.includes(code))
      fail("BAD_REQUEST", `Course ${code} is no longer offered`)
  }
  const campuses = new Set(campusesOf(catalogue))
  for (const campus of p.campuses)
    if (!campuses.has(campus) && !published?.campuses.includes(campus)) fail("BAD_REQUEST", `Unknown campus ${campus}`)
}
function replay(r: Record, key: string, digest: string) {
  const prior = r.commands.find((entry) => entry.key === key)
  if (!prior) return
  if (prior.fingerprint !== digest) fail("CONFLICT", "This command ID was already used. Reload before continuing.")
  return { id: prior.id, replayed: true }
}
function remember(r: Record, receipt: CommandReceipt) {
  r.commands.push(receipt)
  if (r.commands.length > MAX_COMMAND_KEYS) r.commands.splice(0, r.commands.length - MAX_COMMAND_KEYS)
}
/** The account's active representation. */
const memberOf = (r: Record, sub: string | null) => r.members.find((m) => m.sub === sub && m.active)
/**
 * A representation the viewer can act on: approved here, on an association that isn't archived. Archiving ends
 * representation even though the member rows stay.
 */
const activeMember = (r: Record, v: Viewer) => (r.status !== "archived" ? memberOf(r, v.sub) : undefined)
const awaitingDecision = (q: Request) => q.status === "submitted" || q.status === "changes"
/** The profile as it is being worked on: the open proposal's, else the registry's. */
const workingProfile = (r: Record) => workingProposal(r.requests)?.profile ?? r.profile
/**
 * As the backend: a profile's contacts without those since made non-public. Their public copy stays in the registered
 * profile and on the website until a proposal without it is approved, but the association's choice stands even when that
 * proposal is withdrawn or rejected, and after it is approved: only a `contacts` command makes one public again, by
 * adding it to the open proposal.
 */
function withoutRestricted<T extends Contact>(r: Record, contacts: T[]): T[] {
  const proposed = new Set(workingProposal(r.requests)?.profile?.contacts.map((c) => c.id))
  const restricted = new Set(r.contacts.flatMap((c) => (proposed.has(c.id) ? [] : [c.id])))
  return contacts.filter((c) => !restricted.has(c.id))
}
/**
 * As the backend: the public contacts sent, in the order of the profile being worked on, new ones last. One made
 * non-public is read after the others: made public again as it was, it is not a change to approve.
 */
function inWorkingOrder<T extends Contact>(r: Record, shown: T[]): T[] {
  const position = new Map(workingProfile(r).contacts.map((c, index) => [c.id, index]))
  const at = (c: T) => position.get(c.id) ?? position.size
  return shown.toSorted((a, b) => at(a) - at(b))
}
/** Every contact once: the public ones of the open proposal, else of the registered profile, then the others. */
const allContacts = (r: Record): Contact[] =>
  uniqueContacts([
    ...(workingProposal(r.requests)?.profile?.contacts ?? withoutRestricted(r, r.profile.contacts)),
    ...r.contacts,
  ])
/**
 * As the backend: the non-public copies of contacts made public in a way still to approve, not in the registered profile
 * or there with other content, kept for whoever saw them until then. Rejected or withdrawn, the contact stays as it was.
 */
function awaitingPublication(r: Record, shown: Contact[]) {
  const approved = new Map(r.profile.contacts.map((c) => [c.id, c]))
  const proposed = new Set(shown.flatMap((c) => (isDeepStrictEqual(approved.get(c.id), c) ? [] : [c.id])))
  return r.contacts.filter((c) => proposed.has(c.id))
}
/**
 * As the backend: once a profile is approved or published, the contacts it makes public lose the non-public copy kept
 * until then, unless a proposal still open leaves them out or has another version of them: rejected or withdrawn, the
 * copy is what is left.
 */
function dropReplacedContacts(r: Record) {
  const working = new Map(workingProfile(r).contacts.map((c) => [c.id, c]))
  const listed = new Set(r.profile.contacts.flatMap((c) => (isDeepStrictEqual(working.get(c.id), c) ? [c.id] : [])))
  r.contacts = r.contacts.filter((c) => !listed.has(c.id))
}
/** Every contact anywhere, with those an open proposal removes, in the registered profile or on the website until then. */
const knownContacts = (r: Record): Contact[] =>
  uniqueContacts([...allContacts(r), ...r.profile.contacts, ...(r.published?.contacts ?? [])])
/** Every profile a record keeps, closed proposals' too. */
const storedProfiles = (r: Record) =>
  [r.profile, r.published, ...r.requests.map((q) => q.profile)].flatMap((p) => p ?? [])
/** As the backend: how many contacts `eraseContacts` erases, each once however many copies the record keeps. */
const countStoredContacts = (r: Record) =>
  uniqueContacts([...r.contacts, ...storedProfiles(r).flatMap((p) => p.contacts)]).length
/** As the backend: a merged association never comes back, so its contacts go, closed proposals' too. */
function eraseContacts(r: Record) {
  r.contacts = []
  for (const p of storedProfiles(r)) p.contacts = []
  r.collaboration = { ...r.collaboration, open: false, contactId: null }
}
/**
 * The contact for collaborations, once removed everywhere, is no longer theirs to point to. A public contact stays
 * theirs until the proposal that removes it is approved (or the Direttivo publishes without it).
 */
function dropRemovedCollaborationContact(r: Record) {
  const { contactId } = r.collaboration
  if (contactId && !knownContacts(r).some((x) => x.id === contactId))
    r.collaboration = { ...r.collaboration, contactId: null, updatedAt: new Date().toISOString() }
}
/**
 * As the backend's `staleContacts`, which it recomputes on every membership change: a contact linked to someone who no
 * longer represents the association. Derived here, which gives the same answer.
 */
const isStale = (r: Record, c: Contact) => !!c.linkedSub && !memberOf(r, c.linkedSub)
/** Representatives of an active association see the contacts other associations share with associations. */
const representsActive = (records: Record[], v: Viewer) =>
  records.some((r) => r.registered && r.status === "active" && !r.deletedAt && !!memberOf(r, v.sub))

export const isRepresentationRequest = (q: Request) => q.kind === "access" || q.kind === "membership"

export const hasOpenRepresentationRequest = (r: Record, sub: string) =>
  r.requests.some((q) => isRepresentationRequest(q) && q.targetSub === sub && awaitingDecision(q))

/** Accepted requests count without a token; unaccepted invitations count only while their link still works. */
const liveMembershipRequest = (r: Record, q: Request, now: string) =>
  q.kind === "membership" &&
  awaitingDecision(q) &&
  (q.accepted || r.invitations.some((invite) => invite.requestId === q.id && invite.expiresAt > now))

/**
 * Active representatives plus those proposed or asking for access and awaiting a decision. A role change for someone
 * already active adds no one.
 */
const representatives = (r: Record, now = new Date().toISOString()) =>
  r.members.filter((m) => m.active).length +
  r.requests.filter(
    (q) =>
      (liveMembershipRequest(r, q, now) || (q.kind === "access" && awaitingDecision(q))) &&
      !q.remove &&
      !memberOf(r, q.targetSub)
  ).length
/** Stop pending requests that would otherwise carry an ended representation forward. */
export function closePendingRepresentation(r: Record, response: string, matches: (q: Request) => boolean) {
  const closed = new Set<string>()
  for (const q of r.requests) {
    if (!isRepresentationRequest(q) || !awaitingDecision(q) || !matches(q)) continue
    q.status = "withdrawn"
    q.response = response
    q.updatedAt = new Date().toISOString()
    closed.add(q.id)
  }
  r.invitations = r.invitations.filter((i) => !closed.has(i.requestId))
  return closed.size > 0
}

const endRepresentation = (r: Record, sub: string, except?: string) =>
  closePendingRepresentation(
    r,
    "Referente rimosso",
    (q) => q.id !== except && (q.targetSub === sub || (q.kind === "membership" && q.by === sub && !q.staffProposal))
  )

const accessible = (r: Record, v: Viewer) => (r.deletedAt ? v.operator : accessibleRecord(r, v))
const accessibleRecord = (r: Record, v: Viewer) =>
  v.operator ||
  !!activeMember(r, v) ||
  r.creator === v.sub ||
  r.requests.some((q) => q.kind !== "content" && (q.by === v.sub || q.targetSub === v.sub))
const writable = (r: Record, v: Viewer) => v.operator || (r.status === "active" && !!activeMember(r, v))
const accessRole = (r: Record): Request["role"] =>
  r.members.some((m) => m.active && m.role === "responsible") ? "collaborator" : "responsible"
const responsible = (r: Record, v: Viewer) =>
  v.operator || (r.status === "active" && activeMember(r, v)?.role === "responsible")
/** As the backend: who answers when PoliNetwork asks for more; for an invitation, its invitee too. */
export const canReply = (r: Record, q: Request, v: Viewer) =>
  q.kind === "membership"
    ? (q.membershipSource === "invite" && !!q.accepted && q.targetSub === v.sub) ||
      (q.by === v.sub && responsible(r, v))
    : q.by === v.sub
const isActiveResponsible = (r: Record, sub: string) =>
  r.registered && r.status === "active" && !r.deletedAt && memberOf(r, sub)?.role === "responsible"

/** An access request the association's responsibles are asked to confirm: they see it, and how it ends. */
const askedToConfirm = (r: Record, q: Request, sub: string) =>
  isActiveResponsible(r, sub) && q.kind === "access" && q.verification?.method === "responsible" && q.targetSub !== sub

export const canConfirmAccess = (r: Record, q: Request, sub: string) =>
  askedToConfirm(r, q, sub) && q.status === "submitted" && !q.responsibleResponse

const awaitingResponsible = (r: Record, q: Request) => r.members.some((m) => canConfirmAccess(r, q, m.sub))

function activateRepresentation(r: Record, q: Request, sub: string, name: string) {
  const member = r.members.find((m) => m.sub === sub)
  if (member?.active) fail("CONFLICT", "The applicant already has access")
  if (r.members.filter((m) => m.active).length >= MAX_REPRESENTATIVES)
    fail("CONFLICT", `An association can have at most ${MAX_REPRESENTATIVES} representatives.`)
  if (member) Object.assign(member, { name, role: q.role, active: true })
  else r.members.push({ sub, name, role: q.role, active: true })
}

const invitationDate = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Rome",
})
const openStatus = (status: Request["status"]) => ["draft", "changes", "submitted"].includes(status)
/** As in the backend: until the Direttivo decides, the applicant may prepare and send the public profile too. */
const applicant = (r: Record, v: Viewer) =>
  !r.registered && r.requests.some((q) => q.kind === "registration" && q.by === v.sub && openStatus(q.status))
function closeApplicantProfile(r: Record, v: Viewer, response: string) {
  if (r.registered || r.requests.some((q) => q.kind === "registration" && openStatus(q.status))) return
  const applicants = new Set(r.requests.flatMap((q) => (q.kind === "registration" && q.targetSub ? [q.by] : [])))
  for (const q of r.requests) {
    if (q.kind !== "content" || !openStatus(q.status) || !applicants.has(q.by)) continue
    q.status = "withdrawn"
    q.response = response
    q.updatedAt = new Date().toISOString()
    event(r, v, "Public profile closed with the registration", "", q.id)
  }
}
const operator = (v: Viewer) => {
  if (!v.operator) fail("FORBIDDEN", "PoliNetwork approval is required")
}
const event = (r: Record, v: Viewer, action: string, detail = "", requestId?: string) =>
  r.events.push({ id: randomUUID(), at: new Date().toISOString(), actor: v.name, action, detail, requestId })
function request(v: Viewer, kind: Request["kind"], explanation: string, profile: Profile | null = null): Request {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    redirectId: null,
    kind,
    status: "draft",
    by: v.sub,
    byName: v.name,
    // The person the request would give access to: for a membership proposal, the invitee once they accept.
    ...(v.identity && (kind === "registration" || kind === "access") && { requesterIdentity: v.identity }),
    explanation,
    response: "",
    profile,
    targetSub: null,
    targetName: null,
    targetEmail: "",
    role: "responsible",
    email: v.email ?? "",
    remove: false,
    accepted: false,
    createdAt: now,
    updatedAt: now,
    decidedBy: null,
  }
}
function validatePublication(p: Profile) {
  if (!p.descriptionIt.trim() || !p.descriptionEn.trim())
    fail("BAD_REQUEST", "Complete both descriptions before submitting the public profile")
}
function summary(r: Record, v: Viewer) {
  return {
    id: r.id,
    name: r.profile.name,
    status: r.status,
    registered: r.registered,
    published: !!r.published,
    logo: r.published?.logo ?? null,
    role: activeMember(r, v)?.role ?? null,
    pending: r.requests.filter((q) => q.status === "submitted" && (v.operator || q.by === v.sub)).length,
    unrepresented: !r.members.some((m) => m.active && m.role === "responsible"),
    deletedAt: r.deletedAt ?? null,
    mergedInto: r.mergedInto ?? null,
    handoverOngoing: v.operator && !!r.handover,
  }
}
/**
 * As the backend: a handover closes by itself, with a history entry, once its outgoing responsible stops being one or
 * the association is archived, deleted or merged away.
 */
function settleHandover(r: Record, v: Viewer) {
  if (!r.handover || !handoverEnded(r, r.handover)) return
  r.handover = null
  event(r, v, "handover.cancelled", JSON.stringify({ byOperator: false, automatic: true }))
}
/** `leave`, for the viewer: ends their representation and withdraws their pending requests. */
function leaveAssociation(r: Record, v: Viewer, reason: string) {
  const member = r.members.find((m) => m.sub === v.sub && m.active)
  if (!member) fail("NOT_FOUND", "Active representative not found")
  // As the backend: the last responsible names another before leaving.
  if (
    member.role === "responsible" &&
    !r.members.some((m) => m.active && m.role === "responsible" && m.sub !== member.sub)
  )
    fail("CONFLICT", "Name another responsible before leaving")
  member.active = false
  endRepresentation(r, member.sub)
  event(r, v, "Representative left", reason)
}
/** Deletes a record without erasing it: what archiving does, and its open requests close too. */
function retire(r: Record, response: string, reason: string, mergedInto?: string) {
  const now = new Date().toISOString()
  for (const member of r.members) member.active = false
  const closed: NonNullable<Record["deletionClosed"]> = []
  for (const q of r.requests) {
    if (!["draft", "submitted", "changes"].includes(q.status)) continue
    closed.push({ id: q.id, status: q.status, response: q.response })
    q.status = "withdrawn"
    q.response = response
    q.updatedAt = now
  }
  if (!r.registered) r.deletionClosed = closed
  r.invitations = []
  r.published = null
  if (r.registered) r.status = "archived"
  r.deletedAt = now
  r.deletedReason = reason
  if (mergedInto) r.mergedInto = mergedInto
}
/**
 * Restores a deleted record. A registered association comes back archived, as deleting left it; an application still
 * waiting for registration comes back as it was, its requests reopened, since archiving does not apply to it.
 */
function unretire(r: Record) {
  for (const { id, status, response } of r.deletionClosed ?? []) {
    const q = r.requests.find((q) => q.id === id && q.status === "withdrawn")
    if (!q) continue
    q.status = status
    q.response = response
    q.updatedAt = new Date().toISOString()
  }
  delete r.deletionClosed
  delete r.deletedAt
  delete r.deletedReason
}
/** Every copy of the contacts the outgoing responsible reviews. */
const contactCopies = (r: Record) => ({
  listed: allContacts(r),
  kept: r.contacts,
  published: r.published?.contacts ?? [],
})
/**
 * Of the handover's contacts, those stale in the version the association works on. An earlier copy, on
 * the website or kept for other associations, goes away when PoliNetwork approves the proposal that corrected it.
 */
const hasStaleContacts = (r: Record, h: Handover) =>
  allContacts(r).some((c) => isPersonalContact(c, h.outgoingSub) && isStale(r, c))

const roleName = (role: Member["role"]) => (role === "responsible" ? "responsabile" : "collaboratore")
/** `work`: the association's events and promotion requests, for the outgoing responsible's checklist. */
export function present(r: Record, v: Viewer, work: OpenWork = NO_OPEN_WORK) {
  if (!accessible(r, v)) fail("NOT_FOUND", "Association not found")
  const member = !!activeMember(r, v)
  const now = new Date().toISOString()
  // A claimant sees their own application, never another claimant's evidence or the private working profile. The
  // profile they prepared with a registration stays theirs to read once it closes with it, so they know why.
  const requests = r.requests.filter(
    (q) =>
      v.operator ||
      (q.kind === "content"
        ? member || applicant(r, v) || (!r.registered && q.by === v.sub)
        : q.by === v.sub || q.targetSub === v.sub || askedToConfirm(r, q, v.sub))
  )
  return {
    ...summary(r, v),
    revision: r.revision,
    profile:
      v.operator || member || (!r.registered && r.creator === v.sub)
        ? r.profile
        : (r.published ?? {
            ...r.profile,
            descriptionIt: "",
            descriptionEn: "",
            email: "",
            links: [],
            logo: null,
            courses: [],
            crossProgramme: false,
            campuses: [],
            contacts: [],
          }),
    publishedProfile: r.published,
    contacts: v.operator || member ? allContacts(r).map((c) => ({ ...c, stale: isStale(r, c) })) : [],
    collaboration: v.operator || member ? r.collaboration : { ...r.collaboration, contactId: null },
    handover: (v.operator || member) && r.handover ? r.handover : null,
    handoverChecklist:
      member && r.handover?.outgoingSub === v.sub
        ? handoverChecklist(
            r.handover,
            r.members,
            // Never an invitation that has expired: no one can accept it any more.
            requests.filter((q) => q.kind !== "membership" || liveMembershipRequest(r, q, now)),
            personalContacts(contactCopies(r), r.handover.outgoingSub),
            work
          )
        : null,
    members: v.operator || member ? r.members : [],
    requests: requests.map((stored) => {
      const q = awaitingResponsible(r, stored) ? { ...stored, awaitingResponsible: true } : stored
      const canConfirm = canConfirmAccess(r, q, v.sub)
      if (!v.operator && q.by !== v.sub && askedToConfirm(r, q, v.sub))
        return { ...q, explanation: "", reply: undefined, ...(canConfirm && { canConfirmAccess: true }) }
      return {
        ...q,
        ...(q.reply && { explanation: `${q.explanation}\n\n${q.reply}` }),
        ...(canConfirm && { canConfirmAccess: true }),
      }
    }),
    events: r.events.filter(
      (e) =>
        v.operator ||
        (e.requestId ? requests.some((q) => q.id === e.requestId) : member && e.action !== "Internal note updated")
    ),
    notes: v.operator ? r.notes : null,
    canEdit: writable(r, v) || applicant(r, v),
    canSubmit: responsible(r, v) || applicant(r, v),
    canManage: responsible(r, v),
    operator: v.operator,
  }
}
export function createAssociationService(
  store: Store,
  dashboardUrl: string,
  /** Whether a URL is an image uploaded through the portal. */
  isUpload: (url: string) => boolean = () => false,
  /** The account that uses an address; more than one is refused. */
  findAccount: (email: string) => Promise<Account | null> = async () => null,
  /**
   * After a merge, for the moved events still waiting for answers: invites the destination's responsibles where it now
   * must answer, and publishes a Direttivo's event the merge completed.
   */
  afterMerge: (v: Viewer, destinationId: string, events: MovedEvent[]) => Promise<void> = async () => {},
  contact: (sub: string) => Promise<{ email?: string; name?: string }> = async () => ({}),
  /** Politecnico's courses, which profiles name by code (`polimi_courses`). */
  catalogue: CourseCatalogue = async () => [],
  /** The association's events and promotion requests as `v` sees them, for the handover's open work. */
  openWork: (v: Viewer, associationId: string) => Promise<OpenWork> = async () => NO_OPEN_WORK
) {
  /** The catalogue, read only for a profile that names courses or campuses. */
  const catalogueFor = async (p: Profile | null) => (p && namesCourses(p) ? catalogue() : [])
  /**
   * A logo is uploaded through the portal. One already in the record, such as a logo imported from the old website,
   * stays allowed until it is replaced.
   */
  function checkLogo(profile: Profile, r?: Record) {
    if (!profile.logo || isUpload(profile.logo)) return
    // As the backend: from the current or published profile, or a request still being worked on, not one closed long ago.
    const open = r?.requests.filter((q) => ["draft", "changes", "submitted"].includes(q.status)) ?? []
    const kept = r && [r.profile, r.published, ...open.map((q) => q.profile)].some((p) => p?.logo === profile.logo)
    if (!kept) fail("BAD_REQUEST", "Upload the logo through the portal")
  }
  async function confirmationRecipients(r: Record) {
    const responsibleMembers = r.members.filter((m) => isActiveResponsible(r, m.sub))
    return Promise.all(responsibleMembers.map(async ({ sub }) => ({ sub, email: (await contact(sub)).email })))
  }

  /** As the backend: the names accounts have now, the stored one for an account without a name. */
  async function withCurrentNames(records: Record[]) {
    const subs = new Set(
      records.flatMap((r) => [
        ...r.members.map((m) => m.sub),
        ...r.requests.flatMap((q) => (q.targetSub ? [q.by, q.targetSub] : [q.by])),
      ])
    )
    const names = new Map(
      (await Promise.all([...subs].map(async (sub) => [sub, (await contact(sub)).name] as const))).flatMap(
        ([sub, name]) => (name ? [[sub, name] as const] : [])
      )
    )
    if (!names.size) return records
    return records.map((r) => ({
      ...r,
      members: r.members.map((m) => ({ ...m, name: names.get(m.sub) ?? m.name })),
      requests: r.requests.map((q) => ({
        ...q,
        byName: names.get(q.by) ?? q.byName,
        targetName: (q.targetSub && names.get(q.targetSub)) ?? q.targetName,
      })),
    }))
  }

  return {
    async list(v: Viewer) {
      const records = await withCurrentNames((await store.list()).filter((r) => accessible(r, v)))
      return {
        operator: v.operator,
        associations: records.map((r) => summary(r, v)),
        requests: records.flatMap((r) =>
          present(r, v).requests.map((q) => ({ ...q, associationId: r.id, associationName: r.profile.name }))
        ),
      }
    },
    /**
     * As the backend: every registered, active association, published or not, under its registered name until it is; with
     * the contacts this viewer may see: public ones of the published profile for any signed-in account; `associations`
     * ones too for a representative of an active association; every one for the association's own representatives and the
     * Direttivo. Without a viewer, an account that represents nothing.
     */
    async directory(v: Viewer = { sub: "", name: "", operator: false }) {
      const records = await store.list()
      const representative = representsActive(records, v)
      return records.flatMap((r) => {
        if (!r.registered || r.status !== "active" || r.deletedAt) return []
        const own = v.operator || !!activeMember(r, v)
        const contacts = uniqueContacts([
          ...(r.published?.contacts ?? []),
          ...r.contacts.filter((c) => own || (representative && c.visibility === "associations")),
        ])
        const { open, contactId } = r.collaboration
        return [
          {
            id: r.id,
            name: r.published?.name ?? r.profile.name,
            logo: r.published?.logo ?? null,
            revision: r.revision,
            courses: r.published?.courses ?? [],
            crossProgramme: r.published?.crossProgramme ?? false,
            campuses: r.published?.campuses ?? [],
            // As the backend: every responsible has an address, checked when the request is sent.
            ...(r.members.some((m) => isActiveResponsible(r, m.sub)) && { canAskResponsible: true }),
            // Never the representative a contact is linked to.
            contacts: contacts.map((c) => ({ ...c, linkedSub: undefined })),
            // The contact only when the viewer may see it.
            collaboration: { open, contactId: open && contacts.some((c) => c.id === contactId) ? contactId : null },
          },
        ]
      })
    },
    /**
     * The courses a profile may name: those still offered, and those no longer offered that a profile the viewer can see
     * lists, so that it still reads with their names. Campuses are those of the courses still offered.
     */
    async courses(v: Viewer) {
      const all = await catalogue()
      const listed = new Set<number>()
      const visible = (r: Record) => {
        if (!accessible(r, v)) return r.registered && r.status === "active" && !r.deletedAt ? [r.published] : []
        const p = present(r, v)
        return [p.profile, p.publishedProfile, ...p.requests.map((q) => q.profile)]
      }
      for (const r of await store.list())
        for (const profile of visible(r)) for (const code of profile?.courses ?? []) listed.add(code)
      return {
        courses: sortCatalogue(all.filter((c) => c.active || listed.has(c.code))),
        campuses: campusesOf(all),
      }
    },
    async get(v: Viewer, id: string) {
      const r = await store.get(id)
      if (!r) return fail("NOT_FOUND", "Association not found")
      const [named] = await withCurrentNames([r])
      const outgoing = !!r.handover && r.handover.outgoingSub === v.sub && !!activeMember(r, v)
      return present(named, v, outgoing ? await openWork(v, r.id) : NO_OPEN_WORK)
    },
    async create(v: Viewer, input: CreateInput, onReplay?: () => void) {
      checkLogo(input.profile)
      const courses = await catalogueFor(input.profile)
      const q = request(v, "registration", input.explanation, input.profile)
      q.status = input.submit ? "submitted" : "draft"
      q.targetSub = v.operator ? null : v.sub
      q.targetName = v.operator ? null : v.name
      q.accepted = !v.operator
      const r: Record = {
        id: randomUUID(),
        legacyId: null,
        revision: 0,
        creator: v.sub,
        registered: false,
        status: "pending",
        profile: input.profile,
        published: null,
        members: [],
        requests: [q],
        events: [],
        invitations: [],
        notes: "",
        commands: [],
        contacts: [],
        collaboration: { open: false, contactId: null, updatedAt: null },
      }
      if (v.operator && input.submit) {
        r.registered = true
        r.status = "active"
        r.requests = []
      }
      event(
        r,
        v,
        v.operator && input.submit
          ? "Association registered by PoliNetwork"
          : input.submit
            ? "Registration submitted"
            : "Registration draft saved"
      )
      const { commandId, ...registration } = input
      r.creationFingerprint = registrationFingerprint(registration)
      // After a saved registration answers its retry: the catalogue may have changed since it was checked.
      const result = await store.create(r, commandId, v.sub, () => checkProfileCourses(input.profile, courses, null))
      if (result.replayed) onReplay?.()
      return { id: result.id }
    },
    async command(v: Viewer, c: Command, options: { unlistedContact?: boolean } = {}) {
      const { commandId, revision: _, ...payload } = c
      const key = `${v.sub}:${commandId}`
      const digest = fingerprint<CommandPayload>(payload)
      if (c.action === "merge") {
        operator(v)
        const [from, to] = [c.id.toLowerCase(), c.destinationId.toLowerCase()]
        if (from === to) fail("BAD_REQUEST", "Choose a different association")
        let movedEvents: MovedEvent[] = []
        const merged = await store.transfer(
          from,
          to,
          (source, destination) => {
            const prior = replay(source, key, digest)
            if (prior) return prior
            if (source.revision !== c.revision) fail("CONFLICT", "The association changed. Reload before continuing.")
            if (source.deletedAt || !source.registered) fail("CONFLICT", "Only a registered association can be merged")
            if (destination.deletedAt || !destination.registered || destination.status === "archived")
              fail("CONFLICT", "Merge into a registered association that is not archived")
            // As the backend: someone who left the destination or was revoked there stays out, and can ask again.
            const moved = new Set<string>()
            let excluded = 0
            for (const member of source.members.filter((m) => m.active)) {
              const there = destination.members.find((m) => m.sub === member.sub)
              if (there?.active) {
                if (member.role === "responsible") there.role = "responsible"
              } else if (there) {
                excluded++
                continue
              } else destination.members.push({ ...member })
              moved.add(member.sub)
            }
            closePendingRepresentation(
              destination,
              "Referente aggiunto con l’unione delle associazioni",
              (q) => !!q.targetSub && moved.has(q.targetSub) && (q.kind === "access" || q.membershipSource === "invite")
            )
            // Those awaiting approval count too, as for any other addition.
            if (representatives(destination) > MAX_REPRESENTATIVES)
              fail(
                "CONFLICT",
                `An association can have at most ${MAX_REPRESENTATIVES} representatives. Remove some first.`
              )
            const droppedContacts = countStoredContacts(source)
            retire(source, `Associazione unita a ${destination.profile.name}`, c.reason, destination.id)
            settleHandover(source, v)
            eraseContacts(source)
            remember(source, { key, fingerprint: digest, id: destination.id })
            source.revision++
            destination.revision++
            event(source, v, "Association merged into another", `${destination.profile.name}. ${c.reason}`)
            event(
              destination,
              v,
              "Association merged into this one",
              `${source.profile.name}. ${c.reason}${excluded ? ` (${excluded} referenti non riammessi: avevano lasciato l’associazione o erano stati revocati)` : ""}${droppedContacts ? ` (contatti eliminati: ${droppedContacts})` : ""}`
            )
            return { id: destination.id, replayed: false }
          },
          v.sub,
          (events) => {
            movedEvents = events
          }
        )
        if (merged.replayed) return merged
        const waiting = movedEvents.filter((e) => e.waiting)
        if (waiting.length) await afterMerge(v, merged.id, waiting)
        return merged
      }
      let added: Account | null = null
      if (c.action === "add") {
        operator(v)
        // A retry answers as the first call did, without asking the directory again.
        const current = await store.get(c.id)
        const prior = current && replay(current, key, digest)
        if (prior) return prior
        added = await findAccount(c.email)
        if (!added) fail("NOT_FOUND", "No account uses this address: send an invitation instead")
      }
      if (c.action === "redirect") {
        operator(v)
        // Canonical IDs: the store returns them lowercase, and the same association must not pass as two.
        const [from, to] = [c.id.toLowerCase(), c.destinationId.toLowerCase()]
        if (from === to) fail("BAD_REQUEST", "Choose a different association")
        return store.transfer(
          from,
          to,
          (source, destination) => {
            const prior = replay(source, key, digest)
            if (prior) return prior
            if (source.revision !== c.revision) fail("CONFLICT", "Reload the request before continuing")
            const q = source.requests.find(
              (q) => q.id === c.requestId && q.kind === "registration" && q.status === "submitted"
            )
            if (!q || source.registered || !destination.registered || destination.status !== "active")
              fail("CONFLICT", "Only an unapproved registration can be redirected to an active association")
            const forwarded = {
              ...q,
              id: randomUUID(),
              kind: "access" as const,
              profile: null,
              response: "",
              decidedBy: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              staffProposal: true,
              role: accessRole(destination),
            }
            // Staff may register without an applicant: there is then no one to give access to.
            if (!q.targetSub || !q.accepted) fail("CONFLICT", "This registration has no applicant to redirect")
            if (destination.members.some((m) => m.sub === q.targetSub && m.active))
              fail("CONFLICT", "The applicant already has access")
            if (hasOpenRepresentationRequest(destination, q.targetSub))
              fail("CONFLICT", "The applicant already has an open access request")
            if (representatives(destination) >= MAX_REPRESENTATIVES)
              fail("CONFLICT", `An association can have at most ${MAX_REPRESENTATIVES} representatives.`)
            destination.requests.push(forwarded)
            q.status = "withdrawn"
            q.response = c.reason
            q.decidedBy = v.name
            q.redirectId = destination.id
            source.status = "archived"
            closeApplicantProfile(source, v, "Registrazione trasferita")
            remember(source, { key, fingerprint: digest, id: destination.id })
            source.revision++
            destination.revision++
            event(source, v, "Registration redirected", c.reason, q.id)
            event(destination, v, "Access request received from an existing application", "", forwarded.id)
            return { id: destination.id, replayed: false }
          },
          v.sub
        )
      }
      const requesting = ["access", "invite", "membership"].includes(c.action) && !v.operator
      // Read before the change, as the mail needs their addresses: the responsibles asked to confirm an access request,
      // or told that a handover was completed.
      const record =
        (c.action === "access" && c.verification?.method === "responsible") || c.action === "handoverComplete"
          ? await store.get(c.id)
          : null
      const recipients = record ? await confirmationRecipients(record) : []
      // Read before the change, as the backend does: an approval only for a proposed profile naming courses or campuses.
      const courses =
        c.action === "save" || c.action === "publish"
          ? await store
              .get(c.id)
              .then((current) =>
                catalogueFor(current && completeProfile(c.profile, current, c.action === "save" ? c.requestId : null))
              )
          : c.action === "review" && c.decision === "approve"
            ? await store.get(c.id).then((current) => {
                const q = current?.requests.find((q) => q.id === c.requestId)
                return catalogueFor(q?.kind === "content" ? (q.profile ?? null) : null)
              })
            : []
      return store.change(
        c.id,
        (r, { mail, recentRequests, recentInvitation }) => {
          // Recheck authorization before idempotency: a former representative cannot reuse commands to read the record.
          // Only approvers know that a deleted association exists, even through an old receipt or revision.
          if ((c.action !== "access" || r.deletedAt) && !accessible(r, v)) fail("NOT_FOUND", "Association not found")
          const prior = replay(r, key, digest)
          if (prior) return prior
          if (options.unlistedContact) fail("BAD_REQUEST", "Choose one of PoliNetwork's contacts")
          if (r.revision !== c.revision) fail("CONFLICT", "The association changed. Reload before continuing.")
          // A save that changes nothing leaves no trace: no history entry, no new revision.
          let unchanged = false
          if (r.deletedAt && c.action !== "restore" && c.action !== "note")
            fail("CONFLICT", "Restore the association first")
          if (requesting && recentRequests >= MAX_DAILY_REQUESTS)
            fail("TOO_MANY_REQUESTS", "Too many requests today. Contact PoliNetwork.")
          // `membership` changes the role of someone already active, so only access requests and invitations add one.
          const adding = c.action === "access" || c.action === "invite"
          if (adding && representatives(r) >= MAX_REPRESENTATIVES)
            fail(
              "CONFLICT",
              `An association can have at most ${MAX_REPRESENTATIVES} representatives. Remove one first.`
            )
          if (c.action === "save") {
            let q = c.requestId ? r.requests.find((q) => q.id === c.requestId) : undefined
            if (q && q.kind !== "registration" && q.kind !== "content")
              fail("BAD_REQUEST", "This request has no editable profile")
            if (q?.kind === "registration") {
              if (q.by !== v.sub || r.registered) fail("FORBIDDEN", "Only the applicant can edit this request")
            } else if (!writable(r, v) && !applicant(r, v)) fail("FORBIDDEN", "You cannot edit this association")
            if (q && !["draft", "changes"].includes(q.status))
              fail("CONFLICT", "Withdraw the submitted request before editing")
            const profile = completeProfile(c.profile, r, c.requestId)
            // Before a new request is added, so that only logos already in the record count as kept.
            checkLogo(profile, r)
            checkProfileCourses(profile, courses, r.published)
            if (!q) {
              if (c.requestId) fail("NOT_FOUND", "Request not found")
              if (r.requests.some((q) => q.kind === "content" && ["draft", "changes", "submitted"].includes(q.status)))
                fail("CONFLICT", "There is already a working profile")
              q = request(v, "content", c.explanation, profile)
              r.requests.push(q)
            }
            q.profile = profile
            q.explanation = c.explanation
            q.updatedAt = new Date().toISOString()
            if (!r.registered && q.kind === "registration") r.profile = profile
            event(r, v, "Draft saved", "", q.id)
          } else if (c.action === "reply") {
            const q = r.requests.find((q) => q.id === c.requestId)
            if (!q || !canReply(r, q, v) || q.status !== "changes" || q.profile !== null)
              fail("FORBIDDEN", "Only an authorized participant can answer a request for information")
            if (isRepresentationRequest(q) && !v.operator && r.status !== "active")
              fail("FORBIDDEN", "The association is not active")
            q.reply = c.explanation
            q.status = "submitted"
            q.updatedAt = new Date().toISOString()
            event(r, v, "Requested information supplied", "", q.id)
          } else if (c.action === "submit" || c.action === "withdraw") {
            const q = r.requests.find((q) => q.id === c.requestId)
            if (!q) fail("NOT_FOUND", "Request not found")
            if (q.kind === "content" ? !responsible(r, v) && !applicant(r, v) : q.by !== v.sub && !v.operator)
              fail("FORBIDDEN", "You cannot submit this request")
            if (q.kind === "membership" && !responsible(r, v))
              fail("FORBIDDEN", "Only an active responsible can manage this proposal")
            if (c.action === "submit") {
              if (q.kind === "access" && !v.operator && r.status !== "active")
                fail("FORBIDDEN", "The association is not active")
              if (!["draft", "changes"].includes(q.status)) fail("CONFLICT", "This request cannot be submitted")
              if (!q.explanation.trim()) fail("BAD_REQUEST", "Explain the request before submitting")
              if (q.kind === "content" && q.profile) validatePublication(q.profile)
              if (
                q.kind === "content" &&
                !r.registered &&
                !r.requests.some((p) => p.kind === "registration" && ["submitted", "changes"].includes(p.status))
              )
                fail("CONFLICT", "Send the registration first")
              q.status = "submitted"
            } else {
              if (!["draft", "changes", "submitted"].includes(q.status))
                fail("CONFLICT", "This request is already closed")
              q.status = "withdrawn"
              r.invitations = r.invitations.filter((i) => i.requestId !== q.id)
            }
            q.updatedAt = new Date().toISOString()
            event(r, v, c.action === "submit" ? "Request submitted" : "Request withdrawn", "", q.id)
          } else if (c.action === "access") {
            if (!r.registered || r.status !== "active" || memberOf(r, v.sub))
              fail("FORBIDDEN", "This association is not available for an access request")
            if (hasOpenRepresentationRequest(r, v.sub)) fail("CONFLICT", "You already have an open access request")
            const q = request(v, "access", c.explanation)
            q.status = "submitted"
            q.staffProposal = v.operator
            q.role = accessRole(r)
            q.targetSub = v.sub
            q.targetName = v.name
            q.accepted = true
            q.verification = c.verification
            if (c.verification?.method === "responsible") {
              const notified = recipients.filter(({ sub, email }) => !!email && canConfirmAccess(r, q, sub))
              if (!notified.length) fail("CONFLICT", "No responsible is available for confirmation")
              // As in the backend: the responsibles are written to once a day per applicant.
              const since = new Date(Date.now() - 86_400_000).toISOString()
              const askedToday = r.requests.some(
                (p) =>
                  p.kind === "access" &&
                  p.by === v.sub &&
                  p.verification?.method === "responsible" &&
                  p.createdAt > since
              )
              for (const { sub, email } of askedToday ? [] : notified) {
                if (!email) continue
                mail.push({
                  id: randomUUID(),
                  to: email,
                  subject: `Conferma una richiesta per ${r.profile.name}`,
                  text: `Una persona ha chiesto di diventare referente di ${r.profile.name}. Apri il portale per vedere chi ha inviato la richiesta e rispondere.`,
                  action: {
                    label: "Apri la richiesta",
                    url: `${dashboardUrl}/dashboard/associations/${r.id}?tab=requests&request=${q.id}`,
                  },
                  accessConfirmation: { associationId: r.id, requestId: q.id, sub },
                })
              }
            }
            r.requests.push(q)
            event(r, v, "Access requested", "", q.id)
          } else if (c.action === "confirmAccess") {
            const q = r.requests.find((item) => item.id === c.requestId)
            if (!q || !canConfirmAccess(r, q, v.sub))
              fail("FORBIDDEN", "Only an active responsible can answer this access request")
            const confirmed = c.decision === "confirm"
            // As in the backend: a confirmation gives access, a refusal rejects the request.
            if (confirmed) activateRepresentation(r, q, q.by, q.targetName ?? q.byName)
            q.status = confirmed ? "approved" : "rejected"
            q.response = confirmed
              ? "Un responsabile dell’associazione ha confermato il tuo ruolo. Ora hai accesso."
              : "Un responsabile dell’associazione non ha confermato il tuo ruolo."
            q.decidedBy = v.name
            q.responsibleResponse = confirmed ? "confirmed" : "declined"
            q.updatedAt = new Date().toISOString()
            if (q.email)
              mail.push({
                id: randomUUID(),
                to: q.email,
                subject: `${confirmed ? "Richiesta di accesso confermata" : "Richiesta di accesso non confermata"} — ${r.profile.name}`,
                text: confirmed
                  ? q.response
                  : [q.response, "Se pensi che sia un errore, scrivi a PoliNetwork."].join("\n"),
                action: confirmed
                  ? { label: "Apri l’associazione", url: `${dashboardUrl}/dashboard/associations/${r.id}` }
                  : {
                      label: "Apri la richiesta",
                      url: `${dashboardUrl}/dashboard/associations/${r.id}?tab=requests&request=${q.id}`,
                    },
                ...(confirmed && { recipient: { associationId: r.id, sub: q.by } }),
              })
            event(r, v, confirmed ? "Access confirmed by responsible" : "Access confirmation declined", "", q.id)
          } else if (c.action === "invite" || c.action === "membership") {
            if (!responsible(r, v) || !r.registered || r.status !== "active")
              fail("FORBIDDEN", "Only a responsible or approver can propose representatives for an active association")
            const q = request(v, "membership", c.explanation)
            q.status = "submitted"
            q.role = c.role
            q.staffProposal = v.operator
            q.membershipSource = c.action === "invite" ? "invite" : "member"
            if (c.action === "invite") {
              if (recentInvitation) fail("TOO_MANY_REQUESTS", "An invitation was recently sent to this address")
              const now = new Date().toISOString()
              if (
                r.requests.some(
                  (q) => q.email.toLowerCase() === c.email.toLowerCase() && liveMembershipRequest(r, q, now)
                )
              )
                fail("CONFLICT", "An invitation is already pending for this address")
              q.email = c.email
              const token = randomBytes(32).toString("base64url")
              const expiresAt = new Date(Date.now() + 14 * 86400000)
              r.invitations.push({
                requestId: q.id,
                hash: hash(token),
                expiresAt: expiresAt.toISOString(),
              })
              mail.push({
                id: randomUUID(),
                to: c.email,
                subject: `Invito a rappresentare ${r.profile.name}`,
                text: [
                  `${v.name} ti invita a entrare nel portale come ${c.role === "responsible" ? "responsabile" : "collaboratore"} di ${r.profile.name}.`,
                  "Se sei socio, accedi con il tuo account PoliNetwork. Puoi usare anche un account Google.",
                  v.operator
                    ? "Dopo l’accettazione, PoliNetwork verificherà il collegamento."
                    : "Se accetti con l’account invitato, potrai ottenere subito l’accesso. Se usi un account diverso, PoliNetwork verificherà la richiesta.",
                  `L’invito si può usare una sola volta e scade il ${invitationDate.format(expiresAt)} (ora italiana).`,
                ].join("\n"),
                // As the backend: the server stages `?token=` (`src/start.ts`), the path every real invitation takes.
                action: { label: "Accetta l’invito", url: `${dashboardUrl}/associations/invite?token=${token}` },
                invitation: { associationId: r.id, requestId: q.id, hash: hash(token) },
              })
            } else {
              const member = r.members.find((m) => m.sub === c.sub && m.active)
              if (!member) fail("NOT_FOUND", "Representative not found")
              const duplicate = c.remove
                ? r.requests.some(
                    (pending) => pending.targetSub === member.sub && pending.remove && awaitingDecision(pending)
                  )
                : hasOpenRepresentationRequest(r, member.sub)
              if (duplicate) fail("CONFLICT", "This representative already has a pending request")
              q.targetSub = member.sub
              q.targetName = member.name
              q.accepted = true
              q.remove = c.remove
            }
            r.requests.push(q)
            event(r, v, "Representative change requested", "", q.id)
          } else if (c.action === "review") {
            operator(v)
            const q = r.requests.find((q) => q.id === c.requestId)
            if (!q || q.status !== "submitted") fail("CONFLICT", "The request is not awaiting review")
            if (c.decision === "approve") {
              if (r.status === "archived" || r.status === "suspended")
                fail("CONFLICT", "Reactivate the association before approving changes")
              if (q.kind === "content") {
                if (!r.registered || !q.profile) fail("BAD_REQUEST", "Register the association first")
                // Against what is published now: a course kept then, and no longer offered, may have left it since.
                checkProfileCourses(q.profile, courses, r.published)
                validatePublication(q.profile)
                r.profile = q.profile
                r.published = q.profile
                dropReplacedContacts(r)
              } else {
                if (q.kind !== "registration" && (!q.accepted || !q.targetSub))
                  fail("BAD_REQUEST", "The invited person must accept before approval")
                if (q.kind === "registration") {
                  if (r.registered) fail("CONFLICT", "Already registered")
                  r.registered = true
                  r.status = "active"
                  if (q.profile) r.profile = q.profile
                }
                const target = r.members.find((m) => m.sub === q.targetSub)
                if (q.kind === "membership" && !q.staffProposal) {
                  const proposer = memberOf(r, q.by)
                  if (proposer?.role !== "responsible") fail("CONFLICT", "The proposer is no longer a responsible")
                }
                if ((q.kind === "access" || q.membershipSource === "invite") && target?.active)
                  fail("CONFLICT", "Use an explicit role change for an existing representative")
                if (q.kind === "membership" && q.membershipSource === "member" && !target?.active)
                  fail("CONFLICT", "The target is no longer a representative")
                if (q.kind === "access" && c.role) q.role = c.role
                const endingResponsibility =
                  target?.active && target.role === "responsible" && (q.remove || q.role !== "responsible")
                if (
                  (q.remove || q.role !== "responsible") &&
                  target?.active &&
                  target.role === "responsible" &&
                  !r.members.some((m) => m.active && m.role === "responsible" && m.sub !== target.sub)
                )
                  fail(
                    "CONFLICT",
                    "Approve a replacement responsible first; use explicit revocation for urgent removal"
                  )
                if (
                  !q.remove &&
                  q.targetSub &&
                  !target?.active &&
                  r.members.filter((m) => m.active).length >= MAX_REPRESENTATIVES
                )
                  fail("CONFLICT", `An association can have at most ${MAX_REPRESENTATIVES} representatives.`)
                if (q.targetSub && target) {
                  target.role = q.role
                  target.active = !q.remove
                } else if (q.targetSub)
                  r.members.push({ sub: q.targetSub, name: q.targetName ?? q.targetSub, role: q.role, active: true })
                if (q.targetSub && q.remove) endRepresentation(r, q.targetSub, q.id)
                else if (q.targetSub && endingResponsibility)
                  closePendingRepresentation(
                    r,
                    "Responsabile sostituito",
                    (pending) =>
                      pending.id !== q.id &&
                      pending.kind === "membership" &&
                      pending.by === q.targetSub &&
                      !pending.staffProposal
                  )
              }
            }
            q.status = c.decision === "approve" ? "approved" : c.decision === "changes" ? "changes" : "rejected"
            q.response = c.reason
            q.decidedBy = v.name
            q.updatedAt = new Date().toISOString()
            if (q.status !== "changes") r.invitations = r.invitations.filter((i) => i.requestId !== q.id)
            if (q.email)
              mail.push({
                id: randomUUID(),
                to: q.membershipSource === "invite" && q.accepted ? q.targetEmail || q.email : q.email,
                subject: `Aggiornamento richiesta — ${r.profile.name}`,
                text: [
                  `La richiesta per ${r.profile.name} è stata ${STATUS_IT[q.status]}.`,
                  "Accedi alla dashboard per leggere la risposta di PoliNetwork.",
                ].join("\n"),
                action: { label: "Apri la richiesta", url: `${dashboardUrl}/dashboard/associations/${r.id}` },
              })
            event(r, v, `Request ${q.status}`, c.reason, q.id)
          } else if (c.action === "status") {
            operator(v)
            if (!r.registered) fail("BAD_REQUEST", "Review registration first")
            r.status = c.status
            if (c.hide || c.status === "archived") {
              r.published = null
            }
            if (c.status === "archived") {
              for (const member of r.members) member.active = false
              closePendingRepresentation(r, "Associazione archiviata", () => true)
              r.invitations = []
            }
            event(r, v, `Association ${c.status}`, c.reason)
          } else if (c.action === "unpublish") {
            operator(v)
            r.published = null
            event(r, v, "Profile unpublished", c.reason)
          } else if (c.action === "note") {
            operator(v)
            r.notes = c.note
            event(r, v, "Internal note updated")
          } else if (c.action === "leave") {
            leaveAssociation(r, v, c.reason)
          } else if (c.action === "revoke") {
            operator(v)
            const member = r.members.find((m) => m.sub === c.sub && m.active)
            if (!member) fail("NOT_FOUND", "Active representative not found")
            member.active = false
            endRepresentation(r, member.sub)
            event(r, v, "Representative revoked", c.reason)
          } else if (c.action === "contacts") {
            // As `save`, and only while the association is active: never a suspended, archived or deleted one.
            if (!r.registered || r.status !== "active" || !writable(r, v))
              fail("FORBIDDEN", "You cannot edit this association")
            if (new Set(c.contacts.map((x) => x.id)).size !== c.contacts.length)
              fail("BAD_REQUEST", "List each contact once")
            const shown = inWorkingOrder(r, c.contacts.filter(isPublicContact))
            const hidden = c.contacts.filter((x) => !isPublicContact(x))
            if (shown.length > MAX_PUBLIC_CONTACTS)
              fail("BAD_REQUEST", `An association can have at most ${MAX_PUBLIC_CONTACTS} public contacts`)
            // With the copies kept until the proposal is approved: withdrawn, they are back in the list.
            const saved = [...hidden, ...awaitingPublication(r, shown)]
            if (saved.length > MAX_OTHER_CONTACTS)
              fail("BAD_REQUEST", `An association can have at most ${MAX_OTHER_CONTACTS} non-public contacts`)
            const before = allContacts(r)
            // A link must be to an active representative when it is made: one that went stale may stay as it is.
            for (const x of c.contacts) {
              const previous = before.find((p) => p.id === x.id)
              if (x.linkedSub && x.linkedSub !== previous?.linkedSub && !memberOf(r, x.linkedSub))
                fail("BAD_REQUEST", "Contact linked to someone who doesn't represent the association")
            }
            const proposal = workingProposal(r.requests)
            const working = workingProfile(r)
            let requestId: string | undefined
            if (!isDeepStrictEqual(working.contacts, shown)) {
              // Public contacts go into the working profile, exactly as `save` writes it.
              if (proposal?.status === "submitted") fail("CONFLICT", "Withdraw the submitted request before editing")
              if (proposal) {
                proposal.profile = { ...working, contacts: shown }
                proposal.updatedAt = new Date().toISOString()
                requestId = proposal.id
              } else {
                const q = request(v, "content", "Aggiornamento dei contatti pubblici.", {
                  ...r.profile,
                  contacts: shown,
                })
                r.requests.push(q)
                requestId = q.id
              }
            }
            unchanged = !requestId && isDeepStrictEqual(r.contacts, saved)
            if (!unchanged) {
              r.contacts = saved
              // Labels and visibility only: never names, phone numbers or addresses.
              event(r, v, "contacts.saved", JSON.stringify(describeContactChanges(before, c.contacts)), requestId)
            }
          } else if (c.action === "collaboration") {
            if (!r.registered || r.status !== "active" || !activeMember(r, v))
              fail("FORBIDDEN", "You cannot edit this association")
            if (c.contactId && !knownContacts(r).some((x) => x.id === c.contactId))
              fail("BAD_REQUEST", "Choose one of the association's contacts")
            unchanged = r.collaboration.open === c.open && r.collaboration.contactId === c.contactId
            if (!unchanged) {
              const opened = c.open ? "Open to collaborations" : "Closed to collaborations"
              event(r, v, r.collaboration.open === c.open ? "Collaboration contact changed" : opened)
              r.collaboration = { open: c.open, contactId: c.contactId, updatedAt: new Date().toISOString() }
            }
          } else if (c.action === "publish") {
            operator(v)
            if (!r.registered) fail("BAD_REQUEST", "Register the association first")
            // As when approving a proposed profile.
            if (r.status === "archived" || r.status === "suspended")
              fail("CONFLICT", "Reactivate the association before approving changes")
            const profile = completeProfile(c.profile, r)
            checkLogo(profile, r)
            checkProfileCourses(profile, courses, r.published)
            validatePublication(profile)
            r.profile = profile
            r.published = profile
            dropReplacedContacts(r)
            event(r, v, "Profile published by PoliNetwork", c.note)
          } else if (c.action === "role") {
            operator(v)
            if (r.status === "archived") fail("CONFLICT", "Reactivate the association first")
            const member = memberOf(r, c.sub)
            if (!member) fail("NOT_FOUND", "Active representative not found")
            if (member.role === c.role) fail("CONFLICT", "The representative already has this role")
            if (
              member.role === "responsible" &&
              !r.members.some((m) => m.active && m.role === "responsible" && m.sub !== member.sub)
            )
              fail("CONFLICT", "Name another responsible first")
            const was = member.role
            member.role = c.role
            closePendingRepresentation(
              r,
              "Ruolo cambiato da PoliNetwork",
              (q) => q.kind === "membership" && q.targetSub === member.sub && !q.remove
            )
            if (was === "responsible")
              closePendingRepresentation(
                r,
                "Responsabile sostituito",
                (q) => q.kind === "membership" && q.by === member.sub && !q.staffProposal
              )
            event(r, v, "Representative role changed", `${member.name}: ${roleName(c.role)}. ${c.reason}`)
          } else if (c.action === "add") {
            const account = added
            if (!account) fail("NOT_FOUND", "No account uses this address: send an invitation instead")
            if (!r.registered) fail("BAD_REQUEST", "Register the association first")
            if (r.status === "archived") fail("CONFLICT", "Reactivate the association first")
            if (memberOf(r, account.sub)) fail("CONFLICT", "This account already represents the association")
            const former = r.members.find((m) => m.sub === account.sub)
            if (former) {
              former.active = true
              former.role = c.role
              former.name = account.name
            } else r.members.push({ sub: account.sub, name: account.name, role: c.role, active: true })
            // Their request or invitation closes, an invitation to this address too if not yet accepted.
            const address = c.email.trim().toLowerCase()
            closePendingRepresentation(
              r,
              "Referente aggiunto da PoliNetwork",
              (q) =>
                (q.targetSub === account.sub && (q.kind === "access" || q.membershipSource === "invite")) ||
                (q.membershipSource === "invite" && !q.accepted && q.email.trim().toLowerCase() === address)
            )
            // Counted once added: the request or invitation of theirs it closes frees its place.
            if (representatives(r) > MAX_REPRESENTATIVES)
              fail(
                "CONFLICT",
                `An association can have at most ${MAX_REPRESENTATIVES} representatives. Remove one first.`
              )
            if (account.email)
              mail.push({
                id: randomUUID(),
                to: account.email,
                subject: `Ora rappresenti ${r.profile.name}`,
                text: [
                  `PoliNetwork ti ha aggiunto come ${roleName(c.role)} di ${r.profile.name}.`,
                  "Puoi già gestire l’associazione dal portale con questo account.",
                ].join("\n"),
                action: { label: "Apri l’associazione", url: `${dashboardUrl}/dashboard/associations/${r.id}` },
                recipient: { associationId: r.id, sub: account.sub },
              })
            // Not the address: the history is every representative's to read.
            event(r, v, "Representative added by PoliNetwork", `${account.name}: ${roleName(c.role)}. ${c.reason}`)
          } else if (c.action === "handoverStart") {
            if (!r.registered || !activeMember(r, v) || activeMember(r, v)?.role !== "responsible")
              fail("FORBIDDEN", "Only an active responsible can start a handover")
            if (r.status !== "active") fail("CONFLICT", "Reactivate the association before starting a handover")
            if (r.handover) fail("CONFLICT", "A handover is already in progress")
            r.handover = {
              id: randomUUID(),
              outgoingSub: v.sub,
              startedAt: new Date().toISOString(),
              contactsConfirmedAt: null,
              openItemsReviewedAt: null,
            }
            event(r, v, "handover.started")
          } else if (
            c.action === "handoverConfirm" ||
            c.action === "handoverComplete" ||
            c.action === "handoverCancel"
          ) {
            const h = r.handover
            if (!h) fail("CONFLICT", "No handover is in progress")
            // By role, as backend#281 states it: the outgoing responsible, even one who also approves for the
            // Direttivo, cancels their own handover without a reason; another operator closes it with one.
            const outgoing = h.outgoingSub === v.sub && !!activeMember(r, v)
            if (c.action === "handoverCancel" && !outgoing && v.operator) {
              if (!c.reason.trim()) fail("BAD_REQUEST", "Give a reason for closing the handover")
              r.handover = null
              event(r, v, "handover.cancelled", JSON.stringify({ byOperator: true, reason: c.reason.trim() }))
            } else if (!outgoing) fail("FORBIDDEN", "Only the outgoing responsible can continue the handover")
            else if (c.action === "handoverCancel") {
              r.handover = null
              event(r, v, "handover.cancelled", JSON.stringify({ byOperator: false }))
            } else if (c.action === "handoverConfirm") {
              // Neither step depends on the association's status (only starting does): `openItems` is always allowed.
              if (c.step === "contacts") {
                const personal = personalContacts(contactCopies(r), h.outgoingSub)
                const refused = contactsRefusal(personal, hasStaleContacts(r, h), c.contactIds)
                if (refused) fail("CONFLICT", refused)
                h.contactsConfirmedAt = new Date().toISOString()
              } else h.openItemsReviewedAt = new Date().toISOString()
              event(r, v, "handover.confirmed", JSON.stringify({ step: c.step }))
            } else {
              const refused = completeRefusal(h, r.members, hasStaleContacts(r, h))
              if (refused) fail("CONFLICT", refused)
              r.handover = null
              event(r, v, "handover.completed", JSON.stringify({ leave: c.leave }))
              // Exactly `leave`, in the same change: their pending requests close, their contacts go stale.
              if (c.leave) leaveAssociation(r, v, "Passaggio di consegne completato")
              // `association-update` to the other active responsibles.
              for (const { sub, email } of recipients)
                if (email && sub !== v.sub && isActiveResponsible(r, sub))
                  mail.push({
                    id: randomUUID(),
                    to: email,
                    subject: `${r.profile.name}: passaggio di consegne completato`,
                    text: `${v.name} ha completato il passaggio di consegne.`,
                    action: { label: "Apri l’associazione", url: `${dashboardUrl}/dashboard/associations/${r.id}` },
                    recipient: { associationId: r.id, sub },
                  })
            }
          } else if (c.action === "delete") {
            operator(v)
            retire(r, "Associazione eliminata", c.reason)
            event(r, v, "Association deleted", c.reason)
          } else if (c.action === "restore") {
            operator(v)
            if (!r.deletedAt) fail("CONFLICT", "The association is not deleted")
            if (r.mergedInto) fail("CONFLICT", "A merged association cannot be restored")
            unretire(r)
            event(r, v, "Association restored", c.reason)
          }
          closeApplicantProfile(r, v, "Registrazione chiusa senza approvazione")
          settleHandover(r, v)
          // After any command: one that removes a contact, approves, rejects or withdraws a proposal, or publishes.
          dropRemovedCollaborationContact(r)
          remember(r, { key, fingerprint: digest, id: r.id })
          if (!unchanged) r.revision++
          return { id: r.id, replayed: false }
        },
        {
          actor: v.sub,
          requester: requesting ? v.sub : undefined,
          recipient: c.action === "invite" ? c.email : undefined,
        }
      )
    },
    async invitation(token: string) {
      const r = await store.byInvitation(hash(token))
      const i = r?.invitations.find((i) => i.hash === hash(token) && i.expiresAt > new Date().toISOString())
      const q = r?.requests.find((q) => q.id === i?.requestId)
      if (!r || !i || !q || !["submitted", "changes"].includes(q.status) || r.status !== "active")
        fail("NOT_FOUND", "Invitation expired or revoked")
      return { associationName: r.profile.name, role: q.role, expiresAt: i.expiresAt }
    },
    async accept(v: Viewer, token: string) {
      const digest = hash(token)
      const r = await store.byInvitation(digest)
      if (!r) fail("NOT_FOUND", "Invitation expired or revoked")
      const invitation = r.invitations.find((i) => i.hash === digest)
      const request = r.requests.find((q) => q.id === invitation?.requestId)
      const address = v.email?.toLowerCase()
      const account =
        address && request && !request.staffProposal && request.email.toLowerCase() === address
          ? await findAccount(address).catch((error) => {
              console.error(error)
              if (error instanceof TRPCError && ["CONFLICT", "SERVICE_UNAVAILABLE"].includes(error.code)) return null
              throw error
            })
          : null
      return store.change(
        r.id,
        (r) => {
          const i = r.invitations.find((i) => i.hash === digest)
          const q = r.requests.find((q) => q.id === i?.requestId)
          // As the backend: a retry by the account that accepted it answers the same, changing nothing.
          const accepted = r.acceptedInvitations?.find(
            (a) => a.hash === digest && a.expiresAt > new Date().toISOString()
          )
          if (!i && accepted?.sub === v.sub) return { id: r.id }
          if (
            !i ||
            !q ||
            i.expiresAt <= new Date().toISOString() ||
            !["submitted", "changes"].includes(q.status) ||
            r.status !== "active"
          )
            fail("NOT_FOUND", "Invitation expired or revoked")
          if (memberOf(r, v.sub)) fail("CONFLICT", "You already represent this association")
          if (hasOpenRepresentationRequest(r, v.sub))
            fail("CONFLICT", "You already have an open representation request")
          q.targetSub = v.sub
          q.targetName = v.name
          q.accepted = true
          q.updatedAt = new Date().toISOString()
          r.invitations = r.invitations.filter((candidate) => candidate !== i)
          const now = new Date().toISOString()
          r.acceptedInvitations = [
            ...(r.acceptedInvitations ?? []).filter((a) => a.expiresAt > now),
            { ...i, sub: v.sub },
          ]
          r.revision++
          q.targetEmail = v.email ?? ""
          q.requesterIdentity = v.identity
          const automatic =
            account?.sub === v.sub &&
            q.email.toLowerCase() === address &&
            q.status === "submitted" &&
            !q.staffProposal &&
            isActiveResponsible(r, q.by) &&
            r.members.filter((m) => m.active).length < MAX_REPRESENTATIVES
          if (automatic) {
            activateRepresentation(r, q, v.sub, v.name)
            q.status = "approved"
            q.response = "Hai accettato l’invito con l’account atteso. Ora hai accesso all’associazione."
            q.decidedBy = q.byName
            q.activatedByInvite = true
          }
          event(
            r,
            v,
            automatic ? "Invitation accepted; access activated" : "Invitation accepted; awaiting PoliNetwork",
            "",
            q.id
          )
          return { id: r.id }
        },
        { actor: v.sub }
      )
    },
  }
}
