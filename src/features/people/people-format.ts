import type { StatusTone } from "@/components/primitives"
import { formatDate } from "@/lib/format"

import {
  type AccountStatus,
  type Assignment,
  type CampusId,
  type CourseOption,
  type CourseLevel,
  type Invite,
  type PersonLike,
  type PersonRecord,
  type PersonRow,
  REPRESENTATIVE_LABELS,
  SCHOOLS,
  TEAMS,
  type TeamId,
  type Telegram,
} from "./types"

export function personName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`
}

/**
 * The assignments in force, as the backend counts them: not ended. An ending Auth hasn't confirmed yet already counts
 * as ended; `openAssignments` keeps it on screen.
 */
export function currentAssignments(person: Pick<PersonLike, "assignments">) {
  return person.assignments.filter((assignment) => assignment.endedOn === null)
}

export function currentAdmin(person: Pick<PersonLike, "assignments">) {
  return currentAssignments(person).find((assignment) => assignment.kind === "admin") ?? null
}

export function currentCapo(person: Pick<PersonLike, "assignments">) {
  return currentAssignments(person).find((assignment) => assignment.kind === "capo") ?? null
}

/** Current team assignments: `team` and `teamRole` are always set on them. */
export function currentTeams(person: Pick<PersonLike, "assignments">) {
  return currentAssignments(person).filter(
    (assignment): assignment is TeamAssignment => assignment.kind === "team" && assignment.team !== null
  )
}

export type TeamAssignment = Assignment & { kind: "team"; team: TeamId; teamRole: "member" | "lead" }

export function isTeamAssignment(assignment: Assignment): assignment is TeamAssignment {
  return assignment.kind === "team" && assignment.team !== null && assignment.teamRole !== null
}

/** What a record's Roles card shows: the current assignments, and the changes still waiting for or refused by Auth. */
export function openAssignments(person: Pick<PersonLike, "assignments">) {
  const refused = new Set(openRefusals(person))
  return person.assignments.filter(
    (assignment) => assignment.endedOn === null || assignment.status === "sent" || refused.has(assignment)
  )
}

/** No current role: the record stays for history and shows muted. */
export function hasNoRoles(person: Pick<PersonLike, "assignments">) {
  return currentAssignments(person).length === 0
}

/** What an assignment is about, for grouping its history: "admin", "capo" or "team:it". */
export function conceptOf(assignment: Assignment) {
  return assignment.kind === "team" ? `team:${assignment.team}` : assignment.kind
}

/**
 * Refusals someone has to act on: Auth refused a start (the assignment ended) and nobody has assigned it again, or it
 * refused an end (the role is still held).
 */
export function openRefusals(person: Pick<PersonLike, "assignments">) {
  const current = new Set(currentAssignments(person).map(conceptOf))
  return person.assignments.filter(
    (assignment) =>
      assignment.status === "refused" &&
      (assignment.endedOn === null || (assignment.change === "start" && !current.has(conceptOf(assignment))))
  )
}

export function teamName(team: TeamId) {
  return TEAMS[team].name
}

/** "Admin", "Capo Admin · Informatica", "IT · Lead", "HR". */
export function assignmentLabel(
  assignment: Pick<Assignment, "kind" | "team" | "teamRole"> & Partial<Pick<Assignment, "capoScope">>
) {
  if (assignment.kind === "admin") return "Admin"
  if (assignment.kind === "capo") return assignment.capoScope ? `Capo Admin · ${assignment.capoScope}` : "Capo Admin"
  if (!assignment.team) return "Team"
  return assignment.teamRole === "lead" ? `${teamName(assignment.team)} · Lead` : teamName(assignment.team)
}

const ROLE_ORDER = { admin: 0, capo: 1, team: 2 }

/** Roles as labels, admin first, then Capo Admin, then teams. */
export function sortedRoleLabels(roles: readonly Parameters<typeof assignmentLabel>[0][]) {
  return roles.toSorted((a, b) => ROLE_ORDER[a.kind] - ROLE_ORDER[b.kind]).map(assignmentLabel)
}

/** The current roles as labels, admin first. */
export function roleLabels(person: Pick<PersonLike, "assignments">) {
  return sortedRoleLabels(currentAssignments(person))
}

type Tone = { label: string; tone: StatusTone }

/**
 * Where an assignment stands with PoliNetwork Auth. `applied` needs no badge on a current assignment, so callers may
 * skip it; the rest always show.
 */
export function assignmentState(assignment: Pick<Assignment, "status" | "change">): Tone {
  switch (assignment.status) {
    case "pending":
      return { label: "Pending until linked", tone: "neutral" }
    case "sent":
      return { label: assignment.change === "end" ? "Ending · waiting for Auth" : "Waiting for Auth", tone: "brand" }
    case "needs_approval":
      return { label: "Waiting for HR’s approval", tone: "warning" }
    case "refused":
      return { label: "Refused by Auth", tone: "danger" }
    case "applied":
      return { label: "Applied", tone: "success" }
  }
}

/**
 * A role ended while it waited for HR's approval: Auth never held it, so its end is People's alone. The backend keeps
 * it `refused` (with why it waited), but Auth refused nothing, so it gets no "Refused by Auth" badge.
 */
export function endedBeforeApproval(assignment: Pick<Assignment, "status" | "change" | "endedOn">) {
  return assignment.status === "refused" && assignment.change === "end" && assignment.endedOn !== null
}

/** Whether a role change on this record waits for Auth: the backend refuses another one until Auth answers. */
export function waitingForAuth(person: Pick<PersonLike, "assignments" | "account">) {
  return person.account.status === "linked" && person.assignments.some((assignment) => assignment.status === "sent")
}

/** "6 Oct 2026" for an ISO date (`YYYY-MM-DD`) or timestamp. */
export function formatDay(value: string) {
  return formatDate(new Date(value.length === 10 ? `${value}T12:00:00Z` : value))
}

/**
 * Today in Europe/Rome as an ISO date, the calendar the backend checks start dates against ("in the future" is later
 * than this): date inputs and the roles Add person starts with use it.
 */
export function todayIso() {
  return romeDay(new Date())
}

/** The Europe/Rome calendar day of an instant, as an ISO date: `2025-08-31T23:30Z` is `2025-09-01`. */
export function romeDay(instant: Date | string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(instant))
}

export function isExpired(date: string) {
  return date < todayIso()
}

export const ACCOUNT_STATUS = {
  none: { label: "Not linked", tone: "neutral" },
  invite: { label: "Invite sent", tone: "brand" },
  linked: { label: "Linked", tone: "success" },
} satisfies Record<AccountStatus, Tone>

/**
 * The account badge of a list row: as `ACCOUNT_STATUS`, but an invite whose email failed, and an expired one (the
 * record then counts as Not linked), say so, since both are sent again.
 */
export function accountState(account: PersonRow["account"], invite: Pick<Invite, "status"> | undefined): Tone {
  if (account.status === "invite" && account.mail.status === "failed")
    return { label: "Invite email failed", tone: "danger" }
  if (account.status === "none" && invite?.status === "expired") return { label: "Invite expired", tone: "warning" }
  return ACCOUNT_STATUS[account.status]
}

export const LINK_METHOD = {
  invite: "Email invite",
  manual: "Linked by hand",
  auth: "Role given in PoliNetwork Auth",
} as const

/**
 * Who did something, from the account ID the backend records: the name of the person linked to it when the page has
 * the records, otherwise the ID itself. `auth` and `system` are the backend's own actors.
 */
export function actorName(actor: string, people: readonly Pick<PersonRow, "firstName" | "lastName" | "account">[]) {
  if (actor === "auth") return "PoliNetwork Auth"
  if (actor === "system") return "System"
  const person = people.find((candidate) => candidate.account.status === "linked" && candidate.account.sub === actor)
  return person ? personName(person) : actor
}

/**
 * Where a linked Telegram account opens: its `t.me` page, or, without a username, the chat by ID, which Telegram's
 * apps understand.
 */
export function telegramUrl(telegram: NonNullable<Telegram>) {
  return telegram.username ? `https://t.me/${telegram.username}` : `tg://user?id=${telegram.id}`
}

