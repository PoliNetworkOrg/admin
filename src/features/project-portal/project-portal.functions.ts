import { createServerFn } from "@tanstack/react-start"

import { projectSelfMiddleware } from "@/server/auth.middleware"

import { proposalChangeSchema, proposalCreationSchema } from "./project-content"
import { projectLogoBytesMatch, projectLogoFormSchema, PROJECT_LOGO_TYPE_ERROR } from "./project-logo"
import { CLAIM_ERRORS, projectPortalFailure, projectPortalReasonOf, tooManyUploads } from "./project-portal-errors"
import { projectPortalApi } from "./project-portal.api.server"
import {
  claimSchema,
  createInviteSchema,
  inviteRefSchema,
  projectRefSchema,
  requestRefSchema,
  submitSchema,
  withdrawSchema,
} from "./project-portal.validation"

// Every signed-in account opens the portal. The backend decides ownership and what each account reads.

/** Every published project, without its category: whether it has owners, whether the viewer is one. */
export const getProjectDirectory = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).directory())
/** The viewer's projects and requests. */
export const getMyProjects = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).mine())
/**
 * The viewer's Home: their projects with their open proposal, what to follow on their requests and proposals, and for
 * the IT Lead alone the requests waiting, by kind.
 */
export const getProjectHome = createServerFn()
  .middleware([projectSelfMiddleware])
  .handler(({ context }) => projectPortalApi(context).home())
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
/**
 * One of the viewer's own requests, with its verification and what it proposes; a change for every owner of its
 * project. Null when there is none the viewer may read (a new project's id before its first save).
 */
export const getMyProjectRequest = createServerFn()
  .middleware([projectSelfMiddleware])
  .validator(requestRefSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).request(data)
    } catch (error) {
      console.error(error)
      if (projectPortalReasonOf(error) === "REQUEST_NOT_FOUND") return null
      throw error
    }
  })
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
/**
 * Takes a request back one step: a claim or a new project is withdrawn, a change waiting for the IT Lead goes back to
 * a draft, and a draft change is discarded.
 */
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

/** Saves a new project as a draft under the id the page generated when it opened: a retry finds the same draft. */
export const saveProjectCreation = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(proposalCreationSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).saveCreation(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile salvare la bozza. Ricarica la pagina e riprova.")
    }
  })
/** Creates or updates the project's single open proposal; owners only (the backend checks). */
export const saveProjectChange = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(proposalChangeSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).saveChange(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile salvare la proposta. Ricarica la pagina e riprova.")
    }
  })
/** Sends a draft new project or change to the IT Lead. */
export const submitProjectRequest = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(submitSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).submit(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile inviare la proposta. Ricarica la pagina e riprova.")
    }
  })
/** A draft's logo, PNG or JPEG up to 1 MiB, saved in the draft at once: the page adopts the revision it returns. */
export const uploadProjectLogo = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(projectLogoFormSchema)
  .handler(async ({ context, data }) => {
    const file = data.get("file")
    if (!(file instanceof File) || !(await projectLogoBytesMatch(file))) throw new Error(PROJECT_LOGO_TYPE_ERROR)
    try {
      return await projectPortalApi(context).uploadLogo(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(
        error,
        tooManyUploads(error)
          ? "Troppi caricamenti del logo. Riprova più tardi."
          : "Impossibile caricare il logo. Riprova."
      )
    }
  })

// Invitations to become an owner: any owner of the project, or the IT Lead, invites and revokes (the backend checks).

/** The project's open invitations, oldest first, with the invited addresses: for its owners and the IT Lead. */
export const getProjectInvites = createServerFn()
  .middleware([projectSelfMiddleware])
  .validator(projectRefSchema)
  .handler(({ context, data }) => projectPortalApi(context).invites(data))
/**
 * Invites an address to manage the project for 14 days: the backend emails the link, and the invitation holds one of
 * the project's owner places until it is accepted, revoked or expires.
 */
export const inviteProjectOwner = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(createInviteSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).invite(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile inviare l’invito. Ricarica la pagina e riprova.")
    }
  })
/** Revokes an open invitation: its link stops working at once. */
export const revokeProjectInvite = createServerFn({ method: "POST" })
  .middleware([projectSelfMiddleware])
  .validator(inviteRefSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).revokeInvite(data)
    } catch (error) {
      console.error(error)
      throw projectPortalFailure(error, "Impossibile revocare l’invito. Ricarica la pagina e riprova.")
    }
  })
