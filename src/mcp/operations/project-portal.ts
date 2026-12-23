import { proposalChangeSchema, proposalCreationSchema } from "@/features/project-portal/project-content"
import { logoUploadFields } from "@/features/project-portal/project-logo"
import {
  claimProject,
  getMyProjectRequest,
  getMyProjects,
  getProjectHome,
  getProjectInvites,
  getPortalProject,
  getProjectDirectory,
  getProjectSupportContacts,
  inviteProjectOwner,
  leaveProject,
  revokeProjectInvite,
  saveProjectChange,
  saveProjectCreation,
  submitProjectRequest,
  uploadProjectLogo,
  withdrawProjectRequest,
} from "@/features/project-portal/project-portal.functions"
import {
  claimSchema,
  createInviteSchema,
  inviteRefSchema,
  markDuplicateSchema,
  projectRefSchema,
  rejectSchema,
  removeOwnerSchema,
  projectSupportContactsSchema,
  requestRefSchema,
  reviewFilterSchema,
  submitSchema,
  withdrawSchema,
} from "@/features/project-portal/project-portal.validation"
import {
  getProjectOwners,
  getProjectRequest,
  getProjectRequests,
  getProjectRequestsPendingCount,
  markProjectDuplicate,
  rejectProjectRequest,
  removeProjectOwner,
  setProjectSupportContacts,
} from "@/features/project-portal/project-review.functions"

import { destructive, read, write } from "../operation"

