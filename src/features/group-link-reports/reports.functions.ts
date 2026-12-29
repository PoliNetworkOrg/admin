import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { groupsApi } from "@/features/groups/groups.api.server"
import { adminMiddleware, reportsManageMiddleware } from "@/server/auth.middleware"

export const getPendingGroupLinkReports = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupsApi(context)).reports({ statuses: ["pending"] }))

/** How many reports are open, for the navigation. */
export const getPendingGroupLinkReportsCount = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await (await groupsApi(context)).openReports()).count)

export const getResolvedGroupLinkReports = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupsApi(context)).reports({ statuses: ["resolved", "dismissed"] }))

export const groupLinkReportIdsInput = z.object({ ids: z.array(z.number().int()).min(1) })

export const resolveGroupLinkReport = createServerFn({ method: "POST" })
  .middleware([reportsManageMiddleware])
  .validator(groupLinkReportIdsInput)
  .handler(async ({ data, context }) => (await groupsApi(context)).resolveReports(data))

export const dismissGroupLinkReport = createServerFn({ method: "POST" })
  .middleware([reportsManageMiddleware])
  .validator(groupLinkReportIdsInput)
  .handler(async ({ data, context }) => (await groupsApi(context)).dismissReports(data))
