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
  // While the page stays open, only an invalidation reloads it: the page refreshes the project itself, so a failed
  // background reload keeps it shown instead of replacing it with the route error. Opening the page always loads.
  shouldReload: ({ cause }) => cause !== "stay",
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
  const project = Route.useLoaderData()
  // A fresh page per project, so one project's pending order never shows on another.
  return <ProjectPage key={project.id} project={project} />
}
