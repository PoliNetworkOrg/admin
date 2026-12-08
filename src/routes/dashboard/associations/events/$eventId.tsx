import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getPortalEvent } from "@/features/association-portal/event.functions"
import { EventPage } from "@/features/association-portal/portal-calendar"
import { refSchema } from "@/features/association-portal/portal.contract"

export const Route = createFileRoute("/dashboard/associations/events/$eventId")({
  loader: ({ params }) => {
    const parsed = refSchema.safeParse({ id: params.eventId })
    if (!parsed.success) throw notFound()
    return getPortalEvent({ data: parsed.data })
  },
  pendingComponent: () => (
    <>
      <PageBar back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento evento…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const event = Route.useLoaderData()
  return <EventPage key={event.id} event={event} />
}
