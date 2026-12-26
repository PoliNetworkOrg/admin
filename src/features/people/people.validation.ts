import { z } from "zod"

import { CAMPUS_IDS, REPRESENTATIVE_ROLES, SEATS_NEEDING_COURSE, TEAM_IDS, TEAM_ROLES } from "./types.ts"

/**
 * The inputs of People's server functions, which validate with these before calling the backend; the fake and real
 * APIs take the parsed values. `people.api.server.ts` passes them to the typed `people.*` client, so an input the
 * backend no longer accepts fails to compile there.
 */

const teamIdSchema = z.enum(TEAM_IDS)
const teamRoleSchema = z.enum(TEAM_ROLES)
const campusSchema = z.enum(CAMPUS_IDS)
const representativeRoleSchema = z.enum(REPRESENTATIVE_ROLES)
/** The team-specific fields a dashboard write may send: a handful of short keys and values. */
const teamFieldsInput = z
  .record(z.string().min(1).max(40), z.union([z.string().trim().max(200), z.array(z.string().trim().max(60)).max(20)]))
  .refine((fields) => Object.keys(fields).length <= 10, "Too many fields.")

// Inputs. The server functions validate with these, and the fake and real APIs take the parsed values.

export const personIdSchema = z.string().regex(/^P-\d{4}$/)
const dateSchema = z.iso.date()
const opaqueIdSchema = z.string().min(1).max(128)
const reasonSchema = z.string().trim().min(1).max(500)
/** Starts the reason an unlink sends Auth, which takes at most 500 characters; the record's history keeps the rest. */
export const UNLINK_REASON = "Unlinked from People: "
const capoScopeSchema = z.string().trim().min(1).max(120)

export const personInputSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  /** Empty when unknown. */
  contactEmail: z.union([z.literal(""), z.email().max(254)]),
  /** Empty when unknown. */
  phone: z.string().trim().max(40),
  // Profile. On create an omitted field means `null` / `[]`; on update it means unchanged.
  courseCode: z.number().int().positive().nullable().optional(),
  campus: campusSchema.nullable().optional(),
  /** Trimmed, 1–100 characters each, at most 10, no case-insensitive duplicates. */
  otherAssociations: z.array(z.string().trim().min(1).max(100)).max(10).optional(),
  /** No duplicates. */
  representativeRoles: z.array(representativeRoleSchema).max(5).optional(),
  /** Trimmed, at most 100 characters. */
  representativeOther: z.string().trim().max(100).nullable().optional(),
})

/**
 * The profile rules that can be checked on the input alone. The backend checks them again on the record as it will be
 * saved (the input merged over the stored values), and that the course set is an active one.
 */
export function checkProfileInput(input: z.infer<typeof personInputSchema>, context: z.RefinementCtx) {
  const associations = input.otherAssociations ?? []
  if (new Set(associations.map((name) => name.toLocaleLowerCase())).size !== associations.length)
    context.addIssue({ code: "custom", path: ["otherAssociations"], message: "Each association once." })
  const roles = input.representativeRoles
  if (roles && new Set(roles).size !== roles.length)
    context.addIssue({ code: "custom", path: ["representativeRoles"], message: "Each seat once." })
  if (roles && input.representativeOther !== undefined) {
    const other = roles.includes("other")
    if (other && !input.representativeOther)
      context.addIssue({ code: "custom", path: ["representativeOther"], message: "Say which other seat they hold." })
    if (!other && input.representativeOther)
      context.addIssue({
        code: "custom",
        path: ["representativeOther"],
        message: "Another seat's name needs the Other seat.",
      })
  }
  if (input.courseCode === null && roles?.some((role) => SEATS_NEEDING_COURSE.includes(role)))
    context.addIssue({
      code: "custom",
      path: ["representativeRoles"],
      message: "A CCS or school seat needs the person's course.",
    })
}

