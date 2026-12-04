import { createServerFn } from "@tanstack/react-start"

import { associationReviewMiddleware } from "@/server/auth.middleware"

import { portalApi } from "./portal.api.server"
import { commandSchema } from "./portal.contract"

export const reviewPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(commandSchema)
  .handler(({ context, data }) => portalApi(context).command(data))
