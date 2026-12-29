import type {
  PeopleAccountMatch,
  PeopleAdminSummary,
  PeopleAssignment,
  PeopleCapoArea,
  PeopleCapoSummary,
  PeopleDeletedPerson,
  PeopleDeletion,
  PeopleIdentity,
  PeopleInvite,
  PeopleMergeResult,
  PeopleMyArea,
  PeopleMyIdentity,
  PeopleMyRoles,
  PeoplePersonDetail,
  PeoplePersonRecord,
  PeoplePersonRow,
  PeopleReason as BackendPeopleReason,
  PeopleTeamId,
  PeopleTeamSummary,
  PeopleTelegram,
  PeopleVolunteer,
} from "@polinetwork/backend"

import type { ApiInput, ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

/**
 * The `people.*` procedures' types (docs/people/contract.md), from `@polinetwork/backend`'s `AppRouter`. Agent mode
 * answers from `people.fake.server.ts`, typed by the same types.
 *
 * A person is a record with a name and contacts; their roles are assignments (Group Admin, Capo Admin, member or Lead
 * of a team). While the record isn't linked to a sign-in account they wait as `pending`; once linked, PoliNetwork Auth
 * holds them as RBAC roles and has the last word.
 *
 * A record's profile (course, campus, other associations, representative seats) is filled from the admin census; the
 * course comes from the backend's list of Politecnico courses (`courses.list`).
 *
 * A record's linked account (`identity`) and, for viewers with `soci:read`, the socio record found through it
 * (`PersonDetail["socio"]`) are joined at read time from PoliNetwork Auth and the Libro Soci: People stores neither.
 * The census is not part of it: its page is an unconnected mockup (`mockup-data.ts`).
 *
 * The runtime lists below are the backend's unions written out for the UI to iterate; `everyMember` and
 * `Record<…, …>` fail to compile when the backend changes them.
 */

type People = ApiOutput["people"]

/**
 * The teams People knows. A team can only be assigned once PoliNetwork Auth binds a role to it
 * (`team:<id>:member` / `team:<id>:lead`); see `TeamSummary.assignable`.
 */
export type TeamId = PeopleTeamId
export const TEAM_IDS = everyMember<TeamId>()(["it", "hr", "design", "events"])

/** Group Admin, Capo Admin, or member or Lead of a team. */
export type Assignment = PeopleAssignment
export type AssignmentKind = Assignment["kind"]
export type TeamRole = NonNullable<Assignment["teamRole"]>
export const TEAM_ROLES = everyMember<TeamRole>()(["member", "lead"])
/**
 * Where an assignment stands with PoliNetwork Auth:
 * - `pending`: the record is not linked to a login account, so Auth knows nothing of it yet;
 * - `sent`: the change was sent to Auth, which has not confirmed it yet;
 * - `needs_approval`: a role that waited for the account to be linked, which whoever gave it can no longer give
 *   (or Auth refused at linking): it stays current, but Auth doesn't hold it until someone who may approves it;
 * - `applied`: Auth holds it (or, for an ending, no longer holds it);
 * - `refused`: Auth refused the change; `refusal` says why.
 */
export type AssignmentStatus = Assignment["status"]
export const ASSIGNMENT_STATUSES = everyMember<AssignmentStatus>()([
  "pending",
  "sent",
  "needs_approval",
  "applied",
  "refused",
])
export type TeamFields = Assignment["fields"]

export type PersonRow = PeoplePersonRow
export type PersonRecord = PeoplePersonRecord
/** `persons.get`: a record, with the account it is linked to and, for viewers with `soci:read`, the socio record. */
export type PersonDetail = PeoplePersonDetail
export type Deletion = PeopleDeletion
export type Activity = PersonRecord["activity"][number]
/** The PoliNetwork Auth account linked to a record. */
export type Identity = PeopleIdentity
/** The Telegram account a person linked to their PoliNetwork Auth account, through Telegram's own sign-in. */
export type Telegram = PeopleTelegram
/** The People record of a socio, on their page in Soci (`soci.members.get`). Only for viewers with `people:read`. */
export type Volunteer = PeopleVolunteer
export type Account = PersonRow["account"]
export type AccountStatus = Account["status"]
export const ACCOUNT_STATUSES = everyMember<AccountStatus>()(["none", "invite", "linked"])
/** Where an invite's email stands (PoliNetworkOrg/backend#169). */
export type InviteMail = Extract<Account, { status: "invite" }>["mail"]
export type InviteMailStatus = InviteMail["status"]
/** A person's record, or one row of a list: both carry the assignments. */
export type PersonLike = Pick<PersonRow, "id" | "firstName" | "lastName" | "assignments" | "account">
export type PersonRef = NonNullable<Assignment["capoOfReference"]>

/** A Politecnico degree course, from the official manifesti. `code` is Polimi's own course code (`k_corso_la`). */
export type Course = People["courses"]["list"][number]
/** What a course picker shows, as every list of Politecnico's courses has it. */
export type CourseOption = Omit<Course, "languages">
export type CourseLevel = Course["level"]
export const COURSE_LEVELS = everyMember<CourseLevel>()(["bachelor", "master", "single-cycle"])

/** Where a person studies or works from. `external`: not a Politecnico student (UI label "Esterno"/"External"). */
export type CampusId = NonNullable<PersonRow["campus"]>
export const CAMPUSES = {
  leonardo: "Leonardo",
  bovisa: "Bovisa",
  lecco: "Lecco",
  cremona: "Cremona",
  mantova: "Mantova",
  piacenza: "Piacenza",
  external: "Esterno",
} satisfies Record<CampusId, string>
export const CAMPUS_IDS = everyMember<CampusId>()([
  "leonardo",
  "bovisa",
  "lecco",
  "cremona",
  "mantova",
  "piacenza",
  "external",
])

/** Politecnico's four schools. Every course belongs to exactly one (the one its official manifesto page names). */
export type SchoolId = Course["school"]
export const SCHOOLS = {
  auic: { short: "AUIC", name: "Architettura Urbanistica Ingegneria delle Costruzioni" },
  icat: { short: "ICAT", name: "Ingegneria Civile, Ambientale e Territoriale" },
  "3i": { short: "3I", name: "Ingegneria Industriale e dell'Informazione" },
  design: { short: "Design", name: "Design" },
} satisfies Record<SchoolId, { short: string; name: string }>
export const SCHOOL_IDS = everyMember<SchoolId>()(["auic", "icat", "3i", "design"])

/**
 * Student representative seats. Which CCS and which school are never stored: a CCS seat is on the council of the
 * person's own course, a school seat (including Giunta di Scuola) is in their course's school.
 */
export type RepresentativeRole = PersonRecord["representativeRoles"][number]
export const REPRESENTATIVE_ROLES = everyMember<RepresentativeRole>()(["ccs", "school", "senate", "board", "other"])
/** The representative seats in English, keeping the Italian acronyms recognisable. */
export const REPRESENTATIVE_LABELS = {
  ccs: "CCS",
  school: "School",
  senate: "Senate",
  board: "Board (CdA)",
  other: "Other",
} satisfies Record<RepresentativeRole, string>
/** A CCS or school seat is on the council of the person's own course, or in its school. */
export const SEATS_NEEDING_COURSE: readonly RepresentativeRole[] = ["ccs", "school"]

/**
 * Why a People call failed, in `error.data.reason` (PoliNetworkOrg/backend#168) next to a message that says what
 * happened and what to do. The dashboard and the MCP map the code to their own copy; the message is the backend's
 * default wording.
 */
export type PeopleReason = BackendPeopleReason
export const PEOPLE_REASONS = everyMember<PeopleReason>()([
  // Invites
  "invite_invalid",
  "invite_expired",
  "invite_used",
  "invite_replaced",
  "invite_revoked",
  "invite_not_open",
  "invite_open",
  "no_contact_email",
  // Linking
  "record_linked",
  "account_linked",
  "record_not_linked",
  "account_not_found",
  "self_link",
  "record_not_flagged",
  // Access
  "missing_permission",
  "not_linked_to_record",
  "not_team_lead",
  "no_readable_teams",
  "not_current_capo",
  // Records
  "person_not_found",
  "id_space_exhausted",
  "course_invalid",
  "course_retired",
  "seat_invalid",
  "team_field_invalid",
  "start_in_future",
  "possible_duplicate",
  // Assignments
  "already_admin",
  "not_admin",
  "end_capo_first",
  "admin_first",
  "already_capo",
  "not_capo",
  "capo_invalid",
  "already_in_team",
  "not_in_team",
  "lead_taken",
  // PoliNetwork Auth
  "auth_unavailable",
  "auth_not_configured",
  "auth_changed",
  "auth_pending",
  "auth_refused",
  "role_ambiguous",
  "role_unbound",
  "role_change_forbidden",
  "assignment_not_found",
  "not_awaiting_approval",
  "not_pending",
  "batch_not_found",
  // Deleting and merging records
  "record_was_linked",
  "role_was_sent",
  "mail_sending",
  "records_both_linked",
])

export type AdminSummary = PeopleAdminSummary
export type CapoSummary = PeopleCapoSummary
export type TeamSummary = PeopleTeamSummary
export type TeamCandidate = People["teams"]["candidates"][number]
/**
 * The last invite of a record not linked yet, unless it was withdrawn or replaced: `open` until it expires, then
 * `expired`, so that it can be sent again, or withdrawn to take it off the list.
 */
export type Invite = PeopleInvite
/** A link made in the last 30 days, so a mistake (or a forwarded invite) is easy to spot and undo. */
export type RecentLink = People["linking"]["recent"][number]
/** What the invite landing page shows before the signed-in account confirms. */
export type InvitePreview = People["me"]["invite"]
export type AccountMatch = PeopleAccountMatch
export type CapoArea = PeopleCapoArea
export type MyRoles = PeopleMyRoles
/** What the signed-in account has set up, for My area's checklist, whether or not it has a People record. */
export type MyIdentity = PeopleMyIdentity
/**
 * What the signed-in account chose on My area's setup checklist, kept per account by the backend, whether or not it
 * has a People record. All false and `null` until it chooses anything.
 */
export type MyChecklist = People["me"]["updateChecklist"]
export type MyArea = PeopleMyArea
/**
 * The signed-in account's record, if it is linked to one, with where each current role stands: it tells someone
 * without access yet why (e.g. a role waiting for HR's approval). Open to any signed-in account.
 */
export type MyStatus = People["me"]["status"]

/** What `persons.delete` deleted, or would delete in a dry run. */
export type DeletedPerson = PeopleDeletedPerson
/**
 * What `persons.merge` did, or would do in a dry run. `assignments` lists every assignment of both records as it is
 * after the merge: `kept` stays on `keep`, `moved` came from `remove`, `dropped` was a current duplicate of the
 * assignment that stays.
 */
export type MergeResult = PeopleMergeResult
export type MergedAssignment = MergeResult["assignments"][number]
/** Fields of `removeId` that fill gaps in `keepId` on a merge. */
export type MergeFilledField = MergeResult["filled"][number]

/**
 * One row of a bulk call on people, in input order: `done`, `skipped` for an expected no-op (already an admin, already
 * linked, an invite already open, a likely duplicate), or `failed` when a check refused it, with the reason code and a
 * message that says what to do. `personId` is the record the row is about: the one created, or the existing record a
 * new one looks like; null when there is none (a dry run creates none).
 */
export type PersonBulkRow = People["persons"]["createMany"][number]
export type BulkStatus = PersonBulkRow["status"]
/** The rows, and about how long until the outbox has sent this call's invites. */
export type SentInvites = People["linking"]["sendInvites"]
/**
 * The rows of a bulk role change, and the batch that tells how Auth answers its changes on linked records. `batchId`
 * is null when the call sent no change to Auth (records not linked yet, or a dry run).
 */
export type RoleBatch = People["admins"]["assignMany"]
/** How PoliNetwork Auth answered the role changes of a bulk call. */
export type BatchStatus = People["batches"]["get"]
/** One role change of a batch: `waiting` while Auth hasn't answered it, then `done` or `failed`. */
export type BatchRow = BatchStatus["rows"][number]
/** One row of a bulk call on assignments, in input order. */
export type BulkRow = People["assignments"]["approve"][number]
/** A role waiting for someone who may give it, or one that won't pass when its record is linked. */
export type AssignmentIssue = People["linking"]["approvals"][number]

/** The inputs the backend takes, for checking the dashboard's own input schemas against them. */
export type PeopleInput = ApiInput["people"]

/** The team-specific fields, in display order. */
export type TeamField = { key: string; label: string; kind: "text" | "multi"; mono?: boolean; options?: string[] }

export const TEAMS = {
  it: {
    name: "IT",
    fields: [
      { key: "github", label: "GitHub", kind: "text", mono: true },
      { key: "areas", label: "Areas", kind: "multi", options: ["Frontend", "Backend", "Bot", "Infrastructure"] },
    ],
  },
  hr: {
    name: "HR",
    fields: [
      { key: "focus", label: "Focus", kind: "multi", options: ["Recruiting", "Onboarding", "Census", "Wellbeing"] },
    ],
  },
  design: {
    name: "Design & Marketing",
    fields: [
      {
        key: "tools",
        label: "Tools",
        kind: "multi",
        options: ["Figma", "Illustrator", "Photoshop", "After Effects", "InDesign", "Premiere"],
      },
      { key: "portfolio", label: "Portfolio", kind: "text" },
    ],
  },
  events: {
    name: "Events & Partnerships",
    fields: [
      {
        key: "focus",
        label: "Focus",
        kind: "multi",
        options: ["Partnerships", "Logistics", "Sponsorships", "Communication"],
      },
    ],
  },
} satisfies Record<TeamId, { name: string; fields: TeamField[] }>

/** A team's fields in display order, typed for rendering and forms. */
export function teamFields(team: TeamId): TeamField[] {
  return TEAMS[team].fields
}

/** The new record, and the roles the backend refused to start it with, in its words. */
export type NewPersonResult = { id: string; refused: { role: string; message: string }[] }
