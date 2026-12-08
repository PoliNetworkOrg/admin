import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { PortalDetail } from "@/features/association-portal/portal-detail"
import { refSchema } from "@/features/association-portal/portal.contract"
import { getPortalAssociation } from "@/features/association-portal/portal.functions"

export const Route = createFileRoute("/dashboard/associations/$id")({
  loader: ({ params }) => {
    const parsed = refSchema.safeParse(params)
    if (!parsed.success) throw notFound()
    return getPortalAssociation({ data: parsed.data })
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
  const association = Route.useLoaderData()
  return <PortalDetail key={association.id} association={association} />
}
