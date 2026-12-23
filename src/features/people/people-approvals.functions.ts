import { createServerFn } from "@tanstack/react-start"

import { peopleReadMiddleware, peopleWriteMiddleware } from "@/server/auth.middleware"

import { peopleApi } from "./people.api.server"
import { assignmentsInputSchema } from "./people.validation"

/** Roles waiting for approval: their assigner couldn't give them when the record was linked. */
export const getRoleApprovals = createServerFn({ method: "GET" })
  .middleware([peopleReadMiddleware])
  .handler(async ({ context }) => (await peopleApi(context)).listApprovals())

/** How many roles wait for approval, for the navigation. */
export const getRoleApprovalsCount = createServerFn({ method: "GET" })
  .middleware([peopleReadMiddleware])
  .handler(async ({ context }) => (await peopleApi(context)).countApprovals())

/** Pending roles on records not linked yet whose assigner couldn't give them now, to fix before invites go out. */
export const checkPendingRoles = createServerFn({ method: "GET" })
  .middleware([peopleReadMiddleware])
  .handler(async ({ context }) => (await peopleApi(context)).checkPending())

/**
 * Gives roles waiting for approval acting as the viewer, row by row; `dryRun` only checks. HR's action
 * (`people:write`): the backend checks each role's own rules, e.g. `people:appoint` for a Capo Admin or a Lead.
 */
export const approveRoles = createServerFn({ method: "POST" })
  .middleware([peopleWriteMiddleware])
  .validator(assignmentsInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).approveAssignments(data))

/** Takes pending roles over, so they are given acting as the viewer once the record is linked; `dryRun` only checks. */
export const adoptRoles = createServerFn({ method: "POST" })
  .middleware([peopleWriteMiddleware])
  .validator(assignmentsInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).adoptAssignments(data))
