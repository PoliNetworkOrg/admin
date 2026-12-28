import type { ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type {
  AddTeamMemberInput,
  AddTeamMembersInput,
  AppointCapoInput,
  AssignAdminInput,
  AssignAdminsInput,
  AssignmentsInput,
  CapoRefInput,
  CapoScopeInput,
  CreatePeopleInput,
  CreatePersonInput,
  DeletePersonInput,
  EndAssignmentInput,
  EndTeamInput,
  LinkAccountInput,
  MergePersonsInput,
  PersonIdsInput,
  SearchAccountsInput,
  SetNoteInput,
  TeamCandidatesInput,
  TeamFieldsInput,
  UnlinkAccountInput,
  UpdateMyChecklistInput,
  UpdatePersonInput,
} from "./people.validation"
import type {
  AccountMatch,
  AdminSummary,
  AssignmentIssue,
  BatchStatus,
  BulkRow,
  CapoArea,
  CapoSummary,
  Course,
  DeletedPerson,
  Invite,
  InvitePreview,
  MergeResult,
  MyArea,
  MyChecklist,
  MyRoles,
  MyStatus,
  PersonBulkRow,
  PersonDetail,
  PersonRow,
  RecentLink,
  RoleBatch,
  SentInvites,
  TeamCandidate,
  TeamSummary,
} from "./types"

/**
 * Who is asking: their permissions and, in agent mode, their own record (`AGENT_PERSON`) and the member number of the
 * socio they are (`AGENT_SOCIO`, or `none`), so My area's `identity` agrees with Soci's fake.
 */
export type PeopleViewer = { permissions: readonly string[]; personId: string | null; socio?: string }

type PersonRef = { personId: string }
type Token = { token: string }

/** The `people.*` procedures (docs/people/contract.md), one method each. */
type Persons = ApiOutput["people"]["persons"]

export type PeopleApi = {
  listPeople: () => Promise<PersonRow[]>
  /** The volunteers now, by team. */
  countPeople: () => Promise<Persons["counts"]>
  /** The volunteers at the end of each of the last `months` months (now, for the current one). */
  volunteersByMonth: (input: { months: number }) => Promise<Persons["history"]>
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
  /** How many `listApprovals` returns. */
  countApprovals: () => Promise<number>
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

/** The backend's `people.*` procedures, through the typed client. */
function backendPeopleApi(accessToken: string | null): PeopleApi {
  const { persons, courses, associations, admins, capos, teams, linking, assignments, batches, capo, me } =
    createBackendClient(accessToken).people
  // Inputs with a default (`dryRun`, `allowDuplicates`…) reach the API parsed by the server function's schema.
  return {
    listPeople: () => persons.list.query(),
    countPeople: () => persons.counts.query(),
    volunteersByMonth: (input) => persons.history.query(input),
    getPerson: (id) => persons.get.query({ id }),
    createPerson: (input) => persons.create.mutate(input),
    updatePerson: (input) => persons.update.mutate(input),
    setNote: (input) => persons.setNote.mutate(input),
    deletePerson: (input) => persons.delete.mutate(input),
    mergePersons: (input) => persons.merge.mutate(input),
    listCourses: () => courses.list.query(),
    suggestAssociations: () => associations.suggest.query(),
    listAdmins: () => admins.list.query(),
    assignAdmin: (input) => admins.assign.mutate(input),
    endAdmin: (input) => admins.end.mutate(input),
    setCapoOfReference: (input) => admins.setCapoOfReference.mutate(input),
    listCapos: () => capos.list.query(),
    appointCapo: (input) => capos.appoint.mutate(input),
    setCapoScope: (input) => capos.setScope.mutate(input),
    endCapo: (input) => capos.end.mutate(input),
    listTeams: () => teams.list.query(),
    listTeamCandidates: (input) => teams.candidates.query(input),
    addTeamMember: (input) => teams.addMember.mutate(input),
    updateTeamFields: (input) => teams.updateFields.mutate(input),
    endTeamMembership: (input) => teams.endMembership.mutate(input),
    listInvites: () => linking.invites.query(),
    listRecentLinks: () => linking.recent.query(),
    sendInvite: (input) => linking.sendInvite.mutate(input),
    revokeInvite: (input) => linking.revokeInvite.mutate(input),
    searchAccounts: (input) => linking.searchAccounts.query(input),
    linkAccount: (input) => linking.link.mutate(input),
    unlinkAccount: (input) => linking.unlink.mutate(input),
    getCapoArea: () => capo.get.query(),
    getMyRoles: () => me.roles.query(),
    getMyArea: () => me.get.query(),
    updateMyChecklist: (input) => me.updateChecklist.mutate(input),
    listApprovals: () => linking.approvals.query(),
    countApprovals: async () => (await linking.approvalsCount.query()).count,
    approveAssignments: (input) => assignments.approve.mutate(input),
    checkPending: () => assignments.checkPending.query(),
    adoptAssignments: (input) => assignments.adopt.mutate(input),
    getMyStatus: () => me.status.query(),
    createPeople: (input) => persons.createMany.mutate(input),
    assignAdmins: (input) => admins.assignMany.mutate(input),
    addTeamMembers: (input) => teams.addMembers.mutate(input),
    sendInvites: (input) => linking.sendInvites.mutate(input),
    revokeInvites: (input) => linking.revokeInvites.mutate(input),
    getBatch: (batchId) => batches.get.query({ batchId }),
    previewInvite: (input) => me.invite.query(input),
    acceptInvite: (input) => me.acceptInvite.mutate(input),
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
