import { env } from "@/env"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission } from "@/server/permissions"

import { type CountPath, countSchema, loadOverviewTotals } from "./overview-counts"

type OverviewContext = {
  backend: BackendClient
  permissions: readonly string[]
}

/** The typed count procedures, by the path `COUNT_PROCEDURES` names them with. */
function countProcedures(backend: BackendClient): Record<CountPath, () => Promise<{ count: number }>> {
  return {
    "tg.groups.count": () => backend.tg.groups.count.query(),
    "tg.users.storedCount": () => backend.tg.users.storedCount.query(),
    "web.reports.pendingCount": () => backend.web.reports.pendingCount.query(),
    "tg.grants.activeCount": () => backend.tg.grants.activeCount.query(),
  }
}

/** The Overview's totals, from the count procedures or the lists as `DASHBOARD_COUNT_TOTALS`/`_STORED_USERS` choose. */
export function loadDashboardTotals({ backend, permissions }: OverviewContext) {
  // The count calls start in the same tick, so the request's client sends them in one batched request.
  const procedures = countProcedures(backend)
  return loadOverviewTotals(
    { totals: env.DASHBOARD_COUNT_TOTALS, storedUsers: env.DASHBOARD_STORED_USERS },
    {
      can: (permission) => hasPermission(permissions, permission),
      count: async (path) => countSchema.parse(await procedures[path]()).count,
      list: {
        telegramGroups: async () => (await backend.tg.groups.getAll.query()).length,
        telegramUsers: async () => {
          const result = await backend.tg.users.getAll.query()
          if (result.error) throw new Error(result.error)
          return (result.users ?? []).length
        },
        openReports: async () => (await backend.web.reports.list.query({ statuses: ["pending"] })).length,
        activeGrants: async () => (await backend.tg.grants.getOngoing.query()).grants.length,
      },
    }
  )
}
