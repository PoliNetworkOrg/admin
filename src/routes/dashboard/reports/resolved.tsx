import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { ReportsPage } from "@/features/group-link-reports/reports-page"
import { getResolvedGroupLinkReports } from "@/features/group-link-reports/reports.functions"

export const Route = createFileRoute("/dashboard/reports/resolved")({
  validateSearch: z.object({ q: z.string().optional() }),
  loader: () => getResolvedGroupLinkReports(),
  pendingComponent: () => (
    <>
      <PageBar title="Closed reports" />
      <PageContent>
        <TableSkeleton columns={5} label="Loading closed reports…" />
      </PageContent>
    </>
  ),
  component: ClosedReportsRoute,
})

function ClosedReportsRoute() {
  return <ReportsPage status="closed" reports={Route.useLoaderData()} initialQuery={Route.useSearch().q ?? ""} />
}
