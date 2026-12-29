import { redirect } from "@tanstack/react-router"
import { createMiddleware } from "@tanstack/react-start"

import type { DashboardAccessState } from "@/lib/auth"
import { signInRedirect } from "@/lib/sign-in"
import {
  canModerateTelegram,
  canOpenPosts,
  canPublishPosts,
  canReviewSuggestions,
  canWritePosts,
  hasPermission,
  type Permission,
} from "@/server/permissions"

/** The session and a backend client that calls with the user's access token (RFC v3 §11). */
export const sessionMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const [{ isAgentMode, readRequestSession }, { createBackendClient }, { setResponseHeader }] = await Promise.all([
    import("@/server/auth.server"),
    import("@/server/backend.server"),
    import("@tanstack/react-start/server"),
  ])
  setResponseHeader("Cache-Control", "private, no-store")
  setResponseHeader("Vary", "Cookie")
  const session = await readRequestSession()
  return next({
    context: { session, backend: createBackendClient(session?.accessToken ?? null), agentMode: isAgentMode() },
  })
})

export const dashboardAccessMiddleware = createMiddleware({ type: "function" })
  .middleware([sessionMiddleware])
  .server(async ({ next, context }) => {
    let dashboardAccess: DashboardAccessState = { status: "unauthenticated" }
    if (context.session) {
      const { loadAccess } = await import("@/server/auth.server")
      dashboardAccess = await loadAccess(context.session, context.backend)
    }
    return next({ context: { dashboardAccess } })
  })

export const authenticatedMiddleware = createMiddleware({ type: "function" })
  .middleware([sessionMiddleware])
  .server(({ next, context }) => {
    if (!context.session) throw signInRedirect()
    return next({ context: { session: context.session } })
  })

/**
 * People › invite landing page: any signed-in account, even one without dashboard permissions, since someone new has
 * no People role yet. The single-use invite token is the proof; the backend checks it. The permissions are whatever
 * the account holds, for the views that need them once its roles arrive.
 */
export const peopleInviteMiddleware = createMiddleware({ type: "function" })
  .middleware([authenticatedMiddleware])
  .server(async ({ next, context }) => {
    const { loadAccess } = await import("@/server/auth.server")
    const access = await loadAccess(context.session, context.backend)
    return next({
      context: { user: access.user, permissions: access.status === "authorized" ? access.permissions : [] },
    })
  })

/**
 * Any account with a fresh `me.access` snapshot, with or without permissions (Associazioni is open to every signed-in
 * account). It grants nothing: every function using it must add its own `requirePermission`, and the backend checks
 * every procedure again.
 */
export const dashboardUserMiddleware = createMiddleware({ type: "function" })
  .middleware([authenticatedMiddleware])
  .server(async ({ next, context }) => {
    const { loadAccess } = await import("@/server/auth.server")
    const access = await loadAccess(context.session, context.backend)
    if (access.status !== "authorized") throw redirect({ to: "/unauthorized" })
    return next({ context: { user: access.user, permissions: access.permissions } })
  })

/** Favorites: the signed-in account's own, for anyone the dashboard admits. It grants nothing. */
export const favoritesSelfMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next }) => next())

/** Reads: the user holds `admin:access`. The backend checks the permission of every procedure on top. */
export const adminMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next, context }) => {
    if (!hasPermission(context.permissions, "admin:access")) throw redirect({ to: "/unauthorized" })
    return next()
  })

function requirePermission(permissions: readonly string[], permission: Permission) {
  if (!hasPermission(permissions, permission)) throw new Error("UNAUTHORIZED")
}

/**
 * People: the signed-in person's own area (My area), and the Capo Admin and Team Lead views the backend scopes. These
 * (and the Team ones below) start from `dashboardUserMiddleware`, as volunteers have no `admin:access`; every other
 * People middleware starts from `adminMiddleware`, like the sections the navigation shows.
 */
export const peopleSelfMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:self")
    return next()
  })

/** People: every record, admins, Capo Admins, teams and linking, with contacts and HR notes. */
export const peopleReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:read")
    return next()
  })

/** People: add and edit records, make and end admins, and set their Capo Admin of reference. */
export const peopleWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:write")
    return next()
  })

/**
 * People writes a Team Lead may make too: team memberships, and invites to their team's members. `people:write`, or a
 * Team Lead (`people:self`) on their own team, which only the backend can tell.
 */
