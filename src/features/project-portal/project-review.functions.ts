import { createServerFn } from "@tanstack/react-start"

import { projectReviewMiddleware } from "@/server/auth.middleware"

import { projectPortalError, projectPortalReasonOf } from "./project-portal-errors"
import { projectPortalApi } from "./project-portal.api.server"
import {
  addOwnerSchema,
  approveSchema,
  projectRefSchema,
  projectSupportContactsSchema,
  rejectSchema,
  removeOwnerSchema,
  requestRefSchema,
  reviewFilterSchema,
} from "./project-portal.contract"

// The IT Lead (`admin:access` and `projects:review`) decides requests and manages owners; `web:content:write` alone
// decides nothing. The backend checks both permissions on every call.

/** The queue: submitted requests first, oldest first, then the decided ones, newest first. */
export const getProjectRequests = createServerFn()
  .middleware([projectReviewMiddleware])
  .validator(reviewFilterSchema)
  .handler(({ context, data }) => projectPortalApi(context).reviewList(data))
/** A request with how its requester proves the project is theirs, and the project's owners; null when not found. */
export const getProjectRequest = createServerFn()
  .middleware([projectReviewMiddleware])
  .validator(requestRefSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).reviewGet(data)
    } catch (error) {
      console.error(error)
      if (projectPortalReasonOf(error) === "REQUEST_NOT_FOUND") return null
      throw error
    }
  })
/** Requests waiting for the IT Lead, for the navigation's counter. */
export const getProjectRequestsPendingCount = createServerFn()
  .middleware([projectReviewMiddleware])
  .handler(({ context }) => projectPortalApi(context).pendingCount())
/** A project's owners, with their addresses, for the Owner card. */
export const getProjectOwners = createServerFn()
  .middleware([projectReviewMiddleware])
  .validator(projectRefSchema)
  .handler(({ context, data }) => projectPortalApi(context).owners(data))

/** Approves a claim: its requester becomes an owner at once. */
export const approveProjectRequest = createServerFn({ method: "POST" })
  .middleware([projectReviewMiddleware])
  .validator(approveSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).approve(data)
    } catch (error) {
      console.error(error)
      throw new Error(projectPortalError(error, "Impossibile approvare la richiesta. Ricarica la pagina e riprova."))
    }
  })
/** Rejects a request, with the reason its requester reads. */
export const rejectProjectRequest = createServerFn({ method: "POST" })
  .middleware([projectReviewMiddleware])
  .validator(rejectSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).reject(data)
    } catch (error) {
      console.error(error)
      throw new Error(projectPortalError(error, "Impossibile rifiutare la richiesta. Ricarica la pagina e riprova."))
    }
  })
/** Replaces the projects' Recapiti, apart from the associations' ones. */
export const setProjectSupportContacts = createServerFn({ method: "POST" })
  .middleware([projectReviewMiddleware])
  .validator(projectSupportContactsSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).setSupportContacts(data)
    } catch (error) {
      console.error(error)
      throw new Error(projectPortalError(error, "Impossibile salvare i recapiti. Ricarica la pagina e riprova."))
    }
  })
/** Makes the account that uses the address an owner at once; a claim it had waiting is approved with it. */
export const addProjectOwner = createServerFn({ method: "POST" })
  .middleware([projectReviewMiddleware])
  .validator(addOwnerSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).addOwner(data)
    } catch (error) {
      console.error(error)
      throw new Error(projectPortalError(error, "Impossibile aggiungere l’owner. Ricarica la pagina e riprova."))
    }
  })
export const removeProjectOwner = createServerFn({ method: "POST" })
  .middleware([projectReviewMiddleware])
  .validator(removeOwnerSchema)
  .handler(async ({ context, data }) => {
    try {
      return await projectPortalApi(context).removeOwner(data)
    } catch (error) {
      console.error(error)
      throw new Error(projectPortalError(error, "Impossibile rimuovere l’owner. Ricarica la pagina e riprova."))
    }
  })
