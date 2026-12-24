import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getPortalEvent } from "@/features/association-portal/event.functions"
import { EventPage } from "@/features/association-portal/portal-calendar"
import { CourseCatalogueProvider } from "@/features/association-portal/portal-course-fields"
import { refSchema } from "@/features/association-portal/portal.contract"
import { getPortal, getPortalCourses } from "@/features/association-portal/portal.functions"

export const Route = createFileRoute("/dashboard/associations/events/$eventId")({
  loader: async ({ params }) => {
    const parsed = refSchema.safeParse({ id: params.eventId })
    if (!parsed.success) throw notFound()
    const event = await getPortalEvent({ data: parsed.data })
    // Only a published event can be promoted, by the associations the viewer represents: without them, or without the
    // courses the request form offers, the event page still opens and only the promotion is missing.
    if (!event.published || event.status === "cancelled") return { event, own: [], courses: null }
    const [portal, courses] = await Promise.all([
      getPortal().catch((error) => {
        console.error(error)
        return null
      }),
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    const own = (portal?.associations ?? []).flatMap((a) =>
      a.role && a.status === "active" && !a.deletedAt
        ? [{ id: a.id, name: a.name, responsible: a.role === "responsible" }]
        : []
    )
    return { event, own, courses }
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
  const { event, own, courses } = Route.useLoaderData()
  return (
    <CourseCatalogueProvider value={courses}>
      <EventPage key={event.id} event={event} own={own} />
    </CourseCatalogueProvider>
  )
}
