import { createServerFn } from "@tanstack/react-start"

import { associationSelfMiddleware } from "@/server/auth.middleware"

import { portalSubmissionError } from "./portal-errors"
import { portalEventsApi } from "./portal.api.server"
import {
  assertPosterBytes,
  eventCommandSchema,
  eventCreateSchema,
  eventListSchema,
  isEventRepresentativeCommand,
  posterFormSchema,
  refSchema,
} from "./portal.contract"

// Representatives' calendar events. Every signed-in account reaches these; the backend checks on every call that the
// viewer represents the association, is responding for an invited association, or is an approver.
export const getPortalEvents = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(eventListSchema)
  .handler(({ context, data }) => portalEventsApi(context).list(data))
export const getPortalEvent = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(refSchema)
  .handler(({ context, data }) => portalEventsApi(context).get(data))
/** The browser picks the event's ID, so a retry after an uncertain failure finds the event already made. */
export const createPortalEvent = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(eventCreateSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalEventsApi(context).create(data)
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
export const changePortalEvent = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(eventCommandSchema)
  .handler(async ({ context, data }) => {
    // PoliNetwork decisions and internal notes go through `reviewPortalEvent`, which requires the approver role.
    if (!isEventRepresentativeCommand(data)) throw new Error("Use the authorized review action")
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
export const uploadPortalPoster = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(posterFormSchema)
  .handler(async ({ context, data }) => {
    await assertPosterBytes(data)
    try {
      return await portalEventsApi(context).uploadPoster(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile caricare la locandina.")
      )
    }
  })
