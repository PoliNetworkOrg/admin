import { z } from "zod"

import { createUntypedBackendClient } from "@/server/backend.server"

import {
  type AccountMatch,
  accountMatchSchema,
  type AddTeamMemberInput,
  type AddTeamMembersInput,
  type AdminSummary,
  adminSummarySchema,
  type AppointCapoInput,
  type AssignAdminInput,
  type AssignAdminsInput,
  type AssignmentIssue,
  type AssignmentsInput,
  assignmentIssueSchema,
  type BatchStatus,
  batchStatusSchema,
  type BulkRow,
  bulkRowSchema,
  type CapoArea,
  capoAreaSchema,
  type CapoRefInput,
  type CapoScopeInput,
  type CapoSummary,
  capoSummarySchema,
  type Course,
  courseSchema,
  type CreatePeopleInput,
  type CreatePersonInput,
  createdSchema,
  type DeletedPerson,
  deletedPersonSchema,
  type DeletePersonInput,
  type EndAssignmentInput,
  type EndTeamInput,
  type Invite,
  type InvitePreview,
  invitePreviewSchema,
  inviteSchema,
  type LinkAccountInput,
  type MergePersonsInput,
  type MergeResult,
  mergeResultSchema,
  type MyArea,
  myAreaSchema,
  type MyChecklist,
  myChecklistSchema,
  type MyRoles,
  myRolesSchema,
  type MyStatus,
  myStatusSchema,
  type PersonBulkRow,
  personBulkRowSchema,
  type PersonIdsInput,
  type PersonDetail,
  personDetailSchema,
  type PersonRow,
  personRowSchema,
  type RecentLink,
  recentLinkSchema,
  type RoleBatch,
  roleBatchSchema,
  type SearchAccountsInput,
  type SentInvites,
  sentInvitesSchema,
  type SetNoteInput,
  type TeamCandidate,
  teamCandidateSchema,
  type TeamCandidatesInput,
  type TeamFieldsInput,
  type TeamSummary,
  teamSummarySchema,
  type UnlinkAccountInput,
  type UpdateMyChecklistInput,
  type UpdatePersonInput,
} from "./people.contract"

/**
 * Who is asking: their permissions and, in agent mode, their own record (`AGENT_PERSON`) and the member number of the
 * socio they are (`AGENT_SOCIO`, or `none`), so My area's `identity` agrees with Soci's fake.
 */
export type PeopleViewer = { permissions: readonly string[]; personId: string | null; socio?: string }

type PersonRef = { personId: string }
type Token = { token: string }

