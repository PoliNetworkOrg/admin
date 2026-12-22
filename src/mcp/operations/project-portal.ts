import {
  claimSchema,
  projectRefSchema,
  rejectSchema,
  removeOwnerSchema,
  projectSupportContactsSchema,
  requestRefSchema,
  reviewFilterSchema,
  withdrawSchema,
} from "@/features/project-portal/project-portal.contract"
import {
  claimProject,
  getMyProjectRequest,
  getMyProjects,
  getPortalProject,
  getProjectDirectory,
  getProjectSupportContacts,
  leaveProject,
  withdrawProjectRequest,
} from "@/features/project-portal/project-portal.functions"
import {
  getProjectOwners,
  getProjectRequest,
  getProjectRequests,
  getProjectRequestsPendingCount,
  rejectProjectRequest,
  removeProjectOwner,
  setProjectSupportContacts,
} from "@/features/project-portal/project-review.functions"

import { destructive, read, write } from "../operation"

/**
 * The Progetti portal (`web.projectPortal`): any signed-in account reads the published projects, claims one and follows
 * its requests; owners hold no permission. The IT Lead (`projects:review`) reads the queue, rejects and manages owners.
 * Granting ownership (approving a claim, adding an owner) stays in the dashboard: see `MCP_EXCLUDED`.
 */
export const projectPortalOperations = [
  read("projects.directory", getProjectDirectory, {
    guard: "projectSelfMiddleware",
    description:
      "Every project published on the website (id, title, slug, descriptions, logo, link), without its category: hasOwners says whether anyone manages it, mine whether the caller does, openClaim the caller's claim waiting for the IT Lead (null if none).",
  }),
  read("projects.mine", getMyProjects, {
    guard: "projectSelfMiddleware",
    description:
      "The projects the caller manages (source: how they became an owner; since) and their requests, newest first, each with its status (draft, submitted, approved, rejected, withdrawn, closed), message, verification and the IT Lead's decisionReason.",
  }),
  read("projects.get", getPortalProject, {
    guard: "projectSelfMiddleware",
    input: projectRefSchema,
    description:
      "One project (projectId from projects.directory) with its links and downloads; owners (names) only for its owners and the IT Lead, null for everyone else. Null if it doesn't exist.",
  }),
  read("projects.requests.mine", getMyProjectRequest, {
    guard: "projectSelfMiddleware",
    input: requestRefSchema,
    description:
      "One of the caller's own requests (id from projects.mine), with its verification (null once deleted: on withdrawal or closure, and 30 days after a decision).",
  }),
  read("projects.supportContacts.get", getProjectSupportContacts, {
    guard: "projectSelfMiddleware",
    description:
      "The projects' Recapiti (emails and WhatsApp numbers, set by the IT Lead): a claim's verification may name one of them as where the requester writes.",
  }),
  write("projects.claim", claimProject, {
    guard: "projectSelfMiddleware",
    input: claimSchema,
    description:
      "Ask the IT Lead to make the caller an owner of a project (projectId from projects.directory). message: who they are and why the project is theirs, read only by the IT Lead. verification: { method: email, email } or { method: phone, phone } to be contacted, or { method: message, channel: email|whatsapp, to } naming one of projects.supportContacts.get, where the user then writes. Only with the user's own words for both.",
  }),
  write("projects.requests.withdraw", withdrawProjectRequest, {
    guard: "projectSelfMiddleware",
    input: withdrawSchema,
    description:
      "Withdraw one of the caller's claims still waiting for the IT Lead (id and revision from projects.mine); a new claim can be sent afterwards.",
  }),
  destructive("projects.leave", leaveProject, {
    guard: "projectSelfMiddleware",
    input: projectRefSchema,
    description:
      "The caller stops managing a project at once, even as its last owner; managing it again takes a new claim the IT Lead approves.",
  }),

  // The IT Lead.
  read("projects.review.list", getProjectRequests, {
    guard: "projectReviewMiddleware",
    input: reviewFilterSchema,
    description:
      "The IT Lead's queue, optionally by kind (claim, creation, change) and status: submitted requests first, oldest first, then up to 300 decided ones, newest first. Without verifications: read one with projects.review.get.",
  }),
  read("projects.review.get", getProjectRequest, {
    guard: "projectReviewMiddleware",
    input: requestRefSchema,
    description:
      "One request in the queue: the requester (account name, email, name parts and whether Auth verified the name), message, verification, decision, and the project with its owners and their addresses. Null if not found.",
  }),
  read("projects.review.pendingCount", getProjectRequestsPendingCount, {
    guard: "projectReviewMiddleware",
    description: "How many requests wait for the IT Lead.",
  }),
  destructive("projects.review.reject", rejectProjectRequest, {
    guard: "projectReviewMiddleware",
    input: rejectSchema,
    description:
      "Reject a submitted claim (id and revision from projects.review.get) with the reason its requester reads; can't be reopened. Only with the reason the user gave.",
  }),
  write("projects.review.setSupportContacts", setProjectSupportContacts, {
    guard: "projectReviewMiddleware",
    input: projectSupportContactsSchema,
    description:
      "Replace the projects' Recapiti (up to 5 emails and 5 WhatsApp numbers in international format), apart from the associations' ones: read them with projects.supportContacts.get and send the whole lists.",
  }),
  read("projects.owners.list", getProjectOwners, {
    guard: "projectReviewMiddleware",
    input: projectRefSchema,
    description:
      "A project's owners with their accounts' addresses, how each became an owner (source), since when and who added them.",
  }),
  destructive("projects.owners.remove", removeProjectOwner, {
    guard: "projectReviewMiddleware",
    input: removeOwnerSchema,
    description:
      "Remove one owner (sub from projects.owners.list) from a project at once; managing it again takes a new claim.",
  }),
]
