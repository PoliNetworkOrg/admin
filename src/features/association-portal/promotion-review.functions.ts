import { createServerFn } from "@tanstack/react-start"

import { associationPromotionReviewMiddleware } from "@/server/auth.middleware"

import { portalSubmissionError } from "./portal-errors"
import { portalPromotionsApi } from "./portal.api.server"
import {
  isReviewerPromotionAction,
  promotionCheckGroupsSchema,
  promotionCommandSchema,
  promotionGroupSearchSchema,
  promotionQueueSchema,
} from "./portal.contract"

// Reviewers of promotion requests (RRI reg. 4 art. 7 c. 9): `admin:access` and `associations:promotions:review`, which
// `associations:review` alone does not give. The backend checks the permission again on every call.

/** Every association's promotion requests, optionally one status and a range of desired dates. */
export const getPromotionQueue = createServerFn()
  .middleware([associationPromotionReviewMiddleware])
  .validator(promotionQueueSchema)
  .handler(({ context, data }) => portalPromotionsApi(context).queue(data))
/** Comment (internal or not), request changes, approve with the groups, reject, schedule, mark published. */
export const reviewPortalPromotion = createServerFn({ method: "POST" })
  .middleware([associationPromotionReviewMiddleware])
  .validator(promotionCommandSchema)
  .handler(async ({ context, data }) => {
    // An allow-list, as for representatives: never a representative's save, submit or withdraw.
    if (!isReviewerPromotionAction(data.action)) throw new Error("Use the association representative action")
    try {
      return await portalPromotionsApi(context).command(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(
          error instanceof Error ? error.message : "",
          "Impossibile aggiornare la richiesta. Ricarica la pagina e riprova."
        )
      )
    }
  })
/** The 15-day conflicts approving or scheduling with these groups at `at` would meet. Changes nothing. */
export const checkPromotionGroups = createServerFn()
  .middleware([associationPromotionReviewMiddleware])
  .validator(promotionCheckGroupsSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalPromotionsApi(context).checkGroups(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile controllare i gruppi.")
      )
    }
  })
/** Telegram groups by title or tag, to confirm a promotion's targets. */
export const searchPromotionGroups = createServerFn()
  .middleware([associationPromotionReviewMiddleware])
  .validator(promotionGroupSearchSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalPromotionsApi(context).searchGroups(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile cercare i gruppi.")
      )
    }
  })