/** `@username`, or the ID when the account has no username. */
export function telegramLabel(telegram: NonNullable<Telegram>) {
  return telegram.username ? `@${telegram.username}` : `ID ${telegram.id}`
}

/** What a search matches a linked Telegram account on: its username and ID. */
export function telegramSearchText(telegram: Telegram) {
  return telegram ? `${telegram.username ?? ""} ${telegram.id}` : ""
}

export function whatsappUrl(phone: string) {
  return `https://wa.me/${phone.replace(/\D/g, "")}`
}

/** Campus labels in the dashboard's English; the contract's `CAMPUSES` are the backend's Italian ones. */
export const CAMPUS_LABEL = {
  leonardo: "Leonardo",
  bovisa: "Bovisa",
  lecco: "Lecco",
  cremona: "Cremona",
  mantova: "Mantova",
  piacenza: "Piacenza",
  external: "External",
} satisfies Record<CampusId, string>

export const COURSE_LEVEL = {
  bachelor: "Bachelor's",
  master: "Master's",
  "single-cycle": "Single-cycle",
} satisfies Record<CourseLevel, string>

/**
 * "Bachelor's · 3I · DM 270 · 358": what tells two courses with similar names apart, such as one degree under the
 * current and the older regulation.
 */
export function courseDetail(course: CourseOption) {
  return `${COURSE_LEVEL[course.level]} · ${SCHOOLS[course.school].short} · DM ${course.regulation} · ${course.code}`
}

