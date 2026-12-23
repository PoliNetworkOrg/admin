import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { adminMiddleware, reportsManageMiddleware } from "@/server/auth.middleware"

export const getPendingGroupLinkReports = createServerFn()
  .middleware([adminMiddleware])
  .handler(({ context }) => context.backend.web.reports.list.query({ statuses: ["pending"] }))

/** How many reports are open, for the navigation. */
export const getPendingGroupLinkReportsCount = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await context.backend.web.reports.pendingCount.query()).count)

export const getResolvedGroupLinkReports = createServerFn()
  .middleware([adminMiddleware])
  .handler(({ context }) => context.backend.web.reports.list.query({ statuses: ["resolved", "dismissed"] }))

export const groupLinkReportIdsInput = z.object({ ids: z.array(z.number().int()).min(1) })

export const resolveGroupLinkReport = createServerFn({ method: "POST" })
  .middleware([reportsManageMiddleware])
  .validator(groupLinkReportIdsInput)
  .handler(({ data, context }) => context.backend.web.reports.resolve.mutate(data))

export const dismissGroupLinkReport = createServerFn({ method: "POST" })
  .middleware([reportsManageMiddleware])
  .validator(groupLinkReportIdsInput)
  .handler(({ data, context }) => context.backend.web.reports.dismiss.mutate(data))
