import { createServerFn } from "@tanstack/react-start"

import {
  peopleBatchReadMiddleware,
  peopleTeamReadMiddleware,
  peopleTeamWriteMiddleware,
} from "@/server/auth.middleware"

import { peopleApi } from "./people.api.server"
import {
  addTeamMemberInputSchema,
  addTeamMembersInputSchema,
  batchInputSchema,
  endTeamInputSchema,
  teamCandidatesInputSchema,
  teamFieldsInputSchema,
} from "./people.validation"

/** Every team with `people:read`; a Team Lead gets only the teams they lead. */
export const getTeams = createServerFn({ method: "GET" })
  .middleware([peopleTeamReadMiddleware])
  .handler(async ({ context }) => (await peopleApi(context)).listTeams())

/** Names of the people who could join a team; Team Leads see no more than that. */
export const getTeamCandidates = createServerFn({ method: "GET" })
  .middleware([peopleTeamReadMiddleware])
  .validator(teamCandidatesInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).listTeamCandidates(data))

/** `people:write` or the team's Lead; the backend also requires `people:appoint` for role `lead`. */
export const addTeamMember = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(addTeamMemberInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).addTeamMember(data))

/**
 * Adds each person to the team on their own (`people.teams.addMembers`), by the rules of `addTeamMember`; `dryRun` only
 * checks. `batchId` follows the changes sent to PoliNetwork Auth for linked records.
 */
export const addTeamMembers = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(addTeamMembersInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).addTeamMembers(data))

/**
 * How PoliNetwork Auth answered the role changes of a bulk call (Make admin, Add to team): whoever made the call, or
 * People readers.
 */
export const getRoleBatch = createServerFn({ method: "GET" })
  .middleware([peopleBatchReadMiddleware])
  .validator(batchInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).getBatch(data.batchId))

export const updateTeamFields = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(teamFieldsInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).updateTeamFields(data))

/**
 * Ends a membership with its last day and reason; the history stays on the record. The backend requires
 * `people:appoint` to end a `lead` membership.
 */
export const endTeamMembership = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(endTeamInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).endTeamMembership(data))
