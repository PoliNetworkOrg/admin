import { appointCapo, endCapo, setCapoScope } from "@/features/people/people-appoint.functions"
import {
  adoptRoles,
  approveRoles,
  checkPendingRoles,
  getRoleApprovals,
  getRoleApprovalsCount,
} from "@/features/people/people-approvals.functions"
import { getCapoArea } from "@/features/people/people-capo.functions"
import { deletePerson } from "@/features/people/people-delete.functions"
import {
  acceptPeopleInvite,
  checkPeopleInvite,
  getPeopleInviteOutcome,
} from "@/features/people/people-invite-landing.functions"
import {
  revokePersonInvite,
  revokePersonInvites,
  sendPersonInvite,
  sendPersonInvites,
} from "@/features/people/people-invites.functions"
import { linkPersonAccount, searchPeopleAccounts, unlinkPersonAccount } from "@/features/people/people-link.functions"
import { getMyArea } from "@/features/people/people-self.functions"
import {
  addTeamMember,
  addTeamMembers,
  endTeamMembership,
  getRoleBatch,
  getTeamCandidates,
  getTeams,
  updateTeamFields,
} from "@/features/people/people-teams.functions"
import {
  assignAdmin,
  assignAdmins,
  createPeople,
  createPerson,
  endAdminRole,
  mergePersons,
  setCapoOfReference,
  setPersonNote,
  updatePerson,
} from "@/features/people/people-write.functions"
import {
  getAdminsAndCapos,
  getAssociationSuggestions,
  getCourses,
  getMyPeopleRoles,
  getPendingInvites,
  getPeople,
  getPerson,
  getPersonInput,
  getRecentLinks,
} from "@/features/people/people.functions"
import {
  addTeamMemberInputSchema,
  addTeamMembersInputSchema,
  appointCapoInputSchema,
  assignAdminInputSchema,
  assignAdminsInputSchema,
  assignmentsInputSchema,
  BULK_MAX,
  batchInputSchema,
  capoRefInputSchema,
  createPeopleInputSchema,
  capoScopeInputSchema,
  deletePersonInputSchema,
  endAssignmentInputSchema,
  endTeamInputSchema,
  inviteTokenInputSchema,
  linkAccountInputSchema,
  mergePersonsInputSchema,
  newPersonInputSchema,
  personIdsInputSchema,
  personRefInputSchema,
  searchAccountsInputSchema,
  setNoteInputSchema,
  teamCandidatesInputSchema,
  teamFieldsInputSchema,
  unlinkAccountInputSchema,
  updatePersonInputSchema,
} from "@/features/people/people.validation"
import { TEAM_IDS, TEAMS } from "@/features/people/types"

import { destructive, read, write } from "../operation"

/** Each team's field keys, `[]` for a list of strings, as `fields` takes them. */
const TEAM_FIELD_KEYS = TEAM_IDS.map(
  (team) =>
    `${team}: ${TEAMS[team].fields.map((field) => (field.kind === "multi" ? `${field.key}[]` : field.key)).join(", ")}`
).join("; ")

const ROLES_NOTE = "Pending until the record is linked to an account; then PoliNetwork Auth applies it, or refuses."

const TELEGRAM_NOTE =
  "Telegram can't be set here: telegram ({ id, username }, or null) is the account the person linked in PoliNetwork Auth, shown once the record is linked."

const PROFILE_NOTE =
  "Profile: courseCode (an active course from people.courses.list), campus, otherAssociations (names, spelled as in people.associations.suggest), representativeRoles (ccs and school need a course; other needs representativeOther, the seat's name)."

/**
 * How every bulk operation is run: a dry run first, shown to the user, then the real call for what they confirmed.
 * CLAUDE.md's rule holds: never a destructive action on more than one row without an explicit instruction covering them.
 */
const BULK_NOTE = `Up to ${BULK_MAX} rows; each passes or fails on its own with the single-row checks, and the result has one row per input ({ index, personId, status: done | skipped | failed, reason?, message }). A dry run changes nothing and emails nobody, so it needs no confirmation and may cover every row the user asked about. Always call it with dryRun: true first, show the user its rows (what will be done, and what is skipped or refused and why), and call it again without dryRun only for what they confirmed; a real call that sends or revokes invites needs that confirmation, covering every row.`

const ROLE_BATCH_NOTE =
  "Changes to linked records go to PoliNetwork Auth: rows Auth hasn't answered yet say so, and people.batches.get with the returned batchId (null when nothing went to Auth) shows Auth's answers."

