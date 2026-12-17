import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CardsSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { PortalIndex } from "@/features/association-portal/portal-index"
import {
  getPortal,
  getPortalCourses,
  getPortalDirectory,
  getPortalSupportContacts,
} from "@/features/association-portal/portal.functions"

const portalViews = z.enum(["registry", "requests", "directory", "deleted"])
type PortalIndexSearch = { view?: z.infer<typeof portalViews> }

export const Route = createFileRoute("/dashboard/associations/")({
  validateSearch: (search): PortalIndexSearch => ({
    view: portalViews.safeParse(search.view).data,
  }),
  loader: async () => {
    const [portal, directory, contacts, catalogue] = await Promise.all([
      getPortal(),
      getPortalDirectory(),
      // Without them the access dialog only lacks the option to write to PoliNetwork: the page still opens. Null, not
      // empty lists, so that the Direttivo's editor never takes a failed read for no contacts and saves over them.
      getPortalSupportContacts().catch((error) => {
        console.error(error)
        return null
      }),
      // Only names the courses the filter offers: without it they read as codes.
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { portal, directory, contacts, catalogue }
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
