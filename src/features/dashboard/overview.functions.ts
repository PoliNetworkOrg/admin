import { createServerFn } from "@tanstack/react-start"
import { TRPCClientError } from "@trpc/client"
import { z } from "zod"

import { adminMiddleware } from "@/server/auth.middleware"
import { hasPermission } from "@/server/permissions"

import { OVERVIEW_AREAS, type OverviewAreaResult } from "./overview-areas"
import type { OverviewCounts } from "./overview-page"
import type { UserCreationDay } from "./user-growth"

/** Aggregate on the server so the landing page receives counts instead of entire directories. */
export const getOverviewCounts = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }): Promise<OverviewCounts> => {
    const { loadDashboardTotals } = await import("./overview-counts.server")
    const { totals, usersDefinition } = await loadDashboardTotals(context)
    return { ...totals, usersDefinition }
  })

/**
 * `forbidden` without `tg:users:read`; `unavailable` while the backend predates `tg.users.getCreationHistory` or refuses
 * the call as unauthenticated (agent mode has no token), so the Overview shows the total without the chart instead
 * of an error.
 */
export type TelegramUserHistory =
  | { status: "ok"; days: UserCreationDay[]; today: string }
  | { status: "forbidden" | "unavailable" | "error" }

/** Today in Europe/Rome as "YYYY-MM-DD", the same calendar the backend groups by. */
function romeToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date())
}

/** New Telegram users per day, for the Overview chart. Only dates and counts cross the BFF. */
export const getTelegramUserHistory = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }): Promise<TelegramUserHistory> => {
    if (!hasPermission(context.permissions, "tg:users:read")) return { status: "forbidden" }
    const { loadCreationHistory } = await import("./user-history.server")
    try {
      return { status: "ok", days: await loadCreationHistory(context.backend), today: romeToday() }
    } catch (error) {
      // NOT_FOUND: a backend that predates the procedure. UNAUTHORIZED: agent mode (development) has no token. Either
      // way the Overview shows the total without the chart.
      if (
        error instanceof TRPCClientError &&
        (error.data?.code === "NOT_FOUND" || error.data?.code === "UNAUTHORIZED")
      ) {
        return { status: "unavailable" }
      }
      console.error(error)
      return { status: "error" }
    }
  })

export const overviewAreaInput = z.object({ area: z.enum(OVERVIEW_AREAS) })

/** One area's numbers for its Overview card, aggregated on the server: no names, only totals and dates. */
export const getOverviewArea = createServerFn()
  .middleware([adminMiddleware])
  .validator(overviewAreaInput)
  .handler(async ({ context, data }): Promise<OverviewAreaResult> => {
    const { loadOverviewArea } = await import("./overview-areas.server")
    try {
      const summary = await loadOverviewArea(data.area, context)
      return summary ? { status: "ok", summary } : { status: "forbidden" }
    } catch (error) {
      console.error(error)
      return { status: "error" }
    }
  })
