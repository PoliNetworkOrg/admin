import { createFileRoute } from "@tanstack/react-router"

import { CardsSkeleton } from "@/components/primitives"
import { PageBar, PageContent, visibleServices } from "@/components/shell"
import { usePendingCounts } from "@/features/dashboard/live-pending"
import type { AreaResults } from "@/features/dashboard/overview-areas"
import { overviewCards } from "@/features/dashboard/overview-cards"
import { DashboardOverviewPage } from "@/features/dashboard/overview-page"
import { getOverviewArea, getOverviewCounts, getTelegramUserHistory } from "@/features/dashboard/overview.functions"
import { useLiveReload } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"

/** What its figures and cards count; what waits for the user has its own counts (`usePendingCounts`). */
const LIVE: readonly LiveTopic[] = ["tg.groups", "tg.grants", "web.reports"]

/** A streamed part that couldn't be loaded says so in its place; the rest of the page still shows. */
async function streamed<T>(result: Promise<T>) {
  try {
    return await result
  } catch (error) {
    console.error(error)
    return { status: "error" as const }
  }
}

export const Route = createFileRoute("/dashboard/")({
  // Everything starts at once and only the counts are awaited: the chart and each area's card stream in on their own.
  loader: async ({ context }) => {
    const areas: AreaResults = {}
    for (const { area } of overviewCards(visibleServices(context.permissions, context.peopleRoles))) {
      areas[area] = streamed(getOverviewArea({ data: { area } }))
    }
    const userHistory = streamed(getTelegramUserHistory())
    return { counts: await getOverviewCounts(), userHistory, areas }
  },
  staleTime: 60_000,
  pendingComponent: () => (
    <>
      <PageBar title="Overview" width="overview" />
      <PageContent width="overview">
        <CardsSkeleton label="Loading overview…" />
      </PageContent>
    </>
  ),
  component: OverviewRoute,
})

function OverviewRoute() {
  const data = Route.useLoaderData()
  useLiveReload(LIVE)
  return <DashboardOverviewPage {...data} pending={usePendingCounts()} />
}