/**
 * A representative's seats as readable lines: "CCS · Ingegneria Informatica", "School · 3I", "Senate",
 * "Board (CdA)", "Other · Comitato Sportivo". A CCS or school seat is the person's own course's.
 */
export function representativeSeats(
  person: Pick<PersonRecord, "course" | "representativeRoles" | "representativeOther">
) {
  return person.representativeRoles.map((role) => {
    if (role === "ccs" && person.course) return `${REPRESENTATIVE_LABELS.ccs} · ${person.course.name}`
    if (role === "school" && person.course)
      return `${REPRESENTATIVE_LABELS.school} · ${SCHOOLS[person.course.school].short}`
    if (role === "other" && person.representativeOther)
      return `${REPRESENTATIVE_LABELS.other} · ${person.representativeOther}`
    return REPRESENTATIVE_LABELS[role]
  })
}

/** The lists' Telegram filter, as the backend's `listFilterSchema`. */
export type TelegramFilter = "linked" | "not_linked"

/**
 * Whether the record shows a Telegram account linked in PoliNetwork Auth. Not linked includes records without an account,
 * and accounts whose roles Auth hasn't applied yet, whose Telegram People can't read (as the backend's filter).
 */
export const TELEGRAM_TEST = {
  linked: (person) => person.telegram !== null,
  not_linked: (person) => person.telegram === null,
} satisfies Record<TelegramFilter, (person: Pick<PersonRow, "telegram">) => boolean>

export const TELEGRAM_FILTER_LABEL = {
  linked: "Linked",
  not_linked: "Not linked",
} satisfies Record<TelegramFilter, string>

/**
 * Whether the backend sent member numbers: it leaves `socioNumber` out of every row when it couldn't read the register,
 * and the Socio column is then left out rather than showing everyone as no socio.
 */
export function hasSocioNumbers(rows: readonly PersonRow[]) {
  return rows.some((row) => row.socioNumber !== undefined)
}

/**
 * Whether a list row looks like one `persons.delete` accepts: not linked, every role still pending, none given in
 * PoliNetwork Auth. Rows don't carry the record's history, so the delete dialog's dry run has the last word.
 */
export function mayBeDeleted(person: Pick<PersonRow, "account" | "assignments">) {
  return (
    person.account.status !== "linked" &&
    person.assignments.every((assignment) => assignment.status === "pending" && assignment.assignedBy !== "auth")
  )
}

/** Accent-, case- and space-insensitive, as the backend compares names for likely duplicates. */
export function foldName(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
}

export type DuplicateHint = "name" | "email" | "auth"

export const DUPLICATE_HINT = {
  name: "Same name",
  email: "Same contact email",
  auth: "Created by PoliNetwork Auth",
} satisfies Record<DuplicateHint, string>

/**
 * Why `other` may be a duplicate of `person`: the same name or contact email, or, for a record not linked yet, a record
 * People created on its own for a role given by hand in PoliNetwork Auth (linked `auth`), which HR may have made a
 * record for too. A linked record can't be merged with another linked one, so it isn't offered every automatic record.
 */
export function duplicateHints(
  person: Pick<PersonRow, "firstName" | "lastName" | "contactEmail" | "account">,
  other: Pick<PersonRow, "firstName" | "lastName" | "contactEmail" | "account">
): DuplicateHint[] {
  const hints: DuplicateHint[] = []
  if (foldName(personName(person)) === foldName(personName(other))) hints.push("name")
  if (person.contactEmail && other.contactEmail?.toLowerCase() === person.contactEmail.toLowerCase())
    hints.push("email")
  if (person.account.status !== "linked" && other.account.status === "linked" && other.account.method === "auth")
    hints.push("auth")
  return hints
}
