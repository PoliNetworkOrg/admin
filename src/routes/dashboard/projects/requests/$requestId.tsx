import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getProjectDirectory, getProjectInvites } from "@/features/project-portal/project-portal.functions"
import { requestRefSchema } from "@/features/project-portal/project-portal.validation"
import { ProjectRequestPage } from "@/features/project-portal/project-request-page"
import { getProjectRequest } from "@/features/project-portal/project-review.functions"

export const Route = createFileRoute("/dashboard/projects/requests/$requestId")({
  loader: async ({ params }) => {
    const parsed = requestRefSchema.safeParse({ id: params.requestId })
    if (!parsed.success) throw notFound()
    const request = await getProjectRequest({ data: parsed.data })
    if (!request) throw notFound()
    // A new project waiting for a decision may be a duplicate of a published one: the dialog lists them.
    const directory =
      request.kind === "creation" && request.status === "submitted"
        ? await getProjectDirectory().catch((error) => {
            console.error(error)
            return null
          })
        : null
    // Open invitations hold owner places: approving a claim on a full project is refused.
    const invites =
      request.kind === "claim" && request.status === "submitted" && request.project
        ? await getProjectInvites({ data: { projectId: request.project.id } }).catch((error) => {
            console.error(error)
            return null
          })
        : null
    return { request, directory, invites }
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
  const { request, directory, invites } = Route.useLoaderData()
  return <ProjectRequestPage key={request.id} request={request} directory={directory} invites={invites} />
}
