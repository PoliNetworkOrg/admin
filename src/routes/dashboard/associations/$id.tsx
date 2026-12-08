import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getPortalEvents } from "@/features/association-portal/event.functions"
import { PortalDetail } from "@/features/association-portal/portal-detail"
import { refSchema } from "@/features/association-portal/portal.contract"
import { getPortalAssociation } from "@/features/association-portal/portal.functions"

export const Route = createFileRoute("/dashboard/associations/$id")({
  loader: async ({ params }) => {
    const parsed = refSchema.safeParse(params)
    if (!parsed.success) throw notFound()
    const association = await getPortalAssociation({ data: parsed.data })
    // Events belong to registered associations, and only their representatives and approvers read them.
    const events =
      association.registered && (association.role || association.operator)
        ? await getPortalEvents({ data: { associationId: association.id } })
        : null
    return { association, events }
  },
  pendingComponent: () => (
    <>
      <PageBar back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento associazione…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { association, events } = Route.useLoaderData()
  return <PortalDetail key={association.id} association={association} events={events} />
}
