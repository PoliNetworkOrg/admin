import { z } from "zod"

/**
 * The Overview's four totals. Each has its own permission and loads on its own: a total the user may not read is
 * absent (`undefined`) and never requested, one that fails is `null` and the others still show.
 *
 * Two switches, both off by default, move the totals from counting whole lists to the backend's count procedures
 * (`{ count: number }`, no input):
 * - `DASHBOARD_COUNT_TOTALS`: groups, open reports and active grants, together;
 * - `DASHBOARD_STORED_USERS`: the users total as every stored Telegram user, labelled "Stored Telegram users". It counts
 *   rows the readable list skips (one it can't decrypt), so it is a separate switch.
 *
 * The procedures are typed since `@polinetwork/backend` 14.12.0, but the deployed backend can lag the package: one
 * without a count procedure answers NOT_FOUND, and that total falls back to its list, so the switches can be on before
 * the backend that adds them is deployed. Any other failure shows the total as unavailable instead of loading a whole
 * list.
 */

/** `null` when it couldn't be loaded; `undefined` when the user lacks the permission to read it. */
export type OverviewCount = number | null | undefined

/** The count procedures (typed client calls in `overview-counts.server.ts`), by path, and the permission each needs. */
export const COUNT_PROCEDURES = {
  telegramGroups: { path: "tg.groups.count", permission: "admin:access" },
  telegramUsers: { path: "tg.users.storedCount", permission: "tg:users:read" },
  openReports: { path: "web.reports.pendingCount", permission: "web:reports:manage" },
  activeGrants: { path: "tg.grants.activeCount", permission: "tg:grants:read" },
} as const

export type CountKey = keyof typeof COUNT_PROCEDURES
export type CountPermission = (typeof COUNT_PROCEDURES)[CountKey]["permission"]
export type CountPath = (typeof COUNT_PROCEDURES)[CountKey]["path"]
export type OverviewTotals = Record<CountKey, OverviewCount>

export type CountSwitches = {
  /** `DASHBOARD_COUNT_TOTALS` */
  totals: boolean
  /** `DASHBOARD_STORED_USERS` */
  storedUsers: boolean
}

/** What the users total counts: the users the list can read, or every stored row. */
export type UsersDefinition = "readable" | "stored"

export type CountSources = {
  can: (permission: CountPermission) => boolean
  /** The current behaviour: each total is the length of its list. */
  list: Record<CountKey, () => Promise<number>>
  /**
   * A count procedure's total, its answer checked with `countSchema` at runtime. All allowed calls start in the same
   * tick, so the client batches them.
   */
  count: (path: CountPath) => Promise<number>
}

/** A count procedure's answer: `{ count }`, a nonnegative safe integer. */
export const countSchema = z.object({ count: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) })

/** The backend answered that it has no such procedure: a deployment older than the count procedures (before 14.12.0). */
const missingProcedureSchema = z.object({ data: z.object({ code: z.literal("NOT_FOUND") }) })

function usesCountProcedure(key: CountKey, switches: CountSwitches) {
  return key === "telegramUsers" ? switches.storedUsers : switches.totals
}

/** A total that failed to load is `null`; the others still show. */
function settled(result: PromiseSettledResult<number | undefined>): OverviewCount {
  if (result.status === "fulfilled") return result.value
  console.error(result.reason)
  return null
}

export async function loadOverviewTotals(switches: CountSwitches, sources: CountSources) {
  let usersDefinition: UsersDefinition = "readable"
  const load = async (key: CountKey): Promise<number | undefined> => {
    const { path, permission } = COUNT_PROCEDURES[key]
    if (!sources.can(permission)) return undefined
    if (!usesCountProcedure(key, switches)) return sources.list[key]()
    try {
      const count = await sources.count(path)
      if (key === "telegramUsers") usersDefinition = "stored"
      return count
    } catch (error) {
      if (!missingProcedureSchema.safeParse(error).success) throw error
      // Expected only while the switch is on ahead of the backend that adds the procedure.
      console.error(error)
      return sources.list[key]()
    }
  }
  const [telegramGroups, telegramUsers, openReports, activeGrants] = await Promise.allSettled([
    load("telegramGroups"),
    load("telegramUsers"),
    load("openReports"),
    load("activeGrants"),
  ])
  const totals: OverviewTotals = {
    telegramGroups: settled(telegramGroups),
    telegramUsers: settled(telegramUsers),
    openReports: settled(openReports),
    activeGrants: settled(activeGrants),
  }
  return { totals, usersDefinition }
}
