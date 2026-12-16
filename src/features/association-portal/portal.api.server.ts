import { z } from "zod"

import { env } from "@/env"
import { createUntypedBackendClient } from "@/server/backend.server"
import { agentPermissions } from "@/server/permissions"

import * as C from "./portal.contract"
import { fakePortalApi, fakePortalEventsApi } from "./portal.fake.server"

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