export const peopleOperations = [
  // Records.
  read("people.persons.list", getPeople, {
    guard: "peopleReadMiddleware",
    description: `List every People record (IDs like P-0001) with its account status, linked Telegram, role assignments, course and campus, and with soci:read the member number of the socio found through its account (socioNumber). ${TELEGRAM_NOTE}`,
  }),
  read("people.persons.get", getPerson, {
    guard: "peopleReadMiddleware",
    input: getPersonInput,
    description:
      "One People record by ID (from people.persons.list): contacts, profile (course, campus, other associations, representative seats), note, account and its linked Telegram, assignments, activity. identity is the linked PoliNetwork Auth account (name, email, nameVerified false for a self-declared name, telegram, microsoft365Linked), null when not linked. With soci:read, socio is the Libro Soci entry found through that account's PoliNetwork APS (number, status, admission, this year's fee), null when none: a socio whose account has no PoliNetwork APS linked can't be found.",
  }),
  write("people.persons.create", createPerson, {
    guard: "peopleWriteMiddleware",
    input: newPersonInputSchema,
    description: `Add a People record, starting from today the roles given (Admin, Capo Admin with its scope, teams). The result lists roles refused, in the backend's words. ${ROLES_NOTE} ${PROFILE_NOTE} Omitted profile fields are empty. ${TELEGRAM_NOTE}`,
  }),
  write("people.persons.createMany", createPeople, {
    guard: "peopleWriteMiddleware",
    input: createPeopleInputSchema,
    description: `Add several People records at once, without roles (then people.admins.assignMany, people.teams.addMembers, people.invites.sendMany with the created IDs). A row with the same contact email, or the same first and last name, as an existing record or an earlier row is skipped as possible_duplicate (its personId is the existing record's): list its index in allowDuplicates only when the user confirms it's someone else. In a dry run, created rows have personId null. ${BULK_NOTE} ${PROFILE_NOTE}`,
  }),
  write("people.persons.update", updatePerson, {
    guard: "peopleWriteMiddleware",
    input: updatePersonInputSchema,
    description: `Edit a People record's name, contacts and profile. Read the record first. Always send id, firstName, lastName, contactEmail and phone, even if unchanged (use an empty string for unknown contacts). ${PROFILE_NOTE} Only unchanged optional profile fields may be omitted. ${TELEGRAM_NOTE}`,
  }),
  read("people.courses.list", getCourses, {
    guard: "peopleReadMiddleware",
    description:
      "Every Politecnico degree course (code, name, level, school, regulation, campuses, languages), active or no longer offered, sorted by school, level and name. A degree can appear twice, under the current regulation (96/23) and the older one (270), with different codes. A record's courseCode must be an active one's code.",
  }),
  read("people.associations.suggest", getAssociationSuggestions, {
    guard: "peopleReadMiddleware",
    description:
      "The association names already on records, most used first: reuse their spelling in otherAssociations.",
  }),
  write("people.persons.setNote", setPersonNote, {
    guard: "peopleWriteMiddleware",
    input: setNoteInputSchema,
    description: "Replace a People record's internal note (empty clears it).",
  }),
  destructive("people.persons.delete", deletePerson, {
    guard: "peopleDeleteMiddleware",
    input: deletePersonInputSchema,
    description:
      "Delete one People record for good, with its assignments, HR note, history and open invites (their links stop working); the audit log keeps a summary. Only for a record that never became real: never linked to an account (not now, not before, not created by PoliNetwork Auth) and none of whose roles was ever sent to Auth. people.persons.get's deletion says whether it may go. Anything else is refused (record_was_linked, role_was_sent: end the roles instead, or merge it with people.persons.merge; mail_sending: try again in a minute). Call it with dryRun: true first and show the user what goes; delete for real only when the user named this record, one record per instruction. Admins who had it as Capo Admin of reference are left without one.",
  }),
  destructive("people.persons.merge", mergePersons, {
    guard: "peopleWriteMiddleware",
    input: mergePersonsInputSchema,
    description:
      "Merge two records of the same person: removeId is folded into keepId and is gone. Its assignments move (where both hold the same role, one stays: the one Auth holds, else keepId's, from the earlier start date; the other is dropped), its HR note is appended under a line naming it, its contact and profile fields fill only keepId's empty ones, except other associations, which are combined; its history and link move. removeId's open invites are withdrawn (their links stop working), and so are keepId's when removeId's link moves to it. If only removeId is linked, the link moves (needs people:link too) and keepId's pending roles go to PoliNetwork Auth as the caller. Refused when both are linked to different accounts (records_both_linked: merge the accounts in PoliNetwork Auth first), when either is the caller's own (self_link), or while a role change waits for Auth (auth_pending). Prefer keeping the record HR made over the one created by Auth (createdBy auth). Always call it with dryRun: true first, show the user the preview (assignments with kept, moved or dropped, filled, noteAppended, link, invitesClosed), and merge for real only after they confirmed that pair and direction.",
  }),

  // Admins and Capo Admins.
  read("people.admins.list", getAdminsAndCapos, {
    guard: "peopleReadMiddleware",
    description:
      "Current admins with their Capo Admin of reference, and the Capo Admins with their scope and admins. Each person's telegram is the account they linked in PoliNetwork Auth, or null: find who still has to link it.",
  }),
  write("people.admins.assign", assignAdmin, {
    guard: "peopleWriteMiddleware",
    input: assignAdminInputSchema,
    description: `Make a person an admin from a date, optionally with a Capo Admin of reference (person ID). ${ROLES_NOTE}`,
  }),
  write("people.admins.assignMany", assignAdmins, {
    guard: "peopleWriteMiddleware",
    input: assignAdminsInputSchema,
    description: `Make several people admins from a date, all with the same Capo Admin of reference (person ID) or none. Current admins are skipped. ${ROLES_NOTE} ${ROLE_BATCH_NOTE} ${BULK_NOTE}`,
  }),
  destructive("people.admins.end", endAdminRole, {
    guard: "peopleWriteMiddleware",
    input: endAssignmentInputSchema,
    description:
      "End a person's Admin role with a reason; PoliNetwork Auth revokes it. The history stays on the record.",
  }),
  write("people.admins.setCapoOfReference", setCapoOfReference, {
    guard: "peopleWriteMiddleware",
    input: capoRefInputSchema,
    description: "Set or clear (null) an admin's Capo Admin of reference, by person ID from people.admins.list.",
  }),
  write("people.capos.appoint", appointCapo, {
    guard: "peopleAppointMiddleware",
    input: appointCapoInputSchema,
    description: `Appoint a current admin Capo Admin of a scope (e.g. a school) from a date. ${ROLES_NOTE}`,
  }),
  write("people.capos.setScope", setCapoScope, {
    guard: "peopleAppointMiddleware",
    input: capoScopeInputSchema,
    description: "Change a Capo Admin's scope. People's own data: nothing changes in PoliNetwork Auth.",
  }),
  destructive("people.capos.end", endCapo, {
    guard: "peopleAppointMiddleware",
    input: endAssignmentInputSchema,
    description:
      "End a Capo Admin role with a reason; Auth revokes it. They stay an admin; their admins are left without a Capo Admin of reference.",
  }),

  // Teams.
  read("people.teams.list", getTeams, {
    guard: "peopleTeamReadMiddleware",
    description:
      "Teams with their Lead, members and which roles can be assigned. With people:read every team; a Team Lead gets only the teams they lead.",
  }),
  read("people.teams.candidates", getTeamCandidates, {
    guard: "peopleTeamReadMiddleware",
    input: teamCandidatesInputSchema,
    description: "Names and person IDs of the people who could join a team.",
  }),
  write("people.teams.addMember", addTeamMember, {
    guard: "peopleTeamWriteMiddleware",
    input: addTeamMemberInputSchema,
    description: `Add a person to a team as member or lead (lead needs people:appoint) from a date. ${ROLES_NOTE} Field keys: ${TEAM_FIELD_KEYS}.`,
  }),
  write("people.teams.addMembers", addTeamMembers, {
    guard: "peopleTeamWriteMiddleware",
    input: addTeamMembersInputSchema,
    description: `Add several people to one team from a date, each as member or lead (lead needs people:appoint) with their own fields. Current members are skipped. ${ROLES_NOTE} ${ROLE_BATCH_NOTE} ${BULK_NOTE} Field keys: ${TEAM_FIELD_KEYS}.`,
  }),
  read("people.batches.get", getRoleBatch, {
    guard: "peopleBatchReadMiddleware",
    input: batchInputSchema,
    description:
      "How PoliNetwork Auth answered the role changes of a people.admins.assignMany or people.teams.addMembers call, by its batchId: one row per change, waiting, done or failed with Auth's reason. Only the caller who made it, or people:read with admin:access.",
  }),
  write("people.teams.updateFields", updateTeamFields, {
    guard: "peopleTeamWriteMiddleware",
    input: teamFieldsInputSchema,
    description: `Replace a team member's team-specific fields. Field keys: ${TEAM_FIELD_KEYS}.`,
  }),
  destructive("people.teams.endMembership", endTeamMembership, {
    guard: "peopleTeamWriteMiddleware",
    input: endTeamInputSchema,
    description:
      "End a person's team membership with a reason (ending a lead needs people:appoint); Auth revokes the role. The history stays.",
  }),

  // Accounts and invites.
  read("people.invites.listPending", getPendingInvites, {
    guard: "peopleReadMiddleware",
    description:
      "Invites of records not linked yet: who, to which email, sent and expiry dates, sent by whom, status (open or expired) and the email's status (mail: pending, sending, sent or failed, with the error).",
  }),
  destructive("people.invites.send", sendPersonInvite, {
    guard: "peopleTeamWriteMiddleware",
    input: personRefInputSchema,
    description:
      "Email an invite to link an account to the record's contact email; an open invite's link stops working. people:write, or a Lead of one of the person's teams.",
  }),
  destructive("people.invites.revoke", revokePersonInvite, {
    guard: "peopleTeamWriteMiddleware",
    input: personRefInputSchema,
    description: "Revoke the record's open invite: its link stops working.",
  }),
  destructive("people.invites.sendMany", sendPersonInvites, {
    guard: "peopleTeamWriteMiddleware",
    input: personIdsInputSchema,
    description: `Email invites to several records' contact emails. It emails real people: run it for real only after the user confirmed the dry run's list. Records already linked, or with an open invite whose email hasn't failed, are skipped (people.invites.send replaces one); an expired invite, or an open one whose email failed, is replaced with a new link. queuedEmails and estimatedSeconds say how long the outbox (about 20 emails a minute) takes; people.invites.listPending then shows each email's status. ${BULK_NOTE}`,
  }),
  destructive("people.invites.revokeMany", revokePersonInvites, {
    guard: "peopleTeamWriteMiddleware",
    input: personIdsInputSchema,
    description: `Withdraw several records' invites, open or expired: their links stop working. Records with no invite are skipped. ${BULK_NOTE}`,
  }),
  read("people.links.recent", getRecentLinks, {
    guard: "peopleReadMiddleware",
    description: "Accounts linked to records in the last 30 days, how (invite, by hand, Auth) and by whom.",
  }),
  read("people.accounts.search", searchPeopleAccounts, {
    guard: "peopleLinkMiddleware",
    input: searchAccountsInputSchema,
    description: "Search sign-in accounts in the IdP directory by name or email, with the record each is linked to.",
  }),
  write("people.accounts.link", linkPersonAccount, {
    guard: "peopleLinkMiddleware",
    input: linkAccountInputSchema,
    description:
      "Link a record to a sign-in account (ID from people.accounts.search) with a reason; its pending roles go to PoliNetwork Auth.",
  }),
  destructive("people.accounts.unlink", unlinkPersonAccount, {
    guard: "peopleLinkMiddleware",
    input: unlinkAccountInputSchema,
    description: "Unlink a record's account with a reason: Auth takes its roles back, which then wait as pending.",
  }),

  read("people.linking.approvals", getRoleApprovals, {
    guard: "peopleReadMiddleware",
    description: "List linked People roles waiting for HR’s approval.",
  }),
  read("people.linking.approvalsCount", getRoleApprovalsCount, {
    guard: "peopleReadMiddleware",
    description: "How many linked People roles wait for HR’s approval.",
  }),
  read("people.assignments.checkPending", checkPendingRoles, {
    guard: "peopleReadMiddleware",
    description: "Find pending roles their original assigner could no longer give.",
  }),
  write("people.assignments.approve", approveRoles, {
    guard: "peopleWriteMiddleware",
    input: assignmentsInputSchema,
    description: "Approve roles as the caller, with per-role results. Use dryRun to preview.",
  }),
  write("people.assignments.adopt", adoptRoles, {
    guard: "peopleWriteMiddleware",
    input: assignmentsInputSchema,
    description: "Take over pending roles as the caller, with per-role results. Use dryRun to preview.",
  }),

  // The caller's own record, Capo Admin area and invite.
  read("people.me.area", getMyArea, {
    guard: "peopleSelfMiddleware",
    description:
      "The caller's own People record, contacts (Capo Admin, Leads, HR) and team roster, or state none if no record is linked. Telegram values are the accounts linked in PoliNetwork Auth ({ id, username }, or null).",
  }),
  read("people.me.roles", getMyPeopleRoles, {
    guard: "peopleSelfMiddleware",
    description: "The caller's Capo Admin scope and the teams they lead, from their own record.",
  }),
  read("people.capoArea.get", getCapoArea, {
    guard: "peopleSelfMiddleware",
    description: "For a Capo Admin: their scope and the admins who have them as Capo Admin of reference.",
  }),
  read("people.myInvite.check", checkPeopleInvite, {
    guard: "peopleInviteMiddleware",
    input: inviteTokenInputSchema,
    description:
      "Check an invite token (from the /people/invite?token= link the person received): whose record it is for, or why it no longer works.",
  }),
  destructive("people.myInvite.accept", acceptPeopleInvite, {
    guard: "peopleInviteMiddleware",
    input: inviteTokenInputSchema,
    description:
      "Accept an invite as the caller: links the caller's account to the invited record and spends the token. Its roles then go to PoliNetwork Auth.",
  }),
  read("people.myInvite.outcome", getPeopleInviteOutcome, {
    guard: "peopleInviteMiddleware",
    description:
      "After accepting an invite: the caller's linked record, role statuses and dashboard access. Call refresh_permissions first: canOpenDashboard reflects the permissions this session last loaded.",
  }),
]