/** The `people.*` procedures (docs/people/contract.md), one method each. */
export type PeopleApi = {
  listPeople: () => Promise<PersonRow[]>
  /** The record, its linked account and, for viewers with `soci:read`, its socio record. */
  getPerson: (id: string) => Promise<PersonDetail>
  createPerson: (input: CreatePersonInput) => Promise<{ id: string }>
  updatePerson: (input: UpdatePersonInput) => Promise<void>
  setNote: (input: SetNoteInput) => Promise<void>
  /**
   * Deletes a record that never became real (never linked, no role ever sent to PoliNetwork Auth), with its
   * assignments, note, history and open invites; refused otherwise with a reason. `dryRun` answers the same, deleting
   * nothing.
   */
  deletePerson: (input: DeletePersonInput) => Promise<DeletedPerson>
  /**
   * Folds `removeId` into `keepId`: assignments, note, empty fields, history and the link; refused for two records
   * linked to different accounts. `dryRun` answers the same preview, changing nothing.
   */
  mergePersons: (input: MergePersonsInput) => Promise<MergeResult>
  /** Every Politecnico course, active and inactive, sorted by school, level and name. */
  listCourses: () => Promise<Course[]>
  /** The association names stored on records, most used first. */
  suggestAssociations: () => Promise<string[]>
  listAdmins: () => Promise<AdminSummary[]>
  assignAdmin: (input: AssignAdminInput) => Promise<void>
  endAdmin: (input: EndAssignmentInput) => Promise<void>
  setCapoOfReference: (input: CapoRefInput) => Promise<void>
  listCapos: () => Promise<CapoSummary[]>
  appointCapo: (input: AppointCapoInput) => Promise<void>
  setCapoScope: (input: CapoScopeInput) => Promise<void>
  endCapo: (input: EndAssignmentInput) => Promise<void>
  listTeams: () => Promise<TeamSummary[]>
  listTeamCandidates: (input: TeamCandidatesInput) => Promise<TeamCandidate[]>
  addTeamMember: (input: AddTeamMemberInput) => Promise<void>
  updateTeamFields: (input: TeamFieldsInput) => Promise<void>
  endTeamMembership: (input: EndTeamInput) => Promise<void>
  listInvites: () => Promise<Invite[]>
  listRecentLinks: () => Promise<RecentLink[]>
  sendInvite: (input: PersonRef) => Promise<void>
  revokeInvite: (input: PersonRef) => Promise<void>
  searchAccounts: (input: SearchAccountsInput) => Promise<AccountMatch[]>
  linkAccount: (input: LinkAccountInput) => Promise<void>
  unlinkAccount: (input: UnlinkAccountInput) => Promise<void>
  getCapoArea: () => Promise<CapoArea>
  getMyRoles: () => Promise<MyRoles>
  getMyArea: () => Promise<MyArea>
  /** The signed-in account's setup checklist choices (`me.updateChecklist`), as saved. */
  updateMyChecklist: (input: UpdateMyChecklistInput) => Promise<MyChecklist>
  /** Roles waiting for someone who may give them: their assigner couldn't when the record was linked. */
  listApprovals: () => Promise<AssignmentIssue[]>
  /** Gives them acting as the viewer, row by row; `dryRun` only checks. */
  approveAssignments: (input: AssignmentsInput) => Promise<BulkRow[]>
  /** Pending roles on records not linked yet that their assigner couldn't give now. */
  checkPending: () => Promise<AssignmentIssue[]>
  /** Takes pending roles over, so they are given acting as the viewer; `dryRun` only checks. */
  adoptAssignments: (input: AssignmentsInput) => Promise<BulkRow[]>
  /** The signed-in account's record, if any, and where its roles stand. Open to any signed-in account. */
  getMyStatus: () => Promise<MyStatus>
  /**
   * The bulk procedures (PoliNetworkOrg/backend#167): each row passes or fails on its own, with the checks of its
   * single-row procedure; `dryRun` runs them all and changes nothing.
   */
  createPeople: (input: CreatePeopleInput) => Promise<PersonBulkRow[]>
  assignAdmins: (input: AssignAdminsInput) => Promise<RoleBatch>
  addTeamMembers: (input: AddTeamMembersInput) => Promise<RoleBatch>
  /** Skips records already linked or whose invite still works; replaces expired invites and failed emails. */
  sendInvites: (input: PersonIdsInput) => Promise<SentInvites>
  revokeInvites: (input: PersonIdsInput) => Promise<PersonBulkRow[]>
  /** How PoliNetwork Auth answered the role changes of a bulk call. */
  getBatch: (batchId: string) => Promise<BatchStatus>
  previewInvite: (input: Token) => Promise<InvitePreview>
  acceptInvite: (input: Token) => Promise<void>
}

/**
 * The backend's `people.*` procedures. Every response is parsed with the contract's schema: a backend that drifts
 * from the contract fails loudly here, not in a page.
 */
