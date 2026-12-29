import { env } from "@/env"
import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"
import { agentPermissions } from "@/server/permissions"

import { fakePortalApi, fakePortalCreditsApi, fakePortalEventsApi, fakePortalPromotionsApi } from "./portal.fake.server"

type Context = {
  session: { accessToken: string | null; user: { sub: string; name: string; email: string } }
  agentMode: boolean
}

type Procedures<Input, Output> = {
  [P in keyof Input & keyof Output]: Input[P] extends void
    ? () => Promise<Output[P]>
    : (input: Input[P]) => Promise<Output[P]>
}
/** The backend's `associationPortal` router, one method per procedure; the agent-mode fake implements the same. */
export type PortalApi = Omit<
  Procedures<ApiInput["associationPortal"], ApiOutput["associationPortal"]>,
  // Unused by the dashboard.
  "lookup" | "delivery" | "mergePreview"
>
/** The backend's `associationPromotions` router. */
export type PortalPromotionsApi = Procedures<ApiInput["associationPromotions"], ApiOutput["associationPromotions"]>
/** The backend's `associationEvents` router. */
export type PortalEventsApi = Procedures<ApiInput["associationEvents"], ApiOutput["associationEvents"]>

export function portalApi(context: Context): PortalApi {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalApi(context.session.user, agentPermissions(env.AGENT_PERMISSIONS), env.AGENT_ASSOCIATION_ROLE)
  const portal = createBackendClient(context.session.accessToken).associationPortal
  return {
    uploadLogo: (input) => portal.uploadLogo.mutate(input),
    list: () => portal.list.query(),
    directory: () => portal.directory.query(),
    count: () => portal.count.query(),
    home: () => portal.home.query(),
    courses: () => portal.courses.query(),
    get: (input) => portal.get.query(input),
    create: (input) => portal.create.mutate(input),
    command: (input) => portal.command.mutate(input),
    invitation: (input) => portal.invitation.query(input),
    accept: (input) => portal.accept.mutate(input),
    supportContacts: () => portal.supportContacts.query(),
    setSupportContacts: (input) => portal.setSupportContacts.mutate(input),
  }
}

/** The backend's `associationEvents` router: calendar events of the associations the viewer represents or approves. */
export function portalEventsApi(context: Context): PortalEventsApi {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalEventsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const events = createBackendClient(context.session.accessToken).associationEvents
  return {
    list: (input) => events.list.query(input),
    queue: (input) => events.queue.query(input),
    approvedByMonth: (input) => events.approvedByMonth.query(input),
    get: (input) => events.get.query(input),
    create: (input) => events.create.mutate(input),
    createAsPoliNetwork: (input) => events.createAsPoliNetwork.mutate(input),
    command: (input) => events.command.mutate(input),
    uploadPoster: (input) => events.uploadPoster.mutate(input),
  }
}

/**
 * The backend's `associationPromotions` router (backend#279): promotion requests of the associations the viewer
 * represents, and the reviewers' queue, groups and checks.
 */
export function portalPromotionsApi(context: Context): PortalPromotionsApi {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalPromotionsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const promotions = createBackendClient(context.session.accessToken).associationPromotions
  return {
    list: (input) => promotions.list.query(input),
    get: (input) => promotions.get.query(input),
    queue: (input) => promotions.queue.query(input),
    create: (input) => promotions.create.mutate(input),
    command: (input) => promotions.command.mutate(input),
    checkGroups: (input) => promotions.checkGroups.query(input),
    searchGroups: (input) => promotions.searchGroups.query(input),
    searchTargetGroups: (input) => promotions.searchTargetGroups.query(input),
    firstFreeDate: (input) => promotions.firstFreeDate.query(input),
    searchExams: (input) => promotions.searchExams.query(input),
    uploadPoster: (input) => promotions.uploadPoster.mutate(input),
  }
}

export type PortalCreditsApi = Procedures<ApiInput["associationCredits"], ApiOutput["associationCredits"]>

/**
 * The backend's `associationCredits` router (backend#280): the credit rules, an association's account, and the credit
 * managers' overview, semesters, adjustments and sanctions.
 */
export function portalCreditsApi(context: Context): PortalCreditsApi {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalCreditsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const credits = createBackendClient(context.session.accessToken).associationCredits
  return {
    rules: () => credits.rules.query(),
    account: (input) => credits.account.query(input),
    overview: () => credits.overview.query(),
    saveRules: (input) => credits.saveRules.mutate(input),
    openPeriod: (input) => credits.openPeriod.mutate(input),
    adjust: (input) => credits.adjust.mutate(input),
    sanction: (input) => credits.sanction.mutate(input),
  }
}