export const peopleTeamWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next, context }) => {
    const generalAccess =
      hasPermission(context.permissions, "admin:access") && hasPermission(context.permissions, "people:write")
    if (!generalAccess) requirePermission(context.permissions, "people:self")
    return next({
      context: {
        permissions: generalAccess
          ? context.permissions
          : context.permissions.filter((permission) => permission !== "people:write"),
      },
    })
  })

/** People › Teams reads: `people:read`, or a Team Lead (`people:self`) whose own team the backend returns. */
export const peopleTeamReadMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next, context }) => {
    const generalAccess =
      hasPermission(context.permissions, "admin:access") && hasPermission(context.permissions, "people:read")
    if (!generalAccess) requirePermission(context.permissions, "people:self")
    return next({
      context: {
        permissions: generalAccess
          ? context.permissions
          : context.permissions.filter((permission) => permission !== "people:read"),
      },
    })
  })

/**
 * People's role batches (`batches.get`): whoever can make a bulk role call (People writers, Team Leads) or People
 * readers. The backend answers only the batch's caller, or People readers with `admin:access`: without it, People's
 * permissions are dropped, as for the Team views.
 */
export const peopleBatchReadMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next, context }) => {
    const general =
      hasPermission(context.permissions, "admin:access") &&
      (hasPermission(context.permissions, "people:read") || hasPermission(context.permissions, "people:write"))
    if (!general) requirePermission(context.permissions, "people:self")
    return next({
      context: {
        permissions: general
          ? context.permissions
          : context.permissions.filter((permission) => permission !== "people:read" && permission !== "people:write"),
      },
    })
  })

/** People: appoint Capo Admins and Team Leads. */
export const peopleAppointMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:appoint")
    return next()
  })

/** People: search the IdP's accounts, and link or unlink one by hand. Linking hands the account the record's roles. */
export const peopleLinkMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:link")
    return next()
  })

/**
 * People: delete a record that never became real (never linked, no role ever sent to PoliNetwork Auth). Destructive and
 * rare, so separate from `people:write`.
 */
export const peopleDeleteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "people:delete")
    return next()
  })

/** People › Soci: the Libro Soci, its bookkeeping data and the Soci group's accounts without a record. */
export const sociReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "soci:read")
    return next()
  })

/**
 * People › Soci: admit a socio (a new Microsoft 365 account in Soci, then the record), register an account already in
 * Soci, edit the bookkeeping data and change a member number.
 */
export const sociWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "soci:write")
    return next()
  })

/** Telegram grants: create and interrupt. */
export const grantsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "tg:grants:manage")
    return next()
  })

/** Telegram groups: hide and leave. */
export const telegramGroupsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "tg:groups:manage")
    return next()
  })

/** WhatsApp groups: create, edit, delete, hide. */
export const whatsappGroupsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "wa:groups:manage")
    return next()
  })

/** Group labels: create, edit, delete, tag and untag groups. */
export const labelsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "groups:labels:write")
    return next()
  })

/**
 * Suggestions about groups: accept and reject them, with any of the permissions behind them. The backend lists only those
 * the account may decide and checks the permission each one needs.
 */
export const groupSuggestionsReviewMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    if (!canReviewSuggestions(context.permissions)) throw new Error("UNAUTHORIZED")
    return next()
  })

/** The blog's posts: whoever may write or publish one. The backend decides which posts, and what they may do to each. */
export const postsReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    if (!canOpenPosts(context.permissions)) throw new Error("UNAUTHORIZED")
    return next()
  })

/** Creating posts and writing their drafts. */
export const postsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    if (!canWritePosts(context.permissions)) throw new Error("UNAUTHORIZED")
    return next()
  })

/** What waits for a review, and what comes of it: publishing posts, sending them back, taking them offline. */
export const postsReviewMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    if (!canPublishPosts(context.permissions)) throw new Error("UNAUTHORIZED")
    return next()
  })

/** The blog's tags. */
export const postsManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "web:posts:manage")
    return next()
  })

/** Website content: projects, associations, freshman guides, FAQs. */
export const webContentWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "web:content:write")
    return next()
  })

/** Group-link reports: list, resolve, dismiss (the backend requires the permission to read them too). */
export const reportsManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "web:reports:manage")
    return next()
  })

