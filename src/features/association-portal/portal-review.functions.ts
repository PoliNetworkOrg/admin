import { createServerFn } from "@tanstack/react-start"

import { associationReviewMiddleware } from "@/server/auth.middleware"

import { portalApi } from "./portal.api.server"
import {
  calendarEventCommandSchema,
  calendarEventQueueSchema,
  catalogueEntrySchema,
  commandSchema,
  creditConfigSchema,
  creditOperationSchema,
  creditSemesterSchema,
  promotionCommandSchema,
  promotionQueueSchema,
  roleIssueActionSchema,
} from "./portal.contract"

export const reviewPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(commandSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).command(data))

// Sends again, acting as the operator, a role change Auth refused or never answered, or dismisses it once fixed by hand.
export const resolvePortalRoleIssue = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(roleIssueActionSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).resolveRoleIssue(data))

/** Adds, renames or retires a programme or campus: approvers only (`admin:access` + `associations:review`). */
export const savePortalCatalogue = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(catalogueEntrySchema)
  .handler(async ({ context, data }) => (await portalApi(context)).saveCatalogue(data))

/** Operators' promotion queue across associations, filtered by status and date. */
export const getPortalPromotionQueue = createServerFn()
  .middleware([associationReviewMiddleware])
  .validator(promotionQueueSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).promotions.queue(data))
export const reviewPortalPromotion = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(promotionCommandSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).promotions.command(data))

/** Operators' event queue across associations, filtered by status and date. */
export const getPortalEventQueue = createServerFn()
  .middleware([associationReviewMiddleware])
  .validator(calendarEventQueueSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).events.queue(data))
export const reviewPortalEvent = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(calendarEventCommandSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).events.command(data))

/**
 * Credit rules (RRI art. 4.7), grants and adjustments: approvers only, like the other queues. A dedicated credits
 * permission is an open question.
 */
export const getCreditConfig = createServerFn()
  .middleware([associationReviewMiddleware])
  .handler(async ({ context }) => (await portalApi(context)).credits.config())
export const saveCreditConfig = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(creditConfigSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).credits.saveConfig(data))
export const operateCredits = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(creditOperationSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).credits.operate(data))
export const grantSemesterCredits = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(creditSemesterSchema)
  .handler(async ({ context, data }) => (await portalApi(context)).credits.semester(data))
