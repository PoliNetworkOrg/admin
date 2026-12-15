import { env } from "@/env"
import type { BackendClient } from "@/server/backend.server"
import { createUntypedBackendClient } from "@/server/backend.server"
import { hasPermission } from "@/server/permissions"

import { countSchema, loadOverviewTotals } from "./overview-counts"

type OverviewContext = {
  backend: BackendClient
  permissions: readonly string[]
  session: { accessToken: string | null } | null
}

/** The Overview's totals, from the count procedures or the lists as `DASHBOARD_COUNT_TOTALS`/`_STORED_USERS` choose. */
export function loadDashboardTotals({ backend, permissions, session }: OverviewContext) {
  // One client per request: the count calls start in the same tick and travel in one batched request.
  const untyped = createUntypedBackendClient(session?.accessToken ?? null)
  return loadOverviewTotals(
    { totals: env.DASHBOARD_COUNT_TOTALS, storedUsers: env.DASHBOARD_STORED_USERS },
    {
      can: (permission) => hasPermission(permissions, permission),
      count: async (path) => countSchema.parse(await untyped.query(path)).count,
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
