import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { projectSelfMiddleware } from "@/server/auth.middleware"

import {
  CLAIM_ERRORS,
  loggableInvitationError,
  projectPortalFailure,
  projectPortalReasonOf,
} from "./project-portal-errors"
import { projectPortalApi } from "./project-portal.api.server"
import { acceptInviteSchema } from "./project-portal.validation"

// `/projects/invite`, outside the dashboard: any signed-in account opens an invitation. The page never holds the token,
// only the handle `src/start.ts` exchanged it for; these functions read the token from the handle's sealed cookie.

/** The handle of an invitation staged in this browser. */
export const projectInvitationFlowSchema = z.object({ invite: z.uuid() })
/**
 * Accepting: `account` is the one the page showed; with another account than the invited one, the claim's verification
 * and message (as `claim`).
 */
export const acceptProjectInvitationSchema = acceptInviteSchema
  .omit({ token: true })
  .extend({ ...projectInvitationFlowSchema.shape, account: z.string().min(1) })

/**
 * The invitation the handle stands for, as its landing page shows it. "unavailable": it is no longer open.
 * "expired-session": this browser no longer holds the token (its cookie lasts an hour), which says nothing of the
 * invitation: the email's link opens it again.
 */
export const getProjectInvitation = createServerFn()
  .middleware([projectSelfMiddleware])
  .validator(projectInvitationFlowSchema)
  .handler(async ({ context, data }) => {
    const { readProjectInvitation } = await import("./project-invitation.server")
    const token = await readProjectInvitation(data.invite)
    if (!token) return { status: "expired-session" } as const
    try {
      return { status: "open", invitation: await projectPortalApi(context).invitation({ token }) } as const
    } catch (error) {
      console.error(loggableInvitationError(error, token))
      if (projectPortalReasonOf(error) === "INVITE_NOT_FOUND") return { status: "unavailable" } as const
      throw new Error("Impossibile verificare l’invito. Riprova più tardi.")
    }
  })

/**
 * Accepts the invitation: with the invited address the viewer manages the project at once; with another account it
 * opens a claim the IT Lead decides. The cookie is cleared once the backend answered, either way for good. "unverified":
 * the backend no longer takes the account for the invited one (its address changed since the page read the invitation, or
 * another account uses it too), so accepting needs the claim's verification. "account-changed": the browser has since
 * signed in with another account than the one the page showed (in another tab), so nothing is accepted for it.
 */
export const acceptProjectInvitation = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(acceptProjectInvitationSchema)
  .handler(async ({ context, data }) => {
    if (context.session.user.sub !== data.account) return { status: "account-changed" } as const
    const { clearProjectInvitation, readProjectInvitation } = await import("./project-invitation.server")
    const token = await readProjectInvitation(data.invite)
    if (!token) return { status: "expired-session" } as const
    try {
      const result = await projectPortalApi(context).acceptInvite({
        token,
        verification: data.verification,
        message: data.message,
      })
      clearProjectInvitation(data.invite)
      return { status: "accepted", projectId: result.projectId, outcome: result.outcome } as const
    } catch (error) {
      console.error(loggableInvitationError(error, token))
      if (projectPortalReasonOf(error) === "INVITE_NOT_FOUND") {
        clearProjectInvitation(data.invite)
        return { status: "unavailable" } as const
      }
      if (projectPortalReasonOf(error) === "VERIFICATION_REQUIRED") return { status: "unverified" } as const
      // Among others, the account directory is unreachable (SERVICE_UNAVAILABLE): nothing was accepted.
      throw projectPortalFailure(
        error,
        "Impossibile accettare l’invito in questo momento. Riprova tra poco.",
        CLAIM_ERRORS
      )
    }
  })
