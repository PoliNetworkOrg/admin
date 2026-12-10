import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CardsSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { PortalIndex } from "@/features/association-portal/portal-index"
import { getPortal, getPortalDirectory } from "@/features/association-portal/portal.functions"

const portalViews = z.enum(["registry", "requests", "directory", "deleted"])
type PortalIndexSearch = { view?: z.infer<typeof portalViews> }

export const Route = createFileRoute("/dashboard/associations/")({
  validateSearch: (search): PortalIndexSearch => ({
    view: portalViews.safeParse(search.view).data,
  }),
  loader: async () => {
    const [portal, directory] = await Promise.all([getPortal(), getPortalDirectory()])
    return { portal, directory }
  },
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <CardsSkeleton label="Caricamento associazioni…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  return <PortalIndex {...Route.useLoaderData()} />
}