/** Microsoft 365: read the directory without modifying users or groups. */
export const azureMembersReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "azure:members:read")
    return next()
  })

/** Microsoft 365: list the groups and their members. */
export const azureGroupsReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "azure:groups:read")
    return next()
  })

/** CIE signatures: see and sign the requests that involve the user. */
export const esignReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "esign:sign")
    return next()
  })

/** CIE signatures: start or cancel one's own signature, decline a request. */
export const esignSignWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "esign:sign")
    return next()
  })

/** CIE signatures: choose which roles and permissions may use each drive. */
export const esignDrivesManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "esign:sign")
    requirePermission(context.permissions, "esign:drives:manage")
    return next()
  })

/** CIE signatures: upload documents, browse the shared drive, create, cancel and redeliver requests. */
export const esignRequestsManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "esign:sign")
    requirePermission(context.permissions, "esign:requests:manage")
    return next()
  })

/**
 * Telegram moderation: see the bot's cards and press their buttons, with any of the permissions behind them. The
 * backend and the bot check the one each button needs.
 */
export const telegramModerationManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    if (!canModerateTelegram(context.permissions)) throw new Error("UNAUTHORIZED")
    return next()
  })

/** Telegram moderation: the log of bans, kicks and mutes. */
export const telegramModerationLogReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "tg:audit:read")
    return next()
  })

/** Audit log: every change made through the backend. */
export const auditReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "audit:read")
    return next()
  })

/** Switches: turn backend features on and off (Master Admins), on a page `audit:read` opens. */
export const switchesManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "audit:read")
    requirePermission(context.permissions, "switches:manage")
    return next()
  })

/**
 * Regolamenti, one draft at a time: anyone the dashboard admits, since per-draft access (assignments, deleghe) is
 * backend data the backend checks on every call. Assignees and delegates have no `admin:access`.
 */
export const regulationsAssigneeMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next }) => next())

/** Regolamenti: documents, published versions and every draft. */
export const regulationsReadMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "regulations:read")
    return next()
  })

/** Regolamenti: create drafts, assign members, merge, send to approval and back. */
export const regulationsWriteMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "regulations:write")
    return next()
  })

/** Regolamenti: record the approval, "Emana e notifica", regenerate the differences. */
export const regulationsManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "regulations:manage")
    return next()
  })

/** Regolamenti: the Segretario's deleghe to rectify. */
export const regulationsRectifyMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "regulations:rectify")
    return next()
  })

/**
 * The search, one kind at a time: anyone the dashboard admits, since what each account may search differs. Its function
 * applies the rule of the kind's own section before it reads anything.
 */
export const searchReadMiddleware = createMiddleware({ type: "function" })
  .middleware([dashboardUserMiddleware])
  .server(({ next }) => next())

/**
 * Association portal: open to every signed-in account, so anyone can apply. Representatives act on their associations
 * by their approved representation alone, which the backend checks on every call.
 */
export const associationSelfMiddleware = createMiddleware({ type: "function" })
  .middleware([authenticatedMiddleware])
  .server(({ next }) => next())

/** Association portal: approve registrations, access requests and representatives (the Direttivo). */
export const associationReviewMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "associations:review")
    return next()
  })

/**
 * Association portal: review promotion requests (RRI reg. 4 art. 7 c. 9: the Direttivo or a commission it delegates
 * to). Its own permission: `associations:review` alone does not open it.
 */
export const associationPromotionReviewMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "associations:promotions:review")
    return next()
  })

/**
 * Association portal: manage promotion credits (RRI reg. 4 art. 7): the rules, the semesters' grants, adjustments and
 * sanctions. The Direttivo; the backend checks the permission again on every call.
 */
export const associationCreditsManageMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "associations:credits:manage")
    return next()
  })

/**
 * Progetti portal: open to every signed-in account, so anyone can see the projects and claim one. Owners hold no
 * permission: the backend checks ownership on every call.
 */
export const projectSelfMiddleware = createMiddleware({ type: "function" })
  .middleware([authenticatedMiddleware])
  .server(({ next }) => next())

/** Progetti portal: decide requests, manage owners and the projects' Recapiti (the IT Lead). */
export const projectReviewMiddleware = createMiddleware({ type: "function" })
  .middleware([adminMiddleware])
  .server(({ next, context }) => {
    requirePermission(context.permissions, "projects:review")
    return next()
  })
