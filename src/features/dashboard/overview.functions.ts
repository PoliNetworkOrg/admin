import { createServerFn } from "@tanstack/react-start"
import { TRPCClientError } from "@trpc/client"
import { z } from "zod"

import { adminMiddleware } from "@/server/auth.middleware"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission } from "@/server/permissions"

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

const creationDaysSchema = z.array(
  z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), count: z.number().int().nonnegative() })
)

const creationHistorySchema = z.union([
  creationDaysSchema.transform((days) => ({ days, error: null })),
  z.object({
    days: creationDaysSchema,
    error: z.null(),
  }),
  z.object({ error: z.string(), days: z.null().optional() }),
])

/**
 * Calls `tg.users.getCreationHistory` and parses its output here, as an older backend answered with the bare array. A
 * backend without the procedure answers NOT_FOUND.
 */
async function creationHistory(backend: BackendClient) {
  return creationHistorySchema.parse(await backend.tg.users.getCreationHistory.query())
}

/** Today in Europe/Rome as "YYYY-MM-DD", the same calendar the backend groups by. */
function romeToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date())
}

/** New Telegram users per day, for the Overview chart. Only dates and counts cross the BFF. */
export const getTelegramUserHistory = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }): Promise<TelegramUserHistory> => {
    if (!hasPermission(context.permissions, "tg:users:read")) return { status: "forbidden" }
    try {
      const result = await creationHistory(context.backend)
      if (result.error !== null) throw new Error(result.error)
      return { status: "ok", days: result.days, today: romeToday() }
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