export const createPersonInputSchema = personInputSchema.superRefine(checkProfileInput)
export const updatePersonInputSchema = personInputSchema.extend({ id: personIdSchema }).superRefine(checkProfileInput)
export const setNoteInputSchema = z.object({ id: personIdSchema, note: z.string().trim().max(2000) })

export const assignAdminInputSchema = z.object({
  personId: personIdSchema,
  since: dateSchema,
  capoId: personIdSchema.nullable(),
})
export const endAssignmentInputSchema = z.object({ personId: personIdSchema, reason: reasonSchema })
export const capoRefInputSchema = z.object({ personId: personIdSchema, capoId: personIdSchema.nullable() })
export const appointCapoInputSchema = z.object({ personId: personIdSchema, since: dateSchema, scope: capoScopeSchema })
export const capoScopeInputSchema = z.object({ personId: personIdSchema, scope: capoScopeSchema })

export const addTeamMemberInputSchema = z.object({
  teamId: teamIdSchema,
  personId: personIdSchema,
  role: teamRoleSchema,
  since: dateSchema,
  fields: teamFieldsInput,
})
export const teamCandidatesInputSchema = z.object({ teamId: teamIdSchema })
export const teamFieldsInputSchema = z.object({
  teamId: teamIdSchema,
  personId: personIdSchema,
  fields: teamFieldsInput,
})
export const endTeamInputSchema = z.object({
  teamId: teamIdSchema,
  personId: personIdSchema,
  reason: reasonSchema,
})

export const personRefInputSchema = z.object({ personId: personIdSchema })
export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const inviteTokenInputSchema = z.object({ token: inviteTokenSchema })
export const unlinkAccountInputSchema = z.object({
  personId: personIdSchema,
  reason: reasonSchema.max(500 - UNLINK_REASON.length),
})
export const searchAccountsInputSchema = z.object({ query: z.string().trim().max(120) })
export const linkAccountInputSchema = z.object({
  personId: personIdSchema,
  accountId: opaqueIdSchema,
  reason: reasonSchema,
})

/** At most this many rows in one bulk call. */
export const BULK_MAX = 500
/** `dryRun` runs every check and returns the same rows without changing anything. */
const dryRunSchema = z.boolean().default(false)
const personIdsSchema = z
  .array(personIdSchema)
  .min(1)
  .max(BULK_MAX)
  .refine((ids) => new Set(ids).size === ids.length, "List each person once.")

/** `persons.delete`: `dryRun` runs every check and answers the same, deleting nothing. */
export const deletePersonInputSchema = z.object({ personId: personIdSchema, dryRun: dryRunSchema })
/** `persons.merge`: `removeId` is folded into `keepId`; `dryRun` answers the same, changing nothing. */
export const mergePersonsInputSchema = z
  .object({ keepId: personIdSchema, removeId: personIdSchema, dryRun: dryRunSchema })
  .refine((input) => input.keepId !== input.removeId, "Choose two different records.")

/**
 * New records, each created or refused on its own (PoliNetworkOrg/backend#167). One that looks like an existing record,
 * or like an earlier row (the same contact email, or the same first and last name), is skipped as `possible_duplicate`
 * unless `allowDuplicates` lists its index.
 */
