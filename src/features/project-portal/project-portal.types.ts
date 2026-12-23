import type { ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

/*
 * The Progetti portal's types (`web.projectPortal`), from the backend's `AppRouter` in `@polinetwork/backend`. The
 * inputs the dashboard validates are in `project-portal.validation.ts`; agent mode answers from
 * `project-portal.fake.server.ts`, typed by the same router.
 */

type Output = ApiOutput["web"]["projectPortal"]
/** The account was removed from the project's owners after the invitation was sent. Missing before PoliNetworkOrg/backend#291. */
type RemovedOwner = { removedOwner?: boolean }

/** Decides claims, new projects and proposals, together with `admin:access`. Only the IT Lead role holds it. */
export const PROJECT_REVIEW_PERMISSION = "projects:review"
/** Owners per project, open invitations included. */
export const MAX_PROJECT_OWNERS = 10
/** How long an invitation to become an owner can be accepted. */
export const PROJECT_INVITE_DAYS = 14
/** Invitations an account may send in a day, across projects. */
export const MAX_DAILY_PROJECT_INVITES = 20
/** New projects an account may have open at once, drafts and waiting ones together. */
export const MAX_OPEN_CREATIONS = 10
/** An owner-uploaded logo: PNG or JPEG only, checked by its bytes. */
export const MAX_PROJECT_LOGO_BYTES = 1024 * 1024

/**
 * Why a call failed, in `error.data.reason`; the message says the same in English. The package types `reason` as `any`,
 * so this list is written here: a reason it lacks gets the generic message (`project-portal-errors.ts`).
 */
export const PROJECT_PORTAL_REASONS = [
  /** The account already owns the project. */
  "ALREADY_OWNER",
  /** The account already has a claim on the project waiting for the IT Lead. */
  "CLAIM_OPEN",
  /** The project already has the maximum number of owners. */
  "OWNER_LIMIT",
  /** The request was already decided, withdrawn or closed. */
  "REQUEST_DECIDED",
  /** The request changed since it was read: reload it. */
  "STALE_REVISION",
  /** The account does not own the project (or the owner to remove is not one). */
  "NOT_OWNER",
  "PROJECT_NOT_FOUND",
  /** No such request, or not one the caller may read. */
  "REQUEST_NOT_FOUND",
  /** The verification names a contact that is not one of the projects' Recapiti (any more). */
  "UNLISTED_CONTACT",
  /** No PoliNetwork account uses the address given to add an owner. */
  "ACCOUNT_NOT_FOUND",
  /** Another project already uses the slug. */
  "DUPLICATE_SLUG",
  /** The logo is not a PNG or JPEG image (by its bytes, whatever its declared type), or cannot be read. */
  "INVALID_LOGO_TYPE",
  /** The logo is larger than 1 MiB. */
  "LOGO_TOO_LARGE",
  /**
   * The content names a logo that is neither one uploaded for this request (`uploadLogo`) nor, for a change, the
   * project's current one.
   */
  "LOGO_NOT_UPLOADED",
  /** The request was sent to the IT Lead: a change is withdrawn back to a draft before it is edited again. */
  "REQUEST_SUBMITTED",
  /** A new project is sent without a verification. */
  "VERIFICATION_REQUIRED",
  /** A new project is sent without a message for the IT Lead. */
  "MESSAGE_REQUIRED",
  /** A new project or a change is sent with an empty Italian or English description. */
  "DESCRIPTION_REQUIRED",
  /** The proposal changes nothing of what the website shows. */
  "NO_CHANGES",
  /** The account already has as many new projects open (drafts or waiting) as it may. */
  "OPEN_REQUEST_LIMIT",
  /** No open invitation has this token: it expired, was revoked or used, or its project was deleted. */
  "INVITE_NOT_FOUND",
  /** The project already has an open invitation to this address. */
  "INVITE_OPEN",
  /**
   * This address was invited to the project in the last day, or the account sent as many invitations today as it may
   * (`MAX_DAILY_PROJECT_INVITES`). A tRPC `TOO_MANY_REQUESTS`.
   */
  "INVITE_LIMIT",
  /** Several PoliNetwork accounts use the address: it doesn't say which one is meant. */
  "ACCOUNT_AMBIGUOUS",
  /** The account was merged into another one: sign in again before continuing. */
  "ACCOUNT_MERGED",
  /** PoliNetwork Auth's directory of accounts cannot be read now: try again later. A tRPC `SERVICE_UNAVAILABLE`. */
  "DIRECTORY_UNAVAILABLE",
] as const
export type ProjectPortalReason = (typeof PROJECT_PORTAL_REASONS)[number]

/** The projects, each with whether anyone manages it: who does is shown only to its owners and to the IT Lead. */
export type ProjectDirectory = Output["directory"]
/**
 * A project as the viewer reads it. `mine`: the viewer owns it. `owners`: for its owners and the IT Lead only, null for
 * everyone else. `openChange`: the project's open proposal, for its owners only. `openClaim`: the viewer's claim still
 * waiting for the IT Lead.
 */
export type ProjectDetail = Output["get"]
export type ProjectOwner = NonNullable<ProjectDetail["owners"]>[number]
export type ProjectOwnerSource = ProjectOwner["source"]
/** The IT Lead's view of an owner: also the account's address, to tell accounts apart. */
export type ProjectReviewOwner = Output["owners"]["list"][number]
export type ProjectResourceKind = ProjectDetail["resources"][number]["kind"]

/** The viewer's projects and requests, newest first. */
export type ProjectMine = Output["mine"]
/**
 * A request as its requester reads it. `projectId`: null for a creation not yet approved, and once the project is
 * deleted. `proposedTitle`: null for a claim. `verification`: null once the request no longer waits (cleared at once when
 * it is withdrawn or closed, 30 days after it is approved or rejected). `decisionReason`: the IT Lead's reason for a
 * rejection, or why the request was closed.
 */
export type MyProjectRequest = ProjectMine["requests"][number]
export type ProjectRequestKind = MyProjectRequest["kind"]
export type ProjectRequestStatus = MyProjectRequest["status"]
/**
 * A request with what it proposes: for its requester, and for a change also for the project's owners, who share it.
 * `content`: null for a claim. `base`: for a submitted or decided change, the published content it was sent against.
 * `duplicateOf`: for a creation the IT Lead found to be an existing project, that project, now claimed. `published`: for a
 * change still a draft, what the website shows now, which the editor sends back as `startedFrom`.
 */
export type ProjectRequestDetail = Output["request"]
/** The projects' Recapiti: where a requester writes to prove a project is theirs. None until the IT Lead sets them. */
export type ProjectSupportContacts = Output["supportContacts"]

/** A request in the IT Lead's queue: never the verification, which only the detail returns. */
export type ProjectReviewItem = Output["review"]["list"][number]
/**
 * A request as the IT Lead reads it. `project`: as it is now, with its owners; null once deleted (or for a creation not
 * yet approved). `published`: for a change, what the website shows now, which direct edits may have changed since `base`.
 * `invite`: for a claim opened by accepting an invitation with an account that doesn't use the invited address.
 */
type ReviewDetail = Output["review"]["get"]
export type ProjectReviewDetail = Omit<ReviewDetail, "invite"> & {
  invite: (NonNullable<ReviewDetail["invite"]> & RemovedOwner) | null
}

/** An open invitation, for the project's owners and the IT Lead, with the invited address in full. */
export type ProjectInvite = Output["invites"]["list"][number]
/**
 * What the landing page shows of an invitation: never the token or the full address (`email` is masked).
 * `addressMatches`: the signed-in account uses the invited address, so accepting makes it an owner at once; otherwise
 * accepting opens a claim for the IT Lead, with a verification. `mine`: the viewer already owns the project.
 */
export type ProjectInvitation = Output["invitation"] & RemovedOwner
/** `owner`: the viewer manages the project now. `claim`: the IT Lead decides `request`. */
export type ProjectInviteAcceptance = Output["invites"]["accept"]

/**
 * The account's Home. `items`: by urgency, then newest first. `projects`: the ones the viewer owns, by title, with their
 * open proposal. `counters`: for the IT Lead only, requests waiting by kind.
 */
export type ProjectHome = Output["home"]
export type ProjectHomeItem = ProjectHome["items"][number]
/**
 * - `request.submitted`: the viewer's claim or new project, waiting for the IT Lead.
 * - `request.rejected`: the viewer's claim or new project, rejected in the last 30 days (`decisionReason` says why).
 * - `creation.draft`: a new project the viewer started and hasn't sent.
 * - `change.draft`: a proposal for one of the viewer's projects, not sent yet.
 * - `change.submitted`: a proposal for one of the viewer's projects, waiting for the IT Lead.
 * - `change.rejected`: a proposal for one of the viewer's projects the IT Lead sent back, a draft again with its reason.
 * - `invite.pending`: an open invitation to manage a project, sent to the viewer's address. The link to accept it is only
 *   in the email (`requestId` is null); accepted with this account, it makes the viewer an owner at once.
 */
export type ProjectHomeItemKind = ProjectHomeItem["kind"]
/**
 * How soon an item needs the viewer, in the order the Home lists them: `action` waits on them (a proposal sent back),
 * `todo` is theirs to finish (a draft), `info` waits on someone else or only reports an outcome.
 */
export type ProjectHomeUrgency = ProjectHomeItem["urgency"]
/** Where a project's proposal stands: `rejected` is a draft the IT Lead sent back, with its `decisionReason`. */
export type ProjectChangeState = NonNullable<ProjectHome["projects"][number]["change"]>["state"]

export const PROJECT_REQUEST_KINDS = everyMember<ProjectRequestKind>()(["claim", "creation", "change"])
export const PROJECT_REQUEST_STATUSES = everyMember<ProjectRequestStatus>()([
  "draft",
  "submitted",
  "approved",
  "rejected",
  "withdrawn",
  "closed",
])
export const PROJECT_RESOURCE_KINDS = everyMember<ProjectResourceKind>()([
  "web",
  "telegram",
  "windows",
  "macos",
  "linux",
  "android",
  "ios",
  "source",
])
export const PROJECT_HOME_ITEM_KINDS = everyMember<ProjectHomeItemKind>()([
  "request.submitted",
  "request.rejected",
  "creation.draft",
  "change.draft",
  "change.submitted",
  "change.rejected",
  "invite.pending",
])
