import { createServerFn } from "@tanstack/react-start"

import { projectSelfMiddleware } from "@/server/auth.middleware"

import { CLAIM_ERRORS, projectPortalFailure, projectPortalReasonOf } from "./project-portal-errors"
import { projectPortalApi } from "./project-portal.api.server"
import { claimSchema, projectRefSchema, requestRefSchema, withdrawSchema } from "./project-portal.contract"

// Every signed-in account opens the portal. The backend decides ownership and what each account reads.

/** Every published project, without its category: whether it has owners, whether the viewer is one. */
export const getProjectDirectory = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).directory())
/** The viewer's projects and requests. */
export const getMyProjects = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).mine())
/** One project; null when it doesn't exist (any more). Owners and the IT Lead also read its owners. */
export const getPortalProject = createServerFn()
  .middleware([projectSelfMiddleware])
  .validator(projectRefSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).get(data)
    } catch (error) {
      console.error(error)
      if (projectPortalReasonOf(error) === "PROJECT_NOT_FOUND") return null
      throw error
    }
  })
/** One of the viewer's own requests, with its verification. */
export const getMyProjectRequest = createServerFn()
  .middleware([projectSelfMiddleware])
  .validator(requestRefSchema)
  .handler(({ context, data }) => projectPortalApi(context).request(data))
/** The projects' Recapiti, set by the IT Lead: where a requester can write to prove a project is theirs. */
export const getProjectSupportContacts = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).supportContacts())

/** Asks the IT Lead to make the viewer an owner of a project. */
export const claimProject = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(claimSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).claim(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile inviare la richiesta. Ricarica la pagina e riprova.", CLAIM_ERRORS)
    }
  })
/** The requester takes back a claim the IT Lead hasn't decided yet. */
export const withdrawProjectRequest = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(withdrawSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).withdraw(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile ritirare la richiesta. Ricarica la pagina e riprova.")
    }
  })
/** The viewer stops managing the project, at once. */
export const leaveProject = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(projectRefSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).leave(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile lasciare il progetto. Ricarica la pagina e riprova.")
    }
  })
