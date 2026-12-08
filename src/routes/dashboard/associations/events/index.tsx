import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { EventQueue } from "@/features/association-portal/portal-calendar"
import { getPortalEventQueue } from "@/features/association-portal/portal-review.functions"
import { eventStatus } from "@/features/association-portal/portal.contract"

// By default the queue opens on what waits for a decision; "all" lists every status.
const statusFilter = z.union([eventStatus, z.literal("all")])

export const Route = createFileRoute("/dashboard/associations/events/")({
  validateSearch: (search): { status?: z.infer<typeof statusFilter> } => {
    const status = statusFilter.safeParse(search.status)
    return status.success ? { status: status.data } : {}
  },
  loaderDeps: ({ search }) => ({ status: search.status ?? "submitted" }),
  loader: async ({ deps }) => ({
    status: deps.status,
    events: await getPortalEventQueue({ data: deps.status === "all" ? {} : { status: deps.status } }),
  }),
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <TableSkeleton columns={4} label="Caricamento eventi…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { status, events } = Route.useLoaderData()
  return <EventQueue events={events} status={status} />
}
