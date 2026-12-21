import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { projectAfterClaim } from "@/features/project-portal/project-claim-state"
import { ProjectPortalDetail } from "@/features/project-portal/project-portal-detail"
import { projectRefSchema } from "@/features/project-portal/project-portal.contract"
import {
  getMyProjectRequest,
  getPortalProject,
  getProjectSupportContacts,
} from "@/features/project-portal/project-portal.functions"
import { getProjectOwners } from "@/features/project-portal/project-review.functions"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/projects/$projectId/")({
  loader: async ({ params, context }) => {
    const parsed = projectRefSchema.safeParse({ projectId: Number(params.projectId) })
    if (!parsed.success) throw notFound()
    const reviewer =
      hasPermission(context.permissions, "admin:access") && hasPermission(context.permissions, "projects:review")
    const [found, contacts, owners] = await Promise.all([
      getPortalProject({ data: parsed.data }),
      // Without them the claim dialog only lacks the option to write to PoliNetwork: the page still opens.
      getProjectSupportContacts().catch((error) => {
        console.error(error)
        return { emails: [], whatsapp: [] }
      }),
      // The IT Lead's Owner card, with the accounts' addresses: null tells it the list could not be read.
      reviewer
        ? getProjectOwners({ data: parsed.data }).catch((error) => {
            console.error(error)
            return null
          })
        : undefined,
    ])
    const optional = (id: string | undefined) =>
      id
        ? getMyProjectRequest({ data: { id } }).catch((error) => {
            console.error(error)
            return null
          })
        : null
    // The viewer's claim waiting for the IT Lead, with how they chose to be verified, and for owners the project's open
    // proposal with what it changes. Only their panels need them.
    const request = await optional(found?.openClaim?.id)
    const project = await projectAfterClaim(found, request, () => getPortalProject({ data: parsed.data }))
    if (!project) throw notFound()
    const change = await optional(project.mine ? project.openChange?.id : undefined)
    return { project, request, change, contacts, owners }
  },
  pendingComponent: () => (
    <>
      <PageBar width="record" back={{ label: "Progetti", link: { to: "/dashboard/projects" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento progetto…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <ProjectPortalDetail key={data.project.id} {...data} />
}
