import { createServerFn } from "@tanstack/react-start"

import { associationReviewMiddleware } from "@/server/auth.middleware"

import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "./portal-errors"
import { readyRequests } from "./portal-queue"
import { portalApi, portalEventsApi } from "./portal.api.server"
import {
  commandSchema,
  eventCommandSchema,
  eventCreateAsPoliNetworkSchema,
  eventQueueSchema,
  isEventReviewAction,
  isReviewAction,
  supportContactsSchema,
} from "./portal.contract"

export const reviewPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(commandSchema)
  .handler(async ({ context, data }) => {
    // Operator actions, and closing a stuck handover, which the outgoing responsible may also do as an applicant.
    if (!isReviewAction(data.action)) throw new Error("Use the association applicant action")
    try {
      return await portalApi(context).command(data)
    } catch (error) {
      console.error(error)
      throw new Error(portalSubmissionError(error instanceof Error ? error.message : "", PORTAL_COMMAND_FALLBACK))
    }
  })

/** Every association's events, optionally in one status, for approvers. */
export const getPortalEventQueue = createServerFn()
  .middleware([associationReviewMiddleware])
  .validator(eventQueueSchema)
  .handler(({ context, data }) => portalEventsApi(context).queue(data))
/** What waits for PoliNetwork's decision, for the navigation's counters. */
export const getPortalRequestsPendingCount = createServerFn()
  .middleware([associationReviewMiddleware])
  .handler(async ({ context }) => readyRequests(await portalApi(context).list()).length)
export const getPortalEventsPendingCount = createServerFn()
  .middleware([associationReviewMiddleware])
  .handler(async ({ context }) => (await portalEventsApi(context).queue({ status: "submitted" })).length)
/** An approver's command on an event: decisions, and cancel, delete or comment (internal notes only here). */
export const reviewPortalEvent = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(eventCommandSchema)
  .handler(async ({ context, data }) => {
    // An allow-list, as for representatives: an action added to the contract needs a decision before it passes here.
    if (!isEventReviewAction(data.action)) throw new Error("Use the association representative action")
    try {
      return await portalEventsApi(context).command(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(
          error instanceof Error ? error.message : "",
          "Impossibile aggiornare l’evento. Ricarica la pagina e riprova."
        )
      )
    }
  })

/** The Direttivo's own event, organized by PoliNetwork or by an association. The browser picks the ID, as for drafts. */
export const createPoliNetworkEvent = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(eventCreateAsPoliNetworkSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalEventsApi(context).createAsPoliNetwork(data)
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

/** PoliNetwork's support contacts that applicants see and can write to. */
export const setPortalSupportContacts = createServerFn({ method: "POST" })
  .middleware([associationReviewMiddleware])
  .validator(supportContactsSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalApi(context).setSupportContacts(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(
          error instanceof Error ? error.message : "",
          "Impossibile salvare i recapiti. Ricarica la pagina e riprova."
        )
      )
    }
  })