/**
 * The Progetti portal (`web.projectPortal`): any signed-in account reads the published projects, claims one, proposes
 * a new one and follows its requests; owners propose changes to their projects. Owners hold no permission. The IT Lead
 * (`projects:review`) reads the queue, rejects, marks duplicates and manages owners. Owners and the IT Lead invite owners
 * by email. Approving (which grants ownership or puts content online), adding an owner and accepting an invitation stay
 * in the dashboard: see `MCP_EXCLUDED`.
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
  read("projects.home", getProjectHome, {
    guard: "projectSelfMiddleware",
    description:
      "What the caller should follow in the portal. items, most urgent first (urgency action, todo, info), each { kind, projectId, requestId, requestKind, title, at }: request.submitted and request.rejected (the caller's claim or new project, waiting or rejected in the last 30 days), creation.draft (a new project not sent), change.draft, change.submitted and change.rejected (the open proposal of a project the caller owns; rejected means sent back, a draft again with the IT Lead's reason), invite.pending (an open invitation to manage a project, sent to the caller's address: accepted from the email's link, never here; requestId null); other kinds may appear. projects: the projects the caller owns, each with its open proposal (change.state draft, submitted or rejected; null if none). counters: requests waiting for the IT Lead by kind (claims, creations, changes), only for the IT Lead, null otherwise.",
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
      "One of the caller's own requests (id from projects.mine), or a change proposal of a project the caller owns (openChange.id from projects.get): its verification (null once deleted: on withdrawal or closure, and 30 days after a decision), revision, and for a new project or a change its content (title, slug, descriptions, link, logo, resources) and, once sent, the base it was sent against, or while a change is a draft what the website shows now (published). Null if none.",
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
      "Take a request back one step (id and revision from projects.mine or projects.requests.mine): a claim or a new project waiting for the IT Lead, or a draft new project, is withdrawn; a change waiting for the IT Lead goes back to a draft; a draft change is discarded for every owner. Only when the user asks.",
  }),
  write("projects.creations.save", saveProjectCreation, {
    guard: "projectSelfMiddleware",
    input: proposalCreationSchema,
    description:
      "Save a new project as a draft, private to the caller until sent. id: a new UUID generated once per project and reused on every save and retry (the same save again changes nothing). content: { title (at most 160 characters), slug? (a suggestion, lowercase kebab-case with a letter; omit to have it generated), descriptionIt, descriptionEn (at most 5,000 characters each), link (http/https or null), logo (null, or the URL projects.requests.uploadLogo returned), resources: [{ kind: web|telegram|windows|macos|linux|android|ios|source, url, labelIt, labelEn }] in website order }; never a category, which only Web › Projects sets. message, verification (as in projects.claim) and either description may be empty in a draft; projects.requests.submit needs them all. revision: the draft's, from the previous save, when it exists. Only with the user's own words.",
  }),
  write("projects.changes.save", saveProjectChange, {
    guard: "projectSelfMiddleware",
    input: proposalChangeSchema,
    description:
      "Create or update the single open change proposal of a project the caller owns (projectId), shared by all its owners: content is the whole project as it should look (as projects.creations.save, without slug; read the current one with projects.get, and the draft with projects.requests.mine). startedFrom: always send the published content you started from, unchanged: the draft's published (projects.requests.mine) when a proposal is open, otherwise title, descriptionIt, descriptionEn, link, logo and resources as projects.get returned them. Fields of content equal to it follow the website; every other one is proposed. revision: the open proposal's (projects.get openChange.revision), omitted when there is none. The website keeps the published version until the IT Lead approves.",
  }),
  write("projects.requests.submit", submitProjectRequest, {
    guard: "projectSelfMiddleware",
    input: submitSchema,
    description:
      "Send a draft new project or change (id and revision from its last save) to the IT Lead. Both need the Italian and the English description. A new project also needs a message and a verification; a change must differ from what the website shows. Only when the user asks to send it.",
  }),
  write("projects.requests.uploadLogo", uploadProjectLogo, {
    guard: "projectSelfMiddleware",
    input: logoUploadFields,
    files: [{ field: "file", required: true, description: "The logo: a PNG or JPEG image (not SVG) up to 1 MiB." }],
    description:
      "Upload the logo of a saved draft (requestId: a draft new project's id, or the open change's; revision: that draft's, always send it, so that another owner's save is never replaced): it is saved in the draft at once and the draft's revision moves on, so use the returned revision for the next save, with the returned url as content.logo.",
  }),
  read("projects.invites.list", getProjectInvites, {
    guard: "projectSelfMiddleware",
    input: projectRefSchema,
    description:
      "A project's open invitations to become an owner (id, email in full, invitedBy, expiresAt, createdAt), oldest first: for its owners and the IT Lead only. Each holds one of the project's 10 owner places until it is accepted, revoked or expires.",
  }),
  write("projects.invites.create", inviteProjectOwner, {
    guard: "projectSelfMiddleware",
    input: createInviteSchema,
    description:
      "Invite an email address to manage a project the caller owns (or any project, for the IT Lead): the backend emails a link valid for 14 days. Accepted by the account that uses the address, it becomes an owner at once; accepted by another account, it becomes a claim the IT Lead decides. An address is invited to a project at most once a day, an account sends at most 20 invitations a day. Only with the address the user gave.",
  }),
  destructive("projects.invites.revoke", revokeProjectInvite, {
    guard: "projectSelfMiddleware",
    input: inviteRefSchema,
    description:
      "Revoke an open invitation (id from projects.invites.list): its link stops working at once and its owner place is freed. Only when the user asks.",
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
      "One request in the queue: the requester (account name, email, name parts and whether Auth verified the name), message, verification, decision, and the project with its owners and their addresses. A new project or a change also has content (what it proposes); a change has base (what the website showed when it was sent) and published (what it shows now: fields differing from base were edited directly since, and approval keeps them unless the proposal changes them). Null if not found.",
  }),
  read("projects.review.pendingCount", getProjectRequestsPendingCount, {
    guard: "projectReviewMiddleware",
    description: "How many requests wait for the IT Lead.",
  }),
  destructive("projects.review.reject", rejectProjectRequest, {
    guard: "projectReviewMiddleware",
    input: rejectSchema,
    description:
      "Reject a submitted request (id and revision from projects.review.get) with the reason its requester reads: a claim or a new project is closed for good, a change goes back to its owners as a draft. Only with the reason the user gave.",
  }),
  destructive("projects.review.markDuplicate", markProjectDuplicate, {
    guard: "projectReviewMiddleware",
    input: markDuplicateSchema,
    description:
      "A submitted new project (id and revision from projects.review.get) that already exists as a published project (projectId from projects.directory): the request is closed and becomes a claim on that project, with the same message and verification, waiting in the queue. If the requester already has a claim waiting on it, that one stays and no other is opened. claim: the claim now waiting, new or already there; null only when the requester already owns the project. Only when the user says which project.",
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
      "Remove one owner (sub from projects.owners.list) from a project at once; managing it again takes a new claim. All of the project's open invitations are cancelled, whoever sent them: invite again whoever is still wanted.",
  }),
]
