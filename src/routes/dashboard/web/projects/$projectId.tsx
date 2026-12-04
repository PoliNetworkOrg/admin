import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { ProjectPage } from "@/features/projects/project-page"
import { getProjectDetail } from "@/features/projects/projects.functions"

export const Route = createFileRoute("/dashboard/web/projects/$projectId")({
  loader: async ({ params }) => {
    const id = Number(params.projectId)
    if (!Number.isInteger(id) || id <= 0) throw notFound()
    const project = await getProjectDetail({ data: { id } })
    if (!project) throw notFound()
    return project
  },
  pendingComponent: ProjectPending,
  component: ProjectRoute,
})

function ProjectPending() {
  return (
    <>
      <PageBar width="record" back={{ label: "projects", link: { to: "/dashboard/web/projects" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Loading project…" />
      </PageContent>
    </>
  )
}

function ProjectRoute() {
  return <ProjectPage project={Route.useLoaderData()} />
}
