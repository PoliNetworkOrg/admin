import { z } from "zod"

import { env } from "@/env"
import { createUntypedBackendClient } from "@/server/backend.server"
import { agentPermissions } from "@/server/permissions"

import * as C from "./portal.contract"
import { fakePortalApi, fakePortalCreditsApi, fakePortalEventsApi, fakePortalPromotionsApi } from "./portal.fake.server"

type Context = {
  session: { accessToken: string | null; user: { sub: string; name: string; email: string } }
  agentMode: boolean
}
export function portalApi(context: Context) {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalApi(context.session.user, agentPermissions(env.AGENT_PERMISSIONS), env.AGENT_ASSOCIATION_ROLE)
  const client = createUntypedBackendClient(context.session.accessToken)
  return {
    uploadLogo: async (input: FormData) =>
      z.object({ url: C.httpUrl }).parse(await client.mutation("associationPortal.uploadLogo", input)),
    list: async () => C.dashboardSchema.parse(await client.query("associationPortal.list")),
    directory: async () => C.directorySchema.parse(await client.query("associationPortal.directory")),
    home: async () => C.homeSchema.parse(await client.query("associationPortal.home")),
    courses: async () => C.courseCatalogueSchema.parse(await client.query("associationPortal.courses")),
    get: async (input: z.infer<typeof C.refSchema>) =>
      C.detailSchema.parse(await client.query("associationPortal.get", input)),
    create: async (input: z.infer<typeof C.createSchema>) =>
      C.refSchema.parse(await client.mutation("associationPortal.create", input)),
    command: async (input: C.Command) => C.refSchema.parse(await client.mutation("associationPortal.command", input)),
    invitation: async (input: z.infer<typeof C.inviteSchema>) =>
      C.invitationSchema.parse(await client.query("associationPortal.invitation", input)),
    accept: async (input: z.infer<typeof C.inviteSchema>) =>
      C.refSchema.parse(await client.mutation("associationPortal.accept", input)),
    supportContacts: async () => C.supportContactsSchema.parse(await client.query("associationPortal.supportContacts")),
    setSupportContacts: async (input: C.SupportContacts) =>
      C.supportContactsSchema.parse(await client.mutation("associationPortal.setSupportContacts", input)),
  }
}

/** The backend's `associationEvents` router: calendar events of the associations the viewer represents or approves. */
export function portalEventsApi(context: Context) {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalEventsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const client = createUntypedBackendClient(context.session.accessToken)
  return {
    list: async (input: z.infer<typeof C.eventListSchema>) =>
      C.calendarEventListSchema.parse(await client.query("associationEvents.list", input)),
    queue: async (input: z.infer<typeof C.eventQueueSchema>) =>
      C.calendarEventListSchema.parse(await client.query("associationEvents.queue", input)),
    get: async (input: z.infer<typeof C.refSchema>) =>
      C.calendarEventSchema.parse(await client.query("associationEvents.get", input)),
    create: async (input: z.infer<typeof C.eventCreateSchema>) =>
      C.refSchema.parse(await client.mutation("associationEvents.create", input)),
    createAsPoliNetwork: async (input: z.infer<typeof C.eventCreateAsPoliNetworkSchema>) =>
      C.refSchema.parse(await client.mutation("associationEvents.createAsPoliNetwork", input)),
    command: async (input: C.EventCommand) =>
      C.refSchema.parse(await client.mutation("associationEvents.command", input)),
    uploadPoster: async (input: FormData) =>
      z.object({ url: C.httpUrl }).parse(await client.mutation("associationEvents.uploadPoster", input)),
  }
}

/**
 * The backend's `associationPromotions` router (backend#243): promotion requests of the associations the viewer
 * represents, and the reviewers' queue, groups and checks.
 */
export function portalPromotionsApi(context: Context) {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalPromotionsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const client = createUntypedBackendClient(context.session.accessToken)
  return {
    list: async (input: z.infer<typeof C.promotionListInputSchema>) =>
      C.promotionListSchema.parse(await client.query("associationPromotions.list", input)),
    get: async (input: z.infer<typeof C.refSchema>) =>
      C.promotionSchema.parse(await client.query("associationPromotions.get", input)),
    queue: async (input: C.PromotionQueueFilter) =>
      C.promotionListSchema.parse(await client.query("associationPromotions.queue", input)),
    create: async (input: z.infer<typeof C.promotionCreateSchema>) =>
      C.refSchema.parse(await client.mutation("associationPromotions.create", input)),
    command: async (input: C.PromotionCommand) =>
      C.refSchema.parse(await client.mutation("associationPromotions.command", input)),
    checkGroups: async (input: z.infer<typeof C.promotionCheckGroupsSchema>) =>
      C.promotionCheckResultSchema.parse(await client.query("associationPromotions.checkGroups", input)),
    searchGroups: async (input: z.infer<typeof C.promotionGroupSearchSchema>) =>
      C.promotionGroupListSchema.parse(await client.query("associationPromotions.searchGroups", input)),
    searchExams: async (input: z.infer<typeof C.promotionExamSearchSchema>) =>
      C.promotionExamListSchema.parse(await client.query("associationPromotions.searchExams", input)),
    uploadPoster: async (input: FormData) =>
      z.object({ url: C.httpUrl }).parse(await client.mutation("associationPromotions.uploadPoster", input)),
  }
}

/**
 * The backend's `associationCredits` router (backend#245): the credit rules, an association's account, and the credit
 * managers' overview, semesters, adjustments and sanctions.
 */
export function portalCreditsApi(context: Context) {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakePortalCreditsApi(
      context.session.user,
      agentPermissions(env.AGENT_PERMISSIONS),
      env.AGENT_ASSOCIATION_ROLE
    )
  const client = createUntypedBackendClient(context.session.accessToken)
  return {
    rules: async () => C.creditRulesSchema.parse(await client.query("associationCredits.rules")),
    account: async (input: z.infer<typeof C.creditAccountInputSchema>) =>
      C.creditAccountSchema.parse(await client.query("associationCredits.account", input)),
    overview: async () => C.creditOverviewSchema.parse(await client.query("associationCredits.overview")),
    saveRules: async (input: z.infer<typeof C.creditSaveRulesSchema>) =>
      C.creditRulesSchema.parse(await client.mutation("associationCredits.saveRules", input)),
    openPeriod: async (input: z.infer<typeof C.creditOpenPeriodSchema>) =>
      C.creditOpenPeriodResultSchema.parse(await client.mutation("associationCredits.openPeriod", input)),
    // The backend's answer is not read: the pages reload what the command changed.
    adjust: async (input: z.infer<typeof C.creditAdjustSchema>) => {
      await client.mutation("associationCredits.adjust", input)
      return { associationId: input.associationId }
    },
    sanction: async (input: z.infer<typeof C.creditSanctionInputSchema>) => {
      await client.mutation("associationCredits.sanction", input)
      return { associationId: input.associationId }
    },
  }
}
