import { createFileRoute } from "@tanstack/react-router"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getProjectSupportContacts } from "@/features/project-portal/project-portal.functions"
import type { ProjectRequestKind, ProjectRequestStatus } from "@/features/project-portal/project-portal.types"
import {
  projectRequestKindSchema,
  projectRequestStatusSchema,
} from "@/features/project-portal/project-portal.validation"
import { ProjectRequestsPage } from "@/features/project-portal/project-requests-page"
import { getProjectRequests } from "@/features/project-portal/project-review.functions"

type RequestsSearch = { kind?: ProjectRequestKind; status?: ProjectRequestStatus }

export const Route = createFileRoute("/dashboard/projects/requests/")({
  validateSearch: (search): RequestsSearch => ({
    kind: projectRequestKindSchema.safeParse(search.kind).data,
    status: projectRequestStatusSchema.exclude(["draft"]).safeParse(search.status).data,
  }),
  // By default every request, those waiting for a decision first.
  loaderDeps: ({ search }) => ({ kind: search.kind, status: search.status }),
  loader: async ({ deps }) => {
    const [requests, contacts] = await Promise.all([
      getProjectRequests({
        data: { ...(deps.kind && { kind: deps.kind }), ...(deps.status && { status: deps.status }) },
      }),
      // Null, not empty lists, so that the editor never takes a failed read for no contacts and saves over them.
      getProjectSupportContacts().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { requests, contacts }
  },
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <TableSkeleton columns={4} label="Caricamento richieste…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  return <ProjectRequestsPage {...Route.useLoaderData()} />
}
