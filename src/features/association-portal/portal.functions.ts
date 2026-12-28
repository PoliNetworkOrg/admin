import { createServerFn } from "@tanstack/react-start"
import { TRPCClientError } from "@trpc/client"
import { TRPCError } from "@trpc/server"

import { withoutResponse } from "@/lib/errors"
import { associationSelfMiddleware } from "@/server/auth.middleware"

import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "./portal-errors"
import { myPortal } from "./portal-home"
import { portalApi } from "./portal.api.server"
import {
  assertLogoBytes,
  commandSchema,
  createSchema,
  invitationFlowSchema,
  isApplicantAction,
  logoFormSchema,
  refSchema,
} from "./portal.contract"

// Every authenticated account can apply. The backend authorizes each record from current membership.
export const getPortal = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(({ context }) => portalApi(context).list())
/**
 * «Le tue associazioni» in My area: only the account's own associations (id, name, role) and whether it approves,
 * filtered here so the browser never receives the register and its requests.
 */
export const getMyPortalAssociations = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(async ({ context }) => myPortal(await portalApi(context).list(), context.session.user.sub))
/**
 * "Da fare" across every association the account deals with, and the approvers' queue counters. The backend computes
 * it from current state and scopes it to the viewer: a representative of A never learns anything about B.
 */
export const getPortalHome = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(({ context }) => portalApi(context).home())
export const getPortalDirectory = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(({ context }) => portalApi(context).directory())
/**
 * Politecnico's courses and campuses a profile may name (`polimi_courses`): for the profile editor, the course names of
 * a profile and the index's filters. Any signed-in account reads them, as the directory.
 */
export const getPortalCourses = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(async ({ context }) => {
    try {
      return await portalApi(context).courses()
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile caricare l’elenco dei corsi.")
      )
    }
  })
/** Where applicants can write to PoliNetwork, set by the Direttivo. */
export const getPortalSupportContacts = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(({ context }) => portalApi(context).supportContacts())
export const getPortalAssociation = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(refSchema)
  .handler(({ context, data }) => portalApi(context).get(data))
export const getPortalInvitation = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(invitationFlowSchema)
  .handler(async ({ context, data }) => {
    const { readPortalInvitation } = await import("./portal-invitation.server")
    const token = await readPortalInvitation(data.invite)
    if (!token) return null
    try {
      return await portalApi(context).invitation({ token })
    } catch (error) {
      console.error(withoutResponse(error))
      if (portalErrorCode(error instanceof Error ? error : null) === "NOT_FOUND") return null
      throw new Error("Impossibile verificare l’invito. Riprova più tardi.")
    }
  })
function portalErrorCode(error: Error | null) {
  const original = error?.cause instanceof TRPCClientError || error?.cause instanceof TRPCError ? error.cause : error
  return original instanceof TRPCClientError
    ? original.data?.code
    : original instanceof TRPCError
      ? original.code
      : null
}

export const createPortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(createSchema)
  .handler(async ({ context, data }) => {
    try {
      const saved = await portalApi(context).create(data)
      return { status: "saved", id: saved.id } as const
    } catch (error) {
      console.error(error)
      const code = portalErrorCode(error instanceof Error ? error : null)
      if (
        error instanceof Error &&
        (code === "BAD_REQUEST" ||
          code === "FORBIDDEN" ||
          code === "UNAUTHORIZED" ||
          code === "TOO_MANY_REQUESTS" ||
          code === "CONFLICT")
      )
        return {
          status: "rejected",
          message: portalSubmissionError(error.message, "Controlla i dati inseriti e riprova."),
        } as const
      // An unexpected failure leaves the outcome uncertain, so the dialog retries the same command id.
      throw new Error("Impossibile confermare il salvataggio. Riprova la stessa operazione.")
    }
  })
export const changePortalAssociation = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(commandSchema)
  .handler(async ({ context, data }) => {
    // An allow-list: any action added to the contract needs an explicit decision before applicants can send it.
    if (!isApplicantAction(data.action)) throw new Error("Use the authorized review action")
    // Leaving goes through "leave", which records it as the representative's own choice. Changing one's own role stays
    // allowed: the backend accepts a responsible handing over the role once another one is active.
    if (data.action === "membership" && data.remove && data.sub === context.session.user.sub)
      throw new Error("Per rimuovere te stesso usa «Rinuncia all’accesso» nella scheda Referenti.")
    try {
      return await portalApi(context).command(data)
    } catch (error) {
      console.error(error)
      throw new Error(portalSubmissionError(error instanceof Error ? error.message : "", PORTAL_COMMAND_FALLBACK))
    }
  })
export const acceptPortalInvitation = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(invitationFlowSchema)
  .handler(async ({ context, data }) => {
    const { clearPortalInvitation, readPortalInvitation } = await import("./portal-invitation.server")
    const token = await readPortalInvitation(data.invite)
    if (!token) return { status: "unavailable" } as const
    try {
      const result = await portalApi(context).accept({ token })
      clearPortalInvitation(data.invite)
      return { status: "accepted", id: result.id } as const
    } catch (error) {
      console.error(error)
      if (portalErrorCode(error instanceof Error ? error : null) === "NOT_FOUND") {
        clearPortalInvitation(data.invite)
        return { status: "unavailable" } as const
      }
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile accettare l’invito.")
      )
    }
  })

export const uploadPortalLogo = createServerFn({ method: "POST" })
  .middleware([associationSelfMiddleware])
  .validator(logoFormSchema)
  .handler(async ({ context, data }) => {
    await assertLogoBytes(data)
    try {
      return await portalApi(context).uploadLogo(data)
    } catch (error) {
      console.error(error)
      throw new Error(
        portalSubmissionError(error instanceof Error ? error.message : "", "Impossibile caricare il logo.")
      )
    }
  })
