import { createServerFn } from "@tanstack/react-start"

import { associationReviewMiddleware } from "@/server/auth.middleware"

import { portalApi } from "./portal.api.server"
import { commandSchema, roleIssueActionSchema } from "./portal.contract"

export const reviewPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(commandSchema)
  .handler(({ context, data }) => portalApi(context).command(data))

// Sends again, acting as the operator, a role change Auth refused or never answered, or dismisses it once fixed by hand.
export const resolvePortalRoleIssue = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(roleIssueActionSchema)
  .handler(({ context, data }) => portalApi(context).resolveRoleIssue(data))
