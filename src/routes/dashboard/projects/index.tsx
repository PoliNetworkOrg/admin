import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CardsSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { ProjectPortalIndex, type ProjectPortalView } from "@/features/project-portal/project-portal-index"
import { getMyProjects, getProjectDirectory } from "@/features/project-portal/project-portal.functions"

const views = z.enum(["mine", "requests", "all"])
type ProjectsSearch = { view?: ProjectPortalView }

export const Route = createFileRoute("/dashboard/projects/")({
  validateSearch: (search): ProjectsSearch => ({ view: views.safeParse(search.view).data }),
  loader: async () => {
    const [directory, mine] = await Promise.all([getProjectDirectory(), getMyProjects()])
    return { directory, mine }
  },
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <CardsSkeleton label="Caricamento progetti…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  return <ProjectPortalIndex {...Route.useLoaderData()} />
}
