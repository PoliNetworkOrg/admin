import { createFileRoute } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getCreditOverview, getCreditRules } from "@/features/association-portal/credit.functions"
import { CourseCatalogueProvider } from "@/features/association-portal/portal-course-fields"
import { CreditsPage } from "@/features/association-portal/portal-credits-page"
import { getPortalCourses } from "@/features/association-portal/portal.functions"

// Associazioni › Crediti: the credit managers' page (`associations:credits:manage`, which `getCreditOverview` checks).
export const Route = createFileRoute("/dashboard/associations/credits")({
  loader: async () => {
    const [overview, rules, courses] = await Promise.all([
      getCreditOverview(),
      getCreditRules(),
      // Without the courses the bonus courses show their codes and can't be changed.
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { overview, rules, courses }
  },
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <RecordSkeleton label="Caricamento crediti…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { overview, rules, courses } = Route.useLoaderData()
  return (
    <CourseCatalogueProvider value={courses}>
      <CreditsPage overview={overview} rules={rules} />
    </CourseCatalogueProvider>
  )
}
