import { createServerFn } from "@tanstack/react-start"

import { peopleDeleteMiddleware } from "@/server/auth.middleware"

import { peopleApi } from "./people.api.server"
import { deletePersonInputSchema } from "./people.validation"

/**
 * Deletes a record that never became real (`people.persons.delete`): never linked to an account, and none of its roles
 * ever sent to PoliNetwork Auth. Its open invites are withdrawn, then it goes with its assignments, note and history.
 * Anything else is refused with a reason and the way out. `dryRun` answers the same, deleting nothing.
 */
export const deletePerson = createServerFn({ method: "POST" })
  .middleware([peopleDeleteMiddleware])
  .validator(deletePersonInputSchema)
  .handler(async ({ data, context }) => (await peopleApi(context)).deletePerson(data))
