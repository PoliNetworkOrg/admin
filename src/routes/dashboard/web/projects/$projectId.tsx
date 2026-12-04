import { createFileRoute, notFound } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { ProjectPage } from "@/features/projects/project-page"
import { getProjectDetail } from "@/features/projects/projects.functions"
import { MAX_ID } from "@/features/projects/projects.validation"

export const Route = createFileRoute("/dashboard/web/projects/$projectId")({
  loader: async ({ params }) => {
    // As nav.ts matches it: digits only ("1e1", "012" aren't project 10 and 12), within the backend's ids.
    if (!/^[1-9]\d*$/.test(params.projectId)) throw notFound()
    const id = Number(params.projectId)
    if (id > MAX_ID) throw notFound()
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
