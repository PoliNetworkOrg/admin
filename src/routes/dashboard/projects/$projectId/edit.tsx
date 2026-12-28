import { createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router"
import { useState } from "react"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getMyProjectRequest, getPortalProject } from "@/features/project-portal/project-portal.functions"
import { projectRefSchema } from "@/features/project-portal/project-portal.validation"
import { ProjectChangePage } from "@/features/project-portal/project-proposal-pages"

export const Route = createFileRoute("/dashboard/projects/$projectId/edit")({
  // The editor reads the draft once, when it opens: never one kept from an earlier visit or a preload, which the router
  // would show while it reloads.
  gcTime: 0,
  preload: false,
  loader: async ({ params }) => {
    const parsed = projectRefSchema.safeParse({ projectId: Number(params.projectId) })
    if (!parsed.success) throw notFound()
    const project = await getPortalProject({ data: parsed.data })
    if (!project) throw notFound()
    const back = redirect({
      to: "/dashboard/projects/$projectId",
      params: { projectId: params.projectId },
      search: { tab: "requests" },
    })
    // Only owners propose changes; one sent to the IT Lead is withdrawn from the project's page before editing.
    if (!project.mine) throw back
    const change = project.openChange ? await getMyProjectRequest({ data: { id: project.openChange.id } }) : null
    if (change && change.status !== "draft") throw back
    return { project, change }
  },
  pendingComponent: () => (
    <>
      <PageBar width="record" back={{ label: "Progetti", link: { to: "/dashboard/projects" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento proposta…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  const router = useRouter()
  // Bumped by «Ricarica» after a stale save, so the editor starts again from the draft just loaded.
  const [generation, setGeneration] = useState(0)
  return (
    <ProjectChangePage
      key={`${data.project.id}:${generation}`}
      {...data}
      onReload={async () => {
        await router.invalidate({ sync: true })
        setGeneration((current) => current + 1)
      }}
    />
  )
}
