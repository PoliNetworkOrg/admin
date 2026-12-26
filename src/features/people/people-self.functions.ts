import { createServerFn } from "@tanstack/react-start"

import { peopleSelfMiddleware } from "@/server/auth.middleware"

import { peopleApi } from "./people.api.server"
import { updateMyChecklistInputSchema } from "./people.validation"

/** Account › My area: the signed-in person's record, or nothing yet. */
export const getMyArea = createServerFn({ method: "GET" })
  .middleware([peopleSelfMiddleware])
  .handler(async ({ context }) => (await peopleApi(context)).getMyArea())

/** My area's setup checklist: "Not a socio", the passkey item dismissed, and when everything was first done. */
export const updateMyChecklist = createServerFn({ method: "POST" })
  .middleware([peopleSelfMiddleware])
  .validator(updateMyChecklistInputSchema)
  .handler(async ({ context, data }) => (await peopleApi(context)).updateMyChecklist(data))
