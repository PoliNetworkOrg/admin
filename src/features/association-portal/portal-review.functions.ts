import { createServerFn } from "@tanstack/react-start"

import { associationReviewMiddleware } from "@/server/auth.middleware"

import { portalApi } from "./portal.api.server"
import { commandSchema, isOperatorAction } from "./portal.contract"

export const reviewPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(commandSchema)
  .handler(({ context, data }) => {
    if (!isOperatorAction(data.action)) throw new Error("Use the association applicant action")
    return portalApi(context).command(data)
  })
