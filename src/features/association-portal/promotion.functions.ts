import { createServerFn } from "@tanstack/react-start"

import { associationSelfMiddleware } from "@/server/auth.middleware"

import { portalSubmissionError } from "./portal-errors"
import { portalPromotionsApi } from "./portal.api.server"
import {
  assertPosterBytes,
  isRepresentativePromotionCommand,
  promotionCommandSchema,
  promotionCreateSchema,
  promotionExamSearchSchema,
  promotionListInputSchema,
  promotionPosterFormSchema,
  refSchema,
} from "./portal.contract"

// Representatives' promotion requests (backend#279). Every signed-in account reaches these; the backend checks on every
// call that the viewer represents the association, approves associations (read only) or reviews promotions. Reviewers'
// commands go through `promotion-review.functions.ts`.
export const getPortalPromotions = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(promotionListInputSchema)
  .handler(({ context, data }) => portalPromotionsApi(context).list(data))
export const getPortalPromotion = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(refSchema)
  .handler(({ context, data }) => portalPromotionsApi(context).get(data))
/** This academic year's Polimi exams by name or code, for an exam target; optionally only one course's. */
export const searchPromotionExams = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(promotionExamSearchSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalPromotionsApi(context).searchExams(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile cercare gli esami.")
      )
    }
  })
/** The browser picks the promotion's ID when the form opens, so a retry after an uncertain failure finds it made. */
export const createPortalPromotion = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(promotionCreateSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalPromotionsApi(context).create(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(
          error instanceof Error ? error.message : "",
          "Impossibile confermare il salvataggio. Riprova la stessa operazione."
        )
      )
    }
  })
/** Save, submit, withdraw and comment: never a decision, never an internal note. */
export const changePortalPromotion = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(promotionCommandSchema)
  .handler(async ({ context, data }) => {
    // An allow-list: an action added to the contract needs a decision before representatives can send it.
    if (!isRepresentativePromotionCommand(data)) throw new Error("Use the authorized review action")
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
/** A promotion's poster: the association's id and a PNG or JPEG of at most 5 MiB, like an event's. */
export const uploadPromotionPoster = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(promotionPosterFormSchema)
  .handler(async ({ context, data }) => {
    await assertPosterBytes(data)
    try {
      return await portalPromotionsApi(context).uploadPoster(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile caricare la locandina.")
      )
    }
  })