export const createPeopleInputSchema = z.object({
  people: z.array(createPersonInputSchema).min(1).max(BULK_MAX),
  allowDuplicates: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(BULK_MAX - 1)
    )
    .max(BULK_MAX)
    .default([]),
  dryRun: dryRunSchema,
})
/** Makes each person an admin from `since`, as `admins.assign` does, with the same Capo Admin of reference (or none). */
export const assignAdminsInputSchema = z.object({
  personIds: personIdsSchema,
  since: dateSchema,
  capoId: personIdSchema.nullable().default(null),
  dryRun: dryRunSchema,
})
/** Adds each person to the team from `since`, as `teams.addMember` does. */
export const addTeamMembersInputSchema = z.object({
  teamId: teamIdSchema,
  since: dateSchema,
  members: z
    .array(z.object({ personId: personIdSchema, role: teamRoleSchema, fields: teamFieldsInput.default({}) }))
    .min(1)
    .max(BULK_MAX)
    .refine((members) => new Set(members.map((m) => m.personId)).size === members.length, "List each person once."),
  dryRun: dryRunSchema,
})
/** For `linking.sendInvites` and `linking.revokeInvites`. */
export const personIdsInputSchema = z.object({ personIds: personIdsSchema, dryRun: dryRunSchema })
export type CreatePeopleInput = z.input<typeof createPeopleInputSchema>
export type AssignAdminsInput = z.input<typeof assignAdminsInputSchema>
export type AddTeamMembersInput = z.input<typeof addTeamMembersInputSchema>
export type PersonIdsInput = z.input<typeof personIdsInputSchema>

export const batchInputSchema = z.object({ batchId: z.uuid() })
export type BatchInput = z.infer<typeof batchInputSchema>
const assignmentIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(BULK_MAX)
  .refine((ids) => new Set(ids).size === ids.length, "List each assignment once.")
/** `dryRun` runs every check and returns the same rows without changing anything. */
export const assignmentsInputSchema = z.object({
  assignmentIds: assignmentIdsSchema,
  dryRun: dryRunSchema,
})
export type AssignmentsInput = z.input<typeof assignmentsInputSchema>
/** Changes only the fields given. `done: true` sets `doneSince` once, keeping the first time; `false` clears it. */
export const updateMyChecklistInputSchema = z
  .object({ notSocio: z.boolean(), passkeyDismissed: z.boolean(), done: z.boolean() })
  .partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Give at least one field.")
export type UpdateMyChecklistInput = z.infer<typeof updateMyChecklistInputSchema>

export type PersonInput = z.infer<typeof personInputSchema>
export type CreatePersonInput = z.infer<typeof createPersonInputSchema>
export type UpdatePersonInput = z.infer<typeof updatePersonInputSchema>
export type SetNoteInput = z.infer<typeof setNoteInputSchema>
export type AssignAdminInput = z.infer<typeof assignAdminInputSchema>
export type EndAssignmentInput = z.infer<typeof endAssignmentInputSchema>
export type CapoRefInput = z.infer<typeof capoRefInputSchema>
export type AppointCapoInput = z.infer<typeof appointCapoInputSchema>
export type CapoScopeInput = z.infer<typeof capoScopeInputSchema>
export type AddTeamMemberInput = z.infer<typeof addTeamMemberInputSchema>
export type TeamFieldsInput = z.infer<typeof teamFieldsInputSchema>
export type TeamCandidatesInput = z.infer<typeof teamCandidatesInputSchema>
export type EndTeamInput = z.infer<typeof endTeamInputSchema>
export type SearchAccountsInput = z.infer<typeof searchAccountsInputSchema>
export type LinkAccountInput = z.infer<typeof linkAccountInputSchema>
export type UnlinkAccountInput = z.infer<typeof unlinkAccountInputSchema>
export type DeletePersonInput = z.infer<typeof deletePersonInputSchema>
export type MergePersonsInput = z.infer<typeof mergePersonsInputSchema>

/**
 * Add person: the record, then the roles it starts with. The backend creates the record and each assignment in
 * separate calls; a Capo Admin needs the Admin role too.
 */
export const newPersonInputSchema = personInputSchema
  .extend({
    admin: z.boolean(),
    capoScope: capoScopeSchema.nullable(),
    teams: z
      .array(z.object({ team: teamIdSchema, role: teamRoleSchema }))
      .max(TEAM_IDS.length)
      .refine((teams) => new Set(teams.map((entry) => entry.team)).size === teams.length, "Each team once."),
  })
  .superRefine(checkProfileInput)
  .refine((input) => input.admin || input.capoScope === null, "A Capo Admin must be an admin too.")
export type NewPersonInput = z.infer<typeof newPersonInputSchema>