function backendPeopleApi(accessToken: string | null): PeopleApi {
  const client = createUntypedBackendClient(accessToken)
  const query = async <T, I>(path: string, input: I, schema: z.ZodType<T>) =>
    schema.parse(await client.query(`people.${path}`, input))
  const mutate = async <I>(path: string, input?: I) => {
    await client.mutation(`people.${path}`, input)
  }
  const mutateParsed = async <T, I>(path: string, input: I, schema: z.ZodType<T>) =>
    schema.parse(await client.mutation(`people.${path}`, input))

  return {
    listPeople: () => query("persons.list", undefined, personRowSchema.array()),
    getPerson: (id) => query("persons.get", { id }, personDetailSchema),
    createPerson: (input) => mutateParsed("persons.create", input, createdSchema),
    updatePerson: (input) => mutate("persons.update", input),
    setNote: (input) => mutate("persons.setNote", input),
    deletePerson: (input) => mutateParsed("persons.delete", input, deletedPersonSchema),
    mergePersons: (input) => mutateParsed("persons.merge", input, mergeResultSchema),
    listCourses: () => query("courses.list", undefined, courseSchema.array()),
    suggestAssociations: () => query("associations.suggest", undefined, z.string().array()),
    listAdmins: () => query("admins.list", undefined, adminSummarySchema.array()),
    assignAdmin: (input) => mutate("admins.assign", input),
    endAdmin: (input) => mutate("admins.end", input),
    setCapoOfReference: (input) => mutate("admins.setCapoOfReference", input),
    listCapos: () => query("capos.list", undefined, capoSummarySchema.array()),
    appointCapo: (input) => mutate("capos.appoint", input),
    setCapoScope: (input) => mutate("capos.setScope", input),
    endCapo: (input) => mutate("capos.end", input),
    listTeams: () => query("teams.list", undefined, teamSummarySchema.array()),
    listTeamCandidates: (input) => query("teams.candidates", input, teamCandidateSchema.array()),
    addTeamMember: (input) => mutate("teams.addMember", input),
    updateTeamFields: (input) => mutate("teams.updateFields", input),
    endTeamMembership: (input) => mutate("teams.endMembership", input),
    listInvites: () => query("linking.invites", undefined, inviteSchema.array()),
    listRecentLinks: () => query("linking.recent", undefined, recentLinkSchema.array()),
    sendInvite: (input) => mutate("linking.sendInvite", input),
    revokeInvite: (input) => mutate("linking.revokeInvite", input),
    searchAccounts: (input) => query("linking.searchAccounts", input, accountMatchSchema.array()),
    linkAccount: (input) => mutate("linking.link", input),
    unlinkAccount: (input) => mutate("linking.unlink", input),
    getCapoArea: () => query("capo.get", undefined, capoAreaSchema),
    getMyRoles: () => query("me.roles", undefined, myRolesSchema),
    getMyArea: () => query("me.get", undefined, myAreaSchema),
    updateMyChecklist: (input) => mutateParsed("me.updateChecklist", input, myChecklistSchema),
    listApprovals: () => query("linking.approvals", undefined, assignmentIssueSchema.array()),
    approveAssignments: (input) => mutateParsed("assignments.approve", input, bulkRowSchema.array()),
    checkPending: () => query("assignments.checkPending", undefined, assignmentIssueSchema.array()),
    adoptAssignments: (input) => mutateParsed("assignments.adopt", input, bulkRowSchema.array()),
    getMyStatus: () => query("me.status", undefined, myStatusSchema),
    createPeople: (input) => mutateParsed("persons.createMany", input, personBulkRowSchema.array()),
    assignAdmins: (input) => mutateParsed("admins.assignMany", input, roleBatchSchema),
    addTeamMembers: (input) => mutateParsed("teams.addMembers", input, roleBatchSchema),
    sendInvites: (input) => mutateParsed("linking.sendInvites", input, sentInvitesSchema),
    revokeInvites: (input) => mutateParsed("linking.revokeInvites", input, personBulkRowSchema.array()),
    getBatch: (batchId) => query("batches.get", { batchId }, batchStatusSchema),
    previewInvite: (input) => query("me.invite", input, invitePreviewSchema),
    acceptInvite: (input) => mutate("me.acceptInvite", input),
  }
}

type PeopleContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  permissions: readonly string[]
}

/** The People API for this request: the sample data in agent mode, the backend otherwise. */
export async function peopleApi(context: PeopleContext): Promise<PeopleApi> {
  if (context.agentMode) {
    const [{ fakePeopleApi }, { env }] = await Promise.all([import("./people.fake.server"), import("@/env")])
    return fakePeopleApi({ permissions: context.permissions, personId: env.AGENT_PERSON, socio: env.AGENT_SOCIO })
  }
  return backendPeopleApi(context.session.accessToken)
}
