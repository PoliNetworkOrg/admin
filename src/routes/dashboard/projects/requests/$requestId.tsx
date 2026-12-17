import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { requestRefSchema } from "@/features/project-portal/project-portal.contract"
import { ProjectRequestPage } from "@/features/project-portal/project-request-page"
import { getProjectRequest } from "@/features/project-portal/project-review.functions"

export const Route = createFileRoute("/dashboard/projects/requests/$requestId")({
  loader: async ({ params }) => {
    const parsed = requestRefSchema.safeParse({ id: params.requestId })
    if (!parsed.success) throw notFound()
    const request = await getProjectRequest({ data: parsed.data })
    if (!request) throw notFound()
    return request
  },
  pendingComponent: () => (
    <>
      <PageBar width="record" back={{ label: "Richieste", link: { to: "/dashboard/projects/requests" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento richiesta…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const request = Route.useLoaderData()
  return <ProjectRequestPage key={request.id} request={request} />
}
