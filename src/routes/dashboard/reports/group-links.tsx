import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { ReportsPage } from "@/features/group-link-reports/reports-page"
import { getPendingGroupLinkReports } from "@/features/group-link-reports/reports.functions"
import { getWhatsappGroups } from "@/features/whatsapp/groups.functions"

export const Route = createFileRoute("/dashboard/reports/group-links")({
  validateSearch: z.object({ q: z.string().optional() }),
  loader: async () => {
    const [reports, whatsappGroups] = await Promise.all([getPendingGroupLinkReports(), getWhatsappGroups()])
    return { reports, whatsappGroups }
  },
  pendingComponent: () => (
    <>
      <PageBar title="Open reports" />
      <PageContent>
        <TableSkeleton columns={5} label="Loading open reports…" />
      </PageContent>
    </>
  ),
  component: OpenReportsRoute,
})

function OpenReportsRoute() {
  const { reports, whatsappGroups } = Route.useLoaderData()
  return (
    <ReportsPage
      status="open"
      reports={reports}
      whatsappGroups={whatsappGroups}
      initialQuery={Route.useSearch().q ?? ""}
    />
  )
}
