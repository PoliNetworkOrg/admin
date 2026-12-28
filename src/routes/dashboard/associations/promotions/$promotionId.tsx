import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getCreditAccount, getCreditRules } from "@/features/association-portal/credit.functions"
import { getPortalEvent } from "@/features/association-portal/event.functions"
import { CourseCatalogueProvider } from "@/features/association-portal/portal-course-fields"
import { PromotionPage } from "@/features/association-portal/portal-promotion-page"
import { refSchema } from "@/features/association-portal/portal.contract"
import { getPortalCourses } from "@/features/association-portal/portal.functions"
import { getPortalPromotion, searchPromotionExams } from "@/features/association-portal/promotion.functions"

export const Route = createFileRoute("/dashboard/associations/promotions/$promotionId")({
  loader: async ({ params }) => {
    const parsed = refSchema.safeParse({ id: params.promotionId })
    if (!parsed.success) throw notFound()
    // Without the courses the targets name their codes, and the editor leaves them as they are.
    const [promotion, courses, rules] = await Promise.all([
      getPortalPromotion({ data: parsed.data }),
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
      // Without the rules the page shows no prices, as with credits off; the backend still checks them.
      getCreditRules().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    const [event, account] = await Promise.all([
      // Whoever only reviews promotions can't open the event: the page then names it without a link.
      promotion.eventId
        ? getPortalEvent({ data: { id: promotion.eventId } }).catch((error) => {
            console.error(error)
            return null
          })
        : null,
      // The association's balance, for the approval and for whether a rejection gives the credits back.
      rules?.enabled
        ? getCreditAccount({ data: { associationId: promotion.associationId } }).catch((error) => {
            console.error(error)
            return null
          })
        : null,
    ])
    // The exams' names, so that a reviewer knows which group to look for; a lookup that fails leaves the code.
    const codes = [
      ...new Set(promotion.content.targets.flatMap((target) => (target.kind === "examGroup" ? [target.examCode] : []))),
    ]
    const found = await Promise.all(
      codes.map((code) =>
        searchPromotionExams({ data: { query: code } })
          .then((exams) => exams.find((exam) => exam.examCode === code)?.nameIt)
          .catch((error) => {
            console.error(error)
            return undefined
          })
      )
    )
    const exams = Object.fromEntries(codes.flatMap((code, index) => (found[index] ? [[code, found[index]]] : [])))
    return {
      promotion,
      courses,
      exams,
      event: event && { startsAt: event.published?.content.startsAt ?? null },
      credits: rules?.enabled ? { rules, account } : null,
    }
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
  const { promotion, courses, exams, event, credits } = Route.useLoaderData()
  return (
    <CourseCatalogueProvider value={courses}>
      <PromotionPage key={promotion.id} promotion={promotion} event={event} exams={exams} credits={credits} />
    </CourseCatalogueProvider>
  )
}
