import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getPortalEvent } from "@/features/association-portal/event.functions"
import { CourseCatalogueProvider } from "@/features/association-portal/portal-course-fields"
import { PromotionPage } from "@/features/association-portal/portal-promotion-page"
import { refSchema } from "@/features/association-portal/portal.contract"
import { getPortalCourses } from "@/features/association-portal/portal.functions"
import { getPortalPromotion } from "@/features/association-portal/promotion.functions"

export const Route = createFileRoute("/dashboard/associations/promotions/$promotionId")({
  loader: async ({ params }) => {
    const parsed = refSchema.safeParse({ id: params.promotionId })
    if (!parsed.success) throw notFound()
    // Without the courses the targets name their codes, and the editor leaves them as they are.
    const [promotion, courses] = await Promise.all([
      getPortalPromotion({ data: parsed.data }),
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    // Whoever only reviews promotions can't open the event: the page then names it without a link.
    const event = promotion.eventId
      ? await getPortalEvent({ data: { id: promotion.eventId } }).catch((error) => {
          console.error(error)
          return null
        })
      : null
    return { promotion, courses, event: event && { startsAt: event.published?.content.startsAt ?? null } }
  },
  pendingComponent: () => (
    <>
      <PageBar back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento promozione…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { promotion, courses, event } = Route.useLoaderData()
  return (
    <CourseCatalogueProvider value={courses}>
      <PromotionPage key={promotion.id} promotion={promotion} event={event} />
    </CourseCatalogueProvider>
  )
}
