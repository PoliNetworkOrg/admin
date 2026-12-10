import { createServerFn } from "@tanstack/react-start"

import { peopleTeamWriteMiddleware } from "@/server/auth.middleware"

import { peopleApi } from "./people.api.server"
import { personIdsInputSchema, personRefInputSchema } from "./people.validation"

/**
 * Sends an invite to the record's contact email, or a new one replacing the open invite (its link stops working).
 * `people:write`, or the Lead of one of the person's teams: the backend decides.
 */
export const sendPersonInvite = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(personRefInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).sendInvite(data))

export const revokePersonInvite = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(personRefInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).revokeInvite(data))

/**
 * Invites each person on their own (`people.linking.sendInvites`): records already linked, or with an open invite
 * whose email hasn't failed, are skipped; an expired invite, or an open one whose email failed, is replaced. `dryRun`
 * only checks. Says about how long the outbox takes to send them.
 */
export const sendPersonInvites = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(personIdsInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).sendInvites(data))

/** Withdraws each person's invite, open or expired (`people.linking.revokeInvites`); `dryRun` only checks. */
export const revokePersonInvites = createServerFn({ method: "POST" })
  .middleware([peopleTeamWriteMiddleware])
  .validator(personIdsInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).revokeInvites(data))
